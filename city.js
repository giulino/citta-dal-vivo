// Real-world Florence city context for live transit prediction:
// 1. Real OpenStreetMap traffic signals & roundabouts (cached locally, rebuildable)
// 2. Directional floating-car traffic speed & bottleneck detection from the live bus fleet
// 3. Live Florence weather (Open-Meteo, free & keyless) for wet-weather speed/dwell adjustments
// 4. Official GTFS-RT alert disruption classification & active rider warnings fusion
// 5. Road-resistance travel-time profile (signals + tight turns + Centro Storico/ZTL + live congestion)
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import proj4 from 'proj4';
import { join } from 'node:path';
import { bearing, dist } from './gtfs.js';

// Historic Center / ZTL approximate polygon bounds (narrow stone streets, pedestrians, slower speed)
const ZTL = { w: 11.244, s: 43.763, e: 11.269, n: 43.781 };
export const isZtl = (lon, lat) => lon >= ZTL.w && lon <= ZTL.e && lat >= ZTL.s && lat <= ZTL.n;

// Word-bounded disruption matcher (Italian + English). Exported for must-match / must-not-match tests (G1).
export const DISRUPTION_RE = /\b(scioper\w*|deviazion\w*|deviat\w*|chiusur\w*|chius[aoe]\b|manifestazion\w*|corteo|lavori\s+stradali|cantier\w*|incident\w*|traffico\s+intenso|rallentament\w*|blocco\s+stradale|interruzion\w*|strike|diversion|closure|roadworks|protest|accident)\b/i;

export function classifyAlert(alert) {
  const txt = [
    ...Object.values(alert?.title || {}),
    ...Object.values(alert?.text || {})
  ].join(' ');
  const words = Array.from(txt.matchAll(new RegExp(DISRUPTION_RE.source, 'gi')), m => m[1].toLowerCase());
  if (!words.length) return null;
  // The most serious effect decides, whatever the word order: "roadworks: line 14 diverted" is a diversion.
  const has = re => words.some(w => re.test(w));
  const strike = { kind: 'strike', speedFactor: 0.72, spreadAdd: 160 };
  if (has(/scioper|strike/)) return strike;
  if (has(/deviazion|deviat|chius|diversion|closure|corteo|manifestazion|protest/)) return { kind: 'diversion', speedFactor: 0.76, spreadAdd: 140 };
  if (has(/interruzion/)) return strike;
  return { kind: 'congestion', speedFactor: 0.82, spreadAdd: 90 };
}

// Time-of-day Florence traffic rhythm (Europe/Rome local hour & weekday/weekend)
const romePartsFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', weekday: 'short', hourCycle: 'h23' });
export function romeSlot(nowSec) {
  const parts = Object.fromEntries(romePartsFmt.formatToParts(new Date(nowSec * 1000)).map(p => [p.type, p.value]));
  const hour = Number(parts.hour) || 0;
  const dayType = parts.weekday === 'Sat' || parts.weekday === 'Sun' ? 'we' : 'wd';
  return { hour, dayType };
}
export function rushFactor(nowSec) {
  const { hour: h, dayType } = romeSlot(nowSec);
  if (dayType === 'we') return h >= 11 && h <= 20 ? 1.0 : h >= 22 || h <= 6 ? 0.55 : 0.8;
  // Morning peak (8-9) and evening peak (17-19): longer traffic-light queues
  if ((h >= 8 && h <= 9) || (h >= 17 && h <= 19)) return 1.35;
  if (h >= 10 && h <= 16) return 1.05;
  if (h >= 22 || h <= 5) return 0.55;
  return 0.85;
}

// Quantize bearing (0..360) into 4 directional buckets (N, E, S, W) so inbound vs outbound jams stay separate.
export const dirBucket = deg => (deg == null || !Number.isFinite(deg)) ? -1 : (Math.floor(((deg % 360) + 405) / 90) % 4);
const cellKey = (lat, lon, dir) => `${Math.round(lat * 330)},${Math.round(lon * 250)}:${dir}`; // ~300m directional cells

// Compute tight-turn angle penalty along a polyline at vertex i (0 = straight, 1 = 90°+ sharp turn)
function turnSharpness(pts, i) {
  if (i <= 0 || i >= pts.length - 1) return 0;
  const b1 = bearing(pts[i - 1], pts[i]), b2 = bearing(pts[i], pts[i + 1]);
  const diff = Math.abs(((b2 - b1 + 540) % 360) - 180);
  return diff < 28 ? 0 : Math.min(1, (diff - 28) / 70);
}

export class CityContext {
  constructor(config, log = console.log) {
    this.c = config;
    this.log = log;
    this.signals = [];            // [{ lat, lon, kind: 'signal'|'roundabout' }]
    this.signalGrid = new Map();  // bucketKey -> signal[]
    this.routeSignals = new Map(); // shapeId -> [{ d, lat, lon, kind }]
    this.probes = new Map();      // directional cellKey -> [{ spd, at, lat, lon }]
    this.routeProbes = new Map(); // routeId -> [{ spd, at }]
    this.shapeBins = new Map();   // "shapeId|bin100m" -> [{ spd, at }] for upstream jam shockwaves
    this.speedMemory = new Map(); // "routeId|hour|wd|we" -> { spd, n }
    this.memoryDirty = false;
    this.lastMemorySave = 0;
    this.roadworks = [];          // [{ lat, lon, title }] from Comune di Firenze open data
    this.bikes = { hubs: [], lanes: [] }; // official Comune di Firenze bike-sharing bays & cycle lanes (CC BY 4.0)
    this.weather = { rainMm: 0, code: 0, speedFactor: 1, dwellAdd: 0, label: 'clear', at: 0 };
    this.reports = null;          // optional Reports instance for live rider warnings
  }

  setReports(reports) { this.reports = reports; }

  indexSignals(list) {
    this.signals = Array.isArray(list) ? list.filter(s => Number.isFinite(s?.lat) && Number.isFinite(s?.lon)) : [];
    this.signalGrid.clear();
    this.routeSignals.clear();
    for (const s of this.signals) {
      const k = `${Math.floor(s.lat * 200)},${Math.floor(s.lon * 200)}`;
      if (!this.signalGrid.has(k)) this.signalGrid.set(k, []);
      this.signalGrid.get(k).push(s);
    }
  }

  // Loads real Florence traffic signals & roundabouts from cache or Overpass API (weekly refresh, atomic write).
  async loadSignals(fetchFn = fetch) {
    const file = join(this.c.cacheDir, 'florence-signals.json'), part = file + '.part';
    const ageH = await stat(file).then(s => (Date.now() - s.mtimeMs) / 36e5, () => Infinity);
    if (ageH < 168) {
      try {
        const cached = JSON.parse(await readFile(file, 'utf8'));
        if (Array.isArray(cached) && cached.length) { this.indexSignals(cached); return `${cached.length} OSM traffic signals (cached)`; }
      } catch {}
    }
    const [w, s, e, n] = this.c.bbox;
    const q = `[out:json][timeout:25];(node["highway"="traffic_signals"](${s},${w},${n},${e});node["junction"="roundabout"](${s},${w},${n},${e}););out body;`;
    try {
      const r = await fetchFn('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': this.c.userAgent },
        body: 'data=' + encodeURIComponent(q),
        signal: AbortSignal.timeout(25000)
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const json = await r.json();
      if (!Array.isArray(json?.elements)) throw new Error('unexpected Overpass response');
      const list = json.elements
        .filter(el => Number.isFinite(el.lat) && Number.isFinite(el.lon))
        .map(el => ({ lat: +el.lat.toFixed(5), lon: +el.lon.toFixed(5), kind: el.tags?.junction === 'roundabout' ? 'roundabout' : 'signal' }));
      if (!list.length) throw new Error('no signals returned');
      this.indexSignals(list);
      await mkdir(this.c.cacheDir, { recursive: true });
      await writeFile(part, JSON.stringify(list));
      await rename(part, file);
      return `${list.length} OSM traffic signals`;
    } catch (err) {
      await rm(part, { force: true }).catch(() => {});
      if (ageH < Infinity) {
        try {
          const cached = JSON.parse(await readFile(file, 'utf8'));
          if (Array.isArray(cached) && cached.length) this.indexSignals(cached);
        } catch {}
      }
      throw err;
    }
  }

  // Peretola station observations are displayed separately from city-wide model data.
  async loadAirport(fetchFn=fetch,now=Date.now()/1000) {
    const r=await fetchFn('https://aviationweather.gov/api/data/metar?ids=LIRQ&format=json',
      {headers:{'User-Agent':this.c.userAgent},signal:AbortSignal.timeout(12000)});
    if (!r.ok) throw new Error('HTTP '+r.status);
    const rows=await r.json();
    if (!Array.isArray(rows)) throw new Error('Invalid station feed');
    const latest=rows.filter(x=>x?.icaoId==='LIRQ' && Number.isSafeInteger(x.obsTime) &&
      now>=x.obsTime && now-x.obsTime<=5400).sort((a,b)=>b.obsTime-a.obsTime)[0];
    if (!latest || latest.obsTime<(this.airport?.at ?? 0)) throw new Error('No recent Peretola observation');
    const wind=Number.isFinite(latest.wspd) && latest.wspd>=0 && latest.wspd<250 ? Math.round(latest.wspd*1.852) : null;
    const miles=/^(\d+(?:\.\d+)?)(\+)?$/.exec(String(latest.visib));
    const visibility=miles && Number(miles[1])<=100 ? Math.floor(Number(miles[1])*16.09344)/10 : null;
    if (wind==null && visibility==null) throw new Error('No valid wind or visibility');
    this.airport={at:latest.obsTime,wind,visibility,lowerBound:!!miles?.[2]};
    return 'LIRQ · '+new Date(latest.obsTime*1000).toISOString();
  }

  // Live Florence weather via Open-Meteo (free, open, no API key).
  async loadWeather(fetchFn = fetch, now = Date.now() / 1000) {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=43.7731&longitude=11.2560&current=precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover,temperature_2m&timeformat=unixtime';
    const r = await fetchFn(url, { headers: { 'User-Agent': this.c.userAgent }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(), cur = j?.current;
    if (!cur || typeof cur !== 'object') throw new Error('invalid weather payload');
    const at = cur.time ?? now;
    if (!Number.isFinite(at) || now-at>3600 || at-now>120 || !Number.isInteger(cur.weather_code) ||
        !Number.isFinite(cur.precipitation) || cur.precipitation<0) throw new Error('Invalid or stale weather observation');
    const rain = cur.precipitation, code=cur.weather_code;
    let speedFactor = 1, dwellAdd = 0, label = 'clear';
    if ([71,73,75,77,85,86].includes(code)) { speedFactor=.72; dwellAdd=7; label='snow'; }
    else if (rain>=4 || [65,67,82,95,96,99].includes(code)) { speedFactor=.72; dwellAdd=7; label='heavy-rain'; }
    else if (rain>0 || [51,53,55,56,57,61,63,66,80,81].includes(code)) { speedFactor=.84; dwellAdd=4; label='rain'; }
    else if ([45,48].includes(code)) { speedFactor=.92; dwellAdd=2; label='fog'; }
    this.weather = { rainMm: +rain.toFixed(1), code, speedFactor, dwellAdd, label, at,
      wind:Number.isFinite(cur.wind_speed_10m)?cur.wind_speed_10m:0,
      direction:Number.isFinite(cur.wind_direction_10m)?cur.wind_direction_10m:0,
      clouds:Number.isFinite(cur.cloud_cover)?Math.max(0,Math.min(100,cur.cloud_cover)):0,
      temperature:Number.isFinite(cur.temperature_2m)?cur.temperature_2m:null };
    return label+' ('+this.weather.rainMm+' mm)';
  }

  // Persistent rolling time-of-day route speed memory (rebuildable cache).
  async loadSpeedMemory() {
    const file = join(this.c.cacheDir, 'speed-memory.json');
    try {
      const raw = JSON.parse(await readFile(file, 'utf8'));
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          if (Number.isFinite(v?.spd) && Number.isFinite(v?.n) && v.spd > 0.3 && v.spd <= 18) this.speedMemory.set(k, { spd: v.spd, n: v.n });
        }
        return `${this.speedMemory.size} route-hour priors`;
      }
    } catch {}
    return '0 priors (cold start)';
  }
  async saveSpeedMemory(force = false) {
    if (this.c.learn === false || (!this.memoryDirty && !force)) return;
    if (!force && Date.now() - this.lastMemorySave < 300000) return;
    this.memoryDirty = false;
    this.lastMemorySave = Date.now();
    const file = join(this.c.cacheDir, 'speed-memory.json'), part = file + '.part';
    try {
      await mkdir(this.c.cacheDir, { recursive: true });
      await writeFile(part, JSON.stringify(Object.fromEntries(this.speedMemory)));
      await rename(part, file);
    } catch { await rm(part, { force: true }).catch(() => {}); }
  }
  historicalSpeed(routeId, now) {
    if (!routeId) return null;
    const { hour, dayType } = romeSlot(now);
    const cur = this.speedMemory.get(`${routeId}|${hour}|${dayType}`);
    if (cur && cur.n >= 3) return cur.spd;
    return null;
  }

  // Daily municipal tramway construction areas, represented by approximate points.
  async loadRoadworks(fetchFn = fetch) {
    const file = join(this.c.cacheDir, 'tram-321-works.json'), part = file + '.part';
    const ageH = await stat(file).then(s => (Date.now() - s.mtimeMs) / 36e5, () => Infinity);
    if (ageH < 2) {
      try {
        const cached = JSON.parse(await readFile(file, 'utf8'));
        if (Array.isArray(cached)) { this.roadworks = cached; return cached.length + ' tram 3.2.1 works (cached)'; }
      } catch {}
    }
    const url = 'https://data.comune.fi.it/datastore/download.php?id=7774&type=99&format=url&file_format=geojson&file_id=22809';
    try {
      const r = await fetchFn(url, { headers: { 'User-Agent': this.c.userAgent }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!Array.isArray(j?.features)) throw new Error('invalid roadworks GeoJSON');
      const crs = j.crs?.properties?.name || 'EPSG:4326';
      if (!['urn:ogc:def:crs:EPSG::3003','EPSG:3003','EPSG:4326','urn:ogc:def:crs:EPSG::4326'].includes(crs))
        throw new Error('unsupported roadworks CRS');
      const convert = proj4('+proj=tmerc +lat_0=0 +lon_0=9 +k=0.9996 +x_0=1500000 +y_0=0 +ellps=intl +towgs84=-104.1,-49.1,-9.9,0.971,-2.917,0.714,-11.68 +units=m +no_defs', 'EPSG:4326');
      const [w, s, e, n] = this.c.bbox, list = [];
      for (const f of j.features) {
        const g = f?.geometry;
        const parts = g?.type === 'MultiPolygon' ? g.coordinates.map(p=>p[0]) :
          g?.type === 'Polygon' ? [g.coordinates[0]] : g?.type === 'Point' ? [[g.coordinates]] :
          ['MultiPoint','LineString'].includes(g?.type) ? [g.coordinates] : [];
        if (!parts.length) throw new Error('unexpected construction geometry');
        for (const points of parts) {
          if (!points.length || !points.every(p=>Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]))) throw new Error('invalid coordinates');
          const center = [0,1].map(i=>points.reduce((sum,p)=>sum+p[i],0)/points.length);
          const [lon,lat] = crs.endsWith(':3003') ? convert.forward(center) : center;
          if (lon >= w && lon <= e && lat >= s && lat <= n)
            list.push({lon:+lon.toFixed(5),lat:+lat.toFixed(5),title:String(f.properties?.descrizione || 'Tramvia 3.2.1').slice(0,80)});
        }
      }
      if (j.features.length && !list.length) throw new Error('no construction areas within bounds');
      await mkdir(this.c.cacheDir, { recursive: true });
      await writeFile(part, JSON.stringify(list));
      await rename(part, file);
      this.roadworks = list;
      return list.length + ' tram 3.2.1 construction areas';
    } catch (err) {
      await rm(part, { force: true }).catch(() => {});
      if (ageH >= 24) this.roadworks = [];
      else if (!this.roadworks.length) try { // after a restart, the saved copy is better than none
        const cached = JSON.parse(await readFile(file, 'utf8'));
        if (Array.isArray(cached)) this.roadworks = cached;
      } catch {}
      throw err;
    }
  }
  nearbyRoadwork(lon, lat) {
    for (const rw of this.roadworks) if (dist([lon, lat], [rw.lon, rw.lat]) <= 180) return rw;
    return null;
  }

  // Official Comune di Firenze bike-sharing parking bays (id=6558) and cycling lanes (id=6428), CC BY 4.0.
  async loadBikes(fetchFn = fetch) {
    const file = join(this.c.cacheDir, 'florence-bikes.json'), part = file + '.part';
    const ageH = await stat(file).then(s => (Date.now() - s.mtimeMs) / 36e5, () => Infinity);
    if (ageH < 24) {
      try {
        const cached = JSON.parse(await readFile(file, 'utf8'));
        if (Array.isArray(cached?.hubs) && Array.isArray(cached?.lanes)) {
          this.bikes = cached;
          return `${cached.hubs.length} bike-sharing bays, ${cached.lanes.length} cycle lanes (cached)`;
        }
      } catch {}
    }
    const hubsUrl = 'https://data.comune.fi.it/datastore/download.php?id=6558&type=99&format=url&file_format=geojson&file_id=23073';
    const lanesUrl = 'https://data.comune.fi.it/datastore/download.php?id=6428&type=99&format=url&file_format=geojson&file_id=23084';
    const [w, s, e, n] = this.c.bbox;
    const inBox = (lon, lat) => Number.isFinite(lon) && Number.isFinite(lat) && lon >= w && lon <= e && lat >= s && lat <= n;
    try {
      const [rh, rl] = await Promise.all([
        fetchFn(hubsUrl, { headers: { 'User-Agent': this.c.userAgent }, signal: AbortSignal.timeout(15000) }),
        fetchFn(lanesUrl, { headers: { 'User-Agent': this.c.userAgent }, signal: AbortSignal.timeout(15000) })
      ]);
      if (!rh.ok) throw new Error('hubs HTTP ' + rh.status);
      if (!rl.ok) throw new Error('lanes HTTP ' + rl.status);
      const [jh, jl] = await Promise.all([rh.json(), rl.json()]);
      if (!Array.isArray(jh?.features) || !Array.isArray(jl?.features)) throw new Error('invalid bike GeoJSON');
      const hubs = [];
      for (const f of jh.features) {
        const c = f?.geometry?.type === 'Point' ? f.geometry.coordinates : null;
        if (!c || !inBox(c[0], c[1])) continue;
        const addr = String(f.properties?.indirizzo || f.properties?.nome || 'Bike sharing').trim().slice(0, 90);
        hubs.push({ id: String(f.properties?.id ?? hubs.length), lon: +c[0].toFixed(5), lat: +c[1].toFixed(5), address: addr });
      }
      const lanes = [];
      for (const f of jl.features) {
        const g = f?.geometry;
        const segs = g?.type === 'MultiLineString' ? g.coordinates : g?.type === 'LineString' ? [g.coordinates] : [];
        for (const seg of segs) {
          if (!Array.isArray(seg) || seg.length < 2) continue;
          const pts = seg.filter(p => inBox(p?.[0], p?.[1])).map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]);
          if (pts.length >= 2) lanes.push(pts);
        }
      }
      if (!hubs.length) throw new Error('no bike-sharing hubs within bounds');
      const data = { hubs, lanes };
      await mkdir(this.c.cacheDir, { recursive: true });
      await writeFile(part, JSON.stringify(data));
      await rename(part, file);
      this.bikes = data;
      return `${hubs.length} bike-sharing bays, ${lanes.length} cycle lanes`;
    } catch (err) {
      await rm(part, { force: true }).catch(() => {});
      if (ageH < Infinity) {
        try {
          const cached = JSON.parse(await readFile(file, 'utf8'));
          if (Array.isArray(cached?.hubs) && Array.isArray(cached?.lanes)) { this.bikes = cached; return `${cached.hubs.length} bike-sharing bays (stale)`; }
        } catch {}
      }
      throw err;
    }
  }
  bikesGeoJSON() {
    const features = [];
    for (const pts of this.bikes.lanes) {
      features.push({ type: 'Feature', properties: { kind: 'lane' }, geometry: { type: 'LineString', coordinates: pts } });
    }
    for (const h of this.bikes.hubs) {
      features.push({ type: 'Feature', properties: { kind: 'hub', id: h.id, address: h.address }, geometry: { type: 'Point', coordinates: [h.lon, h.lat] } });
    }
    return { type: 'FeatureCollection', features, hubs: this.bikes.hubs.length, lanes: this.bikes.lanes.length };
  }

  // Extract a sub-polyline [lon, lat][] along `path` between distances d0 and d1 (metres).
  slicePath(path, d0, d1) {
    const { points, cum } = path;
    if (!points?.length || d1 <= d0 + 5 || d0 >= cum.at(-1)) return null;
    const out = [];
    const interp = (i, d) => {
      const span = cum[i] - cum[i - 1], f = span > 0 ? Math.max(0, Math.min(1, (d - cum[i - 1]) / span)) : 0;
      return [+(points[i - 1][0] + (points[i][0] - points[i - 1][0]) * f).toFixed(6),
              +(points[i - 1][1] + (points[i][1] - points[i - 1][1]) * f).toFixed(6)];
    };
    let started = false;
    for (let i = 1; i < cum.length; i++) {
      if (cum[i] < d0) continue;
      if (!started) { out.push(interp(i, d0)); started = true; }
      if (cum[i] >= d1) { out.push(interp(i, d1)); break; }
      out.push([+points[i][0].toFixed(6), +points[i][1].toFixed(6)]);
    }
    return out.length >= 2 ? out : null;
  }

  // Street-hugging directional traffic ribbons (100 m LineString segments colored by real bus-probe speed).
  trafficRibbons(paths, now = Date.now() / 1000) {
    if (!paths) return [];
    const groups=new Map();
    for (const [k,arr] of this.shapeBins) {
      const fresh=arr.filter(x=>x.at<=now && now-x.at<900);
      if (!fresh.length) { if (arr.every(x=>x.at<=now)) this.shapeBins.delete(k); continue; }
      const sep=k.lastIndexOf('|'), bin=Number(k.slice(sep+1)), path=paths.get(k.slice(0,sep));
      if (!path) continue;
      const coords=this.slicePath(path,bin*100,(bin+1)*100);
      if (!coords) continue;
      const key='road:'+coords[0].map(x=>x.toFixed(4)).join(',')+'>'+coords.at(-1).map(x=>x.toFixed(4)).join(',');
      if (!groups.has(key)) groups.set(key,{coords,byTrip:new Map()});
      const {byTrip}=groups.get(key);
      for (const x of fresh) {
        const id=x.trip || x;
        if (!byTrip.has(id) || byTrip.get(id).at<x.at) byTrip.set(id,x);
      }
    }
    const out=[];
    for (const [key,{coords,byTrip}] of groups) {
      const fresh=[...byTrip.values()].sort((a,b)=>a.spd-b.spd);
      const speed=(fresh[(fresh.length-1)>>1].spd+fresh[fresh.length>>1].spd)/2;
      const last=fresh.reduce((a,b)=>a.at>b.at?a:b);
      const ratio=speed/(isZtl(...coords[coords.length>>1])?5.2:8.5);
      const slow=fresh.filter(x=>x.spd<2.6);
      const tier=speed<2.6 && slow.length>=2?'jam':ratio<.82?'slow':'smooth';
      const properties={key,kind:'ribbon',tier,jam:Number(tier==='jam'),at:last.at,
        speed:+speed.toFixed(2),samples:fresh.length};
      for (const [name,value] of Object.entries(this.forecastSpeeds({fresh,last,speed},now)))
        properties[name]=Math.round(value);
      out.push({type:'Feature',properties,geometry:{type:'LineString',coordinates:coords}});
    }
    return out;
  }

  // Map short GPS intervals to bins actually traversed, never just the last bin.
  recordStreetInterval(shape,start,end,from,to,trip,routeId) {
    const dt=to-from, meters=end-start, spd=meters/dt;
    if (!shape || !trip || ![start,end,from,to].every(Number.isFinite) ||
        dt<=10 || dt>180 || meters<35 || meters>600 || spd<.5 || spd>18) return false;
    for (let i=Math.floor(start/100);i<=Math.floor(end/100);i++) {
      const overlap=Math.min(end,(i+1)*100)-Math.max(start,i*100);
      if (overlap>=Math.min(30,meters/2)) this.recordShapeSpeed(shape,i*100,spd,to,trip,routeId);
    }
    return true;
  }
  recordShapeSpeed(shapeId,d,spd,at,trip,routeId) {
    if (!shapeId || ![d,spd,at].every(Number.isFinite) || spd<.3 || spd>18) return;
    const k=shapeId+'|'+Math.floor(d/100);
    const arr=(this.shapeBins.get(k)||[]).filter(x=>at-x.at<900 && (!trip || x.trip!==trip));
    arr.push({spd,at,trip,routeId});
    if (arr.length>16) arr.shift();
    this.shapeBins.set(k,arr);
  }
  upstreamTraffic(shapeId, d, now) {
    if (!shapeId || !Number.isFinite(d)) return null;
    const baseBin = Math.floor(d / 100);
    // Weight current bin + 100m, 200m, 300m downstream (shockwave propagates upstream to approaching buses)
    const weights = [1.0, 0.75, 0.45, 0.25];
    let wSum = 0, vSum = 0, jamAhead = false;
    for (let offset = 0; offset < weights.length; offset++) {
      const k = `${shapeId}|${baseBin + offset}`;
      const arr = this.shapeBins.get(k);
      if (!arr) continue;
      const fresh = arr.filter(x => x.at <= now && now - x.at < 900);
      if (!fresh.length) { if (arr.every(x => x.at <= now)) this.shapeBins.delete(k); continue; }
      const spds = fresh.map(x => x.spd).sort((a, b) => a - b);
      const med = (spds[(spds.length-1)>>1]+spds[spds.length>>1])/2;
      if (fresh.filter(x=>x.spd<2.6).length>=2 && med<2.6) jamAhead = true;
      wSum += weights[offset];
      vSum += weights[offset] * med;
    }
    return wSum > 0 ? { speed: vSum / wSum, jamAhead } : null;
  }

  // Record a live bus GPS-to-GPS speed observation into the directional street traffic grid & time-of-day memory.
  recordProbe(routeId, lat, lon, dirDeg, spd, at, trip) {
    if (!Number.isFinite(spd) || spd < 0.3 || spd > 18) return;
    const b = dirBucket(dirDeg);
    if (b >= 0) {
      const k = cellKey(lat, lon, b);
      const arr = (this.probes.get(k) || []).filter(x => at - x.at < 900 && (!trip || x.trip!==trip));
      arr.push({ spd, at, lat, lon, routeId, trip });
      if (arr.length > 24) arr.shift();
      this.probes.set(k, arr);
    }
    if (routeId) {
      const arr = (this.routeProbes.get(routeId) || []).filter(x => at - x.at < 900);
      arr.push({ spd, at });
      if (arr.length > 30) arr.shift();
      this.routeProbes.set(routeId, arr);
      const { hour, dayType } = romeSlot(at), mk = `${routeId}|${hour}|${dayType}`;
      const prev = this.speedMemory.get(mk);
      const next = prev ? { spd: +(prev.spd * 0.85 + spd * 0.15).toFixed(2), n: Math.min(500, prev.n + 1) } : { spd: +spd.toFixed(2), n: 1 };
      this.speedMemory.set(mk, next);
      this.memoryDirty = true;
      this.saveSpeedMemory().catch(() => {});
    }
  }

  *trafficCells(now,includeFast=false) {
    for (const [key, arr] of this.probes) {
      const fresh = arr.filter(x => x.at <= now && now - x.at < 900);
      if (!fresh.length) {
        if (arr.every(x => x.at <= now)) this.probes.delete(key);
        continue;
      }
      const speeds = fresh.map(x => x.spd).sort((a,b)=>a-b);
      const speed = (speeds[(speeds.length-1)>>1] + speeds[speeds.length>>1])/2;
      const last = fresh.reduce((a,b)=>a.at>b.at?a:b);
      const ratio = Math.max(0.15, speed / (isZtl(last.lon,last.lat) ? 5.2 : 8.5));
      if (includeFast || ratio < 0.82) yield {key,fresh,last,speed,ratio,jam:Number(fresh.filter(x=>x.spd<2.6).length>=2 && speed<2.6)};
    }
  }

  forecastSpeeds({fresh,last,speed},now) {
    const estimates={};
    if (fresh.length<2) return estimates;
    const routes=[...new Set(fresh.map(x=>x.routeId))];
    for (const minutes of [15,30,60]) {
      const profiles=routes.map(id=>this.historicalSpeed(id,now+minutes*60));
      if (!profiles.every(Number.isFinite)) continue;
      const typical=profiles.reduce((a,b)=>a+b,0)/profiles.length;
      const weight=Math.exp(-(minutes+(now-last.at)/60)/25);
      estimates['kmh'+minutes]=3.6*(speed*weight+typical*(1-weight));
    }
    return estimates;
  }

  mobilityOutlook(now = Date.now() / 1000) {
    let activeCells=0, slowCells=0, jams=0;
    const allSpeeds=[], buckets={kmh15:[],kmh30:[],kmh60:[]};
    for (const cell of this.trafficCells(now,true)) {
      activeCells++;
      allSpeeds.push(cell.speed*3.6);
      if (cell.ratio<0.82) slowCells++;
      jams+=cell.jam;
      for (const [key,value] of Object.entries(this.forecastSpeeds(cell,now))) buckets[key].push(value);
    }
    const med = a => {
      if (!a.length) return null;
      a.sort((x,y)=>x-y);
      return Math.round((a[(a.length-1)>>1]+a[a.length>>1])/2);
    };
    const medianKmh=med(allSpeeds);
    const forecast={}, coverage={};
    for (const [key,values] of Object.entries(buckets)) {
      forecast[key]=med(values);
      coverage[key]=values.length;
    }
    const slowShare = activeCells ? slowCells / activeCells : 0;
    const level = !activeCells ? null : (jams >= 3 || slowShare >= 0.45) ? 'heavy' : (jams >= 1 || slowShare >= 0.2) ? 'moderate' : 'smooth';
    return { activeCells, slowCells, jams, medianKmh, level, forecast, coverage };
  }

  // Blend current movement with the hour profile of routes sampled in this cell.
  trafficGeoJSON(now = Date.now() / 1000) {
    const features = [];
    for (const {key,fresh,last,speed,ratio,jam} of this.trafficCells(now)) {
      const properties = { key, at:last.at, samples:fresh.length, ratio:+ratio.toFixed(2), speed:+speed.toFixed(2), jam };
      const estimates=this.forecastSpeeds({fresh,last,speed},now);
      for (const [name,value] of Object.entries(estimates)) properties[name]=Math.round(value);
      features.push({ type:'Feature',properties,geometry:{type:'Point',coordinates:[last.lon,last.lat]} });
    }
    for (const rw of this.roadworks) {
      features.push({ type: 'Feature', properties: { roadwork: 1, title: rw.title },
        geometry: { type: 'Point', coordinates: [rw.lon, rw.lat] } });
    }
    return { type: 'FeatureCollection', features, outlook: this.mobilityOutlook(now) };
  }

  // Observed directional speed (m/s) in the ~300m street cell + route fallback.
  localTraffic(routeId, lat, lon, dirDeg, now) {
    const b = dirBucket(dirDeg), cellSamples = [];
    if (b >= 0) {
      const arr = this.probes.get(cellKey(lat, lon, b));
      if (arr) for (const x of arr) if (x.at<=now && now - x.at < 900) cellSamples.push(x.spd);
    }
    const routeSamples = [];
    if (routeId) {
      const arr = this.routeProbes.get(routeId);
      if (arr) for (const x of arr) if (x.at<=now && now - x.at < 900) routeSamples.push(x.spd);
    }
    const median = a => { if (!a.length) return null; a.sort((x, y) => x - y); return (a[(a.length-1)>>1]+a[a.length>>1])/2; };
    const cellSpd = median(cellSamples), routeSpd = median(routeSamples);
    const speed = cellSpd != null && routeSpd != null ? cellSpd * 0.65 + routeSpd * 0.35 : (cellSpd ?? routeSpd);
    const freeFlow = isZtl(lon, lat) ? 5.2 : 8.5;
    const ratio = speed != null ? Math.max(0.2, Math.min(1.25, speed / freeFlow)) : 1;
    const jam = cellSamples.filter(x=>x<2.6).length>=2 && cellSpd<2.6;
    return { speed, ratio, jam, samples: cellSamples.length + routeSamples.length };
  }

  // Map real OSM traffic signals onto a route shape once and cache by shapeId.
  signalsAlong(shapeId, path) {
    if (!this.signals.length || !path?.points?.length) return [];
    if (shapeId && this.routeSignals.has(shapeId)) return this.routeSignals.get(shapeId);
    const found = [], seen = new Set();
    for (let i = 1; i < path.points.length; i++) {
      const a = path.points[i - 1], b = path.points[i];
      const lat = (a[1] + b[1]) / 2, lon = (a[0] + b[0]) / 2;
      const gLat = Math.floor(lat * 200), gLon = Math.floor(lon * 200);
      for (let dLat = -1; dLat <= 1; dLat++) for (let dLon = -1; dLon <= 1; dLon++) {
        const bucket = this.signalGrid.get(`${gLat + dLat},${gLon + dLon}`);
        if (!bucket) continue;
        for (const sig of bucket) {
          const sk = `${sig.lat},${sig.lon}`;
          if (seen.has(sk)) continue;
          const k = Math.cos(sig.lat * Math.PI / 180);
          const dx = (b[0] - a[0]) * k, dy = b[1] - a[1], l2 = dx * dx + dy * dy;
          const f = l2 ? Math.max(0, Math.min(1, (((sig.lon - a[0]) * k) * dx + (sig.lat - a[1]) * dy) / l2)) : 0;
          const q = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
          if (dist([sig.lon, sig.lat], q) <= 28) {
            seen.add(sk);
            const d = path.cum[i - 1] + (path.cum[i] - path.cum[i - 1]) * f;
            found.push({ d, lat: sig.lat, lon: sig.lon, kind: sig.kind });
          }
        }
      }
    }
    found.sort((a, b) => a.d - b.d);
    // Deduplicate signals within 35m (opposite sides of the same intersection)
    const clean = [];
    for (const s of found) if (!clean.length || s.d - clean.at(-1).d > 35) clean.push(s);
    if (shapeId) this.routeSignals.set(shapeId, clean);
    return clean;
  }

  // Active rider warnings near a point (within 260m) affecting transit speed or dwell.
  nearbyEvent(lon, lat, nowMs = Date.now()) {
    if (!this.reports) return null;
    let worst = null;
    for (const r of this.reports.current(nowMs)) {
      if (r.type === 'unsafe') continue;
      if (dist([lon, lat], [r.lon, r.lat]) > 260) continue;
      const weight = Math.min(1.5, 0.8 + (r.yes || 1) * 0.15);
      const speedFactor = r.type === 'strike' ? 0.62 : r.type === 'delay' || r.type === 'broken' ? 0.76 : 0.92;
      const dwellAdd = r.type === 'crowded' ? 12 : r.type === 'delay' ? 6 : 0;
      if (!worst || speedFactor < worst.speedFactor) worst = { type: r.type, speedFactor: Math.max(0.5, speedFactor / Math.sqrt(weight)), dwellAdd, confirms: r.yes || 1 };
    }
    return worst;
  }

  // Build a resistance-weighted travel profile for a route stretch [d0, d1]:
  // returns a function `atFraction(f)` mapping time fraction f in [0,1] -> route distance d in [d0, d1]
  // accounting for real OSM traffic lights, tight turns, Centro Storico/ZTL, live directional traffic, and weather!
  segmentProfile(shapeId, path, d0, d1, routeId, now) {
    if (!path || d1 <= d0 + 15) return null;
    const sigs = this.signalsAlong(shapeId, path).filter(s => s.d > d0 + 8 && s.d < d1 - 8);
    const rush = rushFactor(now), weatherFresh = now - this.weather.at < 3600 ? this.weather : null;
    const {hour,dayType}=romeSlot(now), period=dayType+'|'+Math.floor(hour/3);
    const wFactor = weatherFresh ? weatherFresh.speedFactor : 1;
    // Sample the stretch in ~35m micro-segments
    const steps = Math.max(2, Math.min(28, Math.ceil((d1 - d0) / 35)));
    const ds = [d0], cumCost = [0], waits=[0];
    let pIdx = 0;
    while (pIdx < path.cum.length - 2 && path.cum[pIdx + 1] < d0) pIdx++;
    for (let i = 1; i <= steps; i++) {
      const a = d0 + (d1 - d0) * (i - 1) / steps, b = d0 + (d1 - d0) * i / steps, mid = (a + b) / 2;
      while (pIdx < path.cum.length - 2 && path.cum[pIdx + 1] < mid) pIdx++;
      const pA = path.points[pIdx], pB = path.points[pIdx + 1] || pA;
      const span = path.cum[pIdx + 1] - path.cum[pIdx];
      const frac = span > 0 ? Math.max(0, Math.min(1, (mid - path.cum[pIdx]) / span)) : 0;
      const lon = pA[0] + (pB[0] - pA[0]) * frac, lat = pA[1] + (pB[1] - pA[1]) * frac;
      const dir = bearing(pA, pB);
      let baseSpeed = isZtl(lon, lat) ? 4.4 : 7.8;
      const learned=this.travel?.speed(shapeId,mid,period,now);
      if (learned!=null) baseSpeed=.6*baseSpeed+.4*learned;
      // Tight turn penalty
      const sharp = turnSharpness(path.points, pIdx);
      if (sharp > 0) baseSpeed *= (1 - 0.42 * sharp);
      // Directional live traffic probe + upstream route-shape shockwave
      const tr = this.localTraffic(routeId, lat, lon, dir, now);
      const up = this.upstreamTraffic(shapeId, mid, now);
      const liveSpd = tr.speed != null && up ? Math.min(tr.speed, up.speed * 0.6 + tr.speed * 0.4) : (tr.speed ?? up?.speed ?? null);
      if (liveSpd != null) baseSpeed = baseSpeed * 0.35 + liveSpd * 0.65;
      baseSpeed *= wFactor;
      // Nearby active rider event & municipal roadworks
      const ev = this.nearbyEvent(lon, lat, now * 1000);
      if (ev) baseSpeed *= ev.speedFactor;
      if (this.nearbyRoadwork(lon, lat)) baseSpeed *= 0.78;
      const cost = (b - a) / Math.max(1.2, baseSpeed);
      let wait=0;
      // Add expected traffic-light / roundabout wait for any signal inside [a, b]
      for (const s of sigs) if (s.d >= a && s.d < b) wait += (s.kind === 'roundabout' ? 7 : 16) * rush;
      ds.push(b);
      waits.push(waits[i-1]+wait);
      cumCost.push(cumCost[i - 1] + cost + wait);
    }
    const total = cumCost[steps];
    if (!(total > 0)) return null;
    return {
      signals: sigs,
      atTimeFrac(f,scheduledSeconds) {
        // A tight arrival window leaves less room for estimated red lights.
        // Preserve the original model when no window is supplied.
        const skip=waits[steps]>0 && Number.isFinite(scheduledSeconds)
          ? Math.min(1,Math.max(0,(total-scheduledSeconds)/waits[steps])) : 0;
        const costAt=i=>cumCost[i]-skip*waits[i];
        const target = Math.max(0, Math.min(1, f)) * costAt(steps);
        let lo = 0, hi = steps;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (costAt(m) <= target) lo = m; else hi = m; }
        const span = costAt(hi) - costAt(lo);
        const u = span > 0 ? (target - costAt(lo)) / span : 0;
        return ds[lo] + (ds[hi] - ds[lo]) * u;
      }
    };
  }

  // Citywide summary exposed to riders so they understand live conditions affecting predictions.
  summary(now = Date.now() / 1000) {
    const outlook = this.mobilityOutlook(now);
    const wFresh = now - this.weather.at < 3600;
    return {
      airport:this.airport && now>=this.airport.at && now-this.airport.at<=5400 ? this.airport : null,
      signalsLoaded: this.signals.length,
      bottlenecks: outlook.slowCells,
      outlook,
      weather: wFresh ? this.weather : null
    };
  }
}

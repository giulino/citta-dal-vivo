import { tramPlatforms } from './stop-routes.js';
import { TravelMemory, markPairs } from './learning.js';
import { available, gestResources, validateTram } from './tram-calendar.js';
import { parkingSnapshot, PredictionChecks } from './observations.js';
// Downloads the feeds on a timer and keeps the latest state in memory.
import rt from 'gtfs-realtime-bindings';
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { openBusTimetable, loadSchedule, serviceDay, runs, realTimes, locate, predictDetail, timeAtDistance, dist, bearing, project, pointAt } from './gtfs.js';
import { CityContext, classifyAlert } from './city.js';
import { RouteKalman } from './kalman.js';

const { FeedMessage } = rt.transit_realtime;
const num = v => v == null ? null : Number(v);
const has = (o, k) => o != null && Object.hasOwn(o, k) && o[k] != null;

// Uncertainty 0 marks a time that was measured, not forecast. Italo also sets it on future times, so check that too.
const seen = (x, at) => has(x, 'uncertainty') && x.uncertainty === 0 && Number(x.time) <= at + 60;
export function parseUpdates(buf) {
  const msg = FeedMessage.decode(buf), map = new Map(), at = num(msg.header.timestamp) || 0;
  for (const { tripUpdate: u } of msg.entity) {
    if (!u?.trip?.tripId) continue;
    map.set(u.trip.tripId + '|' + (u.trip.startDate || ''), {
      cancelled: u.trip.scheduleRelationship === 3,
      delay: has(u, 'delay') ? u.delay : null,
      stops: (u.stopTimeUpdate || []).map(s => ({
        seq: has(s, 'stopSequence') ? s.stopSequence : null, stop: s.stopId,
        skipped: s.scheduleRelationship === 1,
        platform: s.stopTimeProperties?.assignedStopId || undefined,
        arrTime: has(s.arrival, 'time') ? num(s.arrival.time) : null, arrDelay: has(s.arrival, 'delay') ? s.arrival.delay : null, arrSeen: seen(s.arrival, at),
        depTime: has(s.departure, 'time') ? num(s.departure.time) : null, depDelay: has(s.departure, 'delay') ? s.departure.delay : null, depSeen: seen(s.departure, at)
      }))
    });
  }
  return { at, map };
}
// Official notices (diversions, strikes, changed stops), by route. Only those in force now.
export function parseAlerts(buf, now = Date.now() / 1000) {
  const out = new Map();
  for (const { id, alert: a } of FeedMessage.decode(buf).entity) {
    if (!a?.headerText?.translation?.length) continue;
    const on = !a.activePeriod?.length || a.activePeriod.some(p => (!num(p.start) || num(p.start) <= now) && (!num(p.end) || num(p.end) >= now));
    if (!on) continue;
    const text = t => Object.fromEntries((t?.translation || []).map(x => [(x.language || 'it').slice(0, 2), x.text.replace(/<[^>]*>/g, ' ').replace(/#at_\w+/g, '').replace(/\s+/g, ' ').trim().slice(0, 600)]));
    const item = { id, title: text(a.headerText), text: text(a.descriptionText), since: Math.max(0, ...(a.activePeriod || []).map(p => num(p.start) || 0)) };
    for (const r of new Set(a.informedEntity.map(i => i.routeId).filter(Boolean))) { if (!out.has(r)) out.set(r, []); out.get(r).push(item); }
  }
  for (const l of out.values()) l.sort((a, b) => b.since - a.since);
  return out;
}
export function parsePositions(buf) {
  return FeedMessage.decode(buf).entity.filter(e => e.vehicle?.position).map(({ id, vehicle: v }) => ({
    // The bus feed gives no vehicle number, and its entity ids are only list positions that move to another
    // bus on the next update. The trip and its date are what stays the same.
    id: v.vehicle?.id || (v.trip?.tripId ? v.trip.tripId + '|' + (v.trip.startDate || '') : 'entity-' + id),
    trip: v.trip?.tripId, date: v.trip?.startDate, route: v.trip?.routeId, stop: v.stopId || '', full: v.occupancyStatus ?? null,
    lat: v.position.latitude, lon: v.position.longitude,
    bearing: has(v.position, 'bearing') ? v.position.bearing : null, at: num(v.timestamp) || 0
  }));
}

// Measured by measure.js. Missing or too small a sample: say nothing, never a guess.
export function howClose(acc, kind, age) {
  const a = acc?.[kind], row = kind === 'bus' ? a?.byAge?.find(b => age <= b.maxAgeSec) : a;
  return row?.n >= 100 ? Math.ceil(row.most / 50) * 50 : undefined;
}
export function pollDelayMs(seconds, failures) {
  const retry = Math.min(Math.min(seconds, 60) * 2 ** Math.min(failures, 6), 900);
  return (failures ? retry : seconds) * 1000;
}

// Only use the scheduled departure at the trip's verified origin. A bus
// already on the road must never be pulled back to its first stop.
export function originDeparture(v,trip,data,update,days) {
  if (!trip?.origin || v.shape!==trip.shape || !Number.isFinite(v.d) || v.d>100 ||
      (v.route && trip.route!==v.route)) return null;
  const [seq,id,seconds]=trip.origin, location=data.stops.get(id)?.at;
  if (!location || dist(location,[v.rawLon??v.lon,v.rawLat??v.lat])>80) return null;
  const day=days.find(x=>x.date===v.date);
  if (!day) return null;
  const first=update?.stops.find(s=>s.stop===id && (s.seq==null || s.seq===seq));
  if (first?.skipped) return null;
  const time=first?.depTime ?? (day.start+seconds);
  if (!Number.isFinite(time) || time<=v.at || time-v.at>3600) return null;
  return {time,live:first?.depTime!=null};
}

// Advance from the actual fix, never from the timetable's absolute position.
function scheduledAdvance(v,trip,days,movementAt,now) {
  if (!trip?.express || trip.shape!==v.shape || v.offRoute || (v.route && trip.route!==v.route) ||
      now-v.at<60 || now-v.at>600) return null;
  const day=days.find(x=>x.date===v.date);
  const leg=trip.express.find(([a,b])=>a<=v.d && v.d<b);
  if (!day || !leg) return null;
  const [a,b,dep,arr]=leg, speed=(b-a)/(arr-dep);
  const start=Math.max(movementAt,day.start+dep);
  const delay=movementAt-(day.start+dep+(v.d-a)/speed);
  if (delay < -120 || delay>1800 || now<=start) return null;
  return Math.min(b,v.d+(now-start)*speed);
}

export class Feeds {
  constructor(config, log = console.log) {
    this.c = config; this.log = log; this.status = {};
    try { this.accuracy = JSON.parse(readFileSync(new URL('./accuracy.json', import.meta.url), 'utf8')); } catch { this.accuracy = null; }
    this.bus = { data: null, list: new Map(), delays: null, alerts: new Map(), at: 0, corridors: new Map() };
    this.flixbus = { list: new Map(), delays: null, at: 0 };
    this.kalman = new RouteKalman();
    this.sched = new Map(config.scheduled.map(s => [s.id, { def: s, data: null, updates: null }]));
    this.parking = { lots:[], rejected:0 };
    this.checks = new PredictionChecks(config.cacheDir);
    this.city = new CityContext(config, log);
    this.city.travel = new TravelMemory(config.cacheDir);
    // Crowdsourced live sightings (zero PII; hashed IP rate-limited in memory).
    this.sightings = new Map();
    this.sightHits = new Map();
    this.salt = randomBytes(16);
  }
  // Gives up when nothing arrives for 45 s, not after a fixed time: the bus timetable takes minutes to download.
  async get(url, maxSec = 60) { const parts = []; await this.download(url, maxSec, p => { parts.push(p); }); return Buffer.concat(parts); }
  async download(url, maxSec, take) {
    const stop = new AbortController(), kill = why => stop.abort(new Error(why));
    const total = setTimeout(kill, maxSec * 1000, `took longer than ${maxSec} s`);
    let idle = setTimeout(kill, 45000, 'no answer for 45 s');
    try {
      const own = /(^|\.)busone\.app$/.test(new URL(url).hostname) ? this.c.busone : {};
      const r = await fetch(url, { signal: stop.signal, headers: { 'User-Agent': this.c.userAgent, ...own } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      for await (const p of r.body) { await take(p); clearTimeout(idle); idle = setTimeout(kill, 45000, 'download stalled for 45 s'); }
    } finally { clearTimeout(total); clearTimeout(idle); }
  }
  // Timetables are kept on disk, so a restart is quick and a failed download does not empty the map.
  async timetable(name, url, load) {
    const file = join(this.c.cacheDir, name + '.zip'), part = file + '.part', note = d => `${d.trips.size} trips`;
    const age = await stat(file).then(s => (Date.now() - s.mtimeMs) / 36e5, () => Infinity);
    if (age < this.c.staticRefreshHours) {
      try { const d = await load(file); return [d, `${note(d)}, saved copy ${age.toFixed(1)} h old`]; } catch (e) { this.log(`[${name}] saved copy unusable: ${e.message}`); }
    }
    try {
      await mkdir(this.c.cacheDir, { recursive: true });
      const out = createWriteStream(part), done = new Promise((ok, no) => out.on('finish', ok).on('error', no)); done.catch(() => {});
      try { await this.download(url, 1800, p => new Promise((ok, no) => out.write(p, e => e ? no(e) : ok()))); } finally { out.end(); }
      await done;
      const d = await load(part);
      if (!d.trips.size) throw new Error('timetable has no trips in this area');
      await rename(part, file);
      return [d, note(d)];
    } catch (e) {
      await rm(part, { force: true });
      if (age === Infinity) throw e;
      const d = await load(file);
      return [d, `${note(d)}, download failed (${e.message}), using a copy ${age.toFixed(1)} h old`];
    }
  }
  async readBuses(file) {
    const parsed = join(this.c.cacheDir, 'bus-parsed.json');
    const st = await stat(file).catch(() => null);
    const sig = st ? `stop-board-v2:${st.size}:${Math.floor(st.mtimeMs)}:${this.c.bbox.join(',')}` : '';
    if (sig) {
      try {
        const cached = JSON.parse(await readFile(parsed, 'utf8'));
        if (cached._sig === sig) return openBusTimetable(cached);
      } catch {}
    }
    const tmp = parsed + '.part';
    await promisify(execFile)(process.execPath, ['--max-old-space-size=400', fileURLToPath(new URL('./prepare-bus.js', import.meta.url)), file, tmp, this.c.bbox.join(',')]);
    try {
      const raw = JSON.parse(await readFile(tmp, 'utf8'));
      if (sig) {
        raw._sig = sig;

        // Persist with _sig atomically for fast restarts
        const tmp2 = parsed + '.sig.part';
        await writeFile(tmp2, JSON.stringify(raw));
        await rename(tmp2, parsed);
      }
      return openBusTimetable(raw);
    } finally { await rm(tmp, { force: true }); }
  }
  async run(name, fn) {
    try { const note = await fn(); this.status[name] = { ok: true, at: new Date().toISOString(), note }; }
    catch (e) { this.status[name] = { ...this.status[name], ok: false, error: e.message, failedAt: new Date().toISOString() }; this.log(`[${name}] ${e.message}`); }
  }
  // Waits for each download to end before planning the next, and slows down after failures.
  loop(name, sec, fn) {
    let fails = 0;
    const go = async () => {
      await this.run(name, fn);
      fails = this.status[name].ok ? 0 : fails + 1;
      setTimeout(go, pollDelayMs(sec, fails)).unref();
    };
    return go();
  }
  start() {
    const { bus, staticRefreshHours: h } = this.c;
    // Start trams and trains immediately so tram lines and live trains appear within ~1 s.
    for (const s of this.sched.values()) {
      this.loop(s.def.id + ' timetable', (s.def.mode === 'tram' ? Math.min(1, h) : h) * 3600, () => this.loadScheduled(s));
      if (s.def.updates) this.loop(s.def.id + ' delays', s.def.everySec, () => this.loadUpdates(s));
    }
    // Buses wait briefly (up to 4 s) for their cached timetable & delays, then start live polling right away.
    const speeds=this.run('speed memory',()=>this.city.loadSpeedMemory());
    const history = this.run('prediction history', () => this.checks.load());
    const learned = this.run('travel memory', () => this.city.travel.load());
    const first = [this.loop('bus timetable', h * 3600, () => this.loadBusNames()), this.loop('bus delays', bus.everySec * 2, async () => { await learned; return this.loadBusDelays(); })];
    Promise.race([Promise.all(first), new Promise(ok => setTimeout(ok, 4000))]).then(() => this.loop('bus positions', bus.everySec, async () => {
      await Promise.all([learned,speeds]);
      const note = await this.loadBuses();
      await history;
      await this.run('prediction checks', async () => {
        const withoutFilter=new Map(),motion=new Map(), sampledAt=Date.now()/1000;
        const vehicles=this.vehicles(sampledAt,withoutFilter,motion);
        await this.checks.observe(vehicles,this.bus.list,sampledAt,withoutFilter,motion);
        return this.checks.errors.length + ' comparisons retained';
      });
      await this.run('travel storage',()=>this.city.travel.save(Date.now()/1000));
      return note;
    }));
    this.loop('bus notices', 300, () => this.loadAlerts());
    if (this.c.flixbus?.positions) this.loop('flixbus positions', this.c.flixbus.everySec || 30, () => this.loadFlixbus());
    if (this.c.flixbus?.updates) this.loop('flixbus delays', 60, () => this.loadFlixbusDelays());
    this.loop('city signals', 7 * 24 * 3600, () => this.city.loadSignals());
    this.loop('city parking', 120, async () => {
      const url = 'https://data.comune.fi.it/datastore/download.php?id=6301&type=99&format=url&file_format=geojson&file_id=23101';
      const r = await fetch(url,{headers:{'User-Agent':this.c.userAgent},signal:AbortSignal.timeout(15000)});
      if (!r.ok) throw new Error('HTTP '+r.status);
      this.parking = parkingSnapshot(await r.json(),this.c.bbox,Date.now()/1000);
      const {lots,rejected} = this.parking;
      return lots.length+' facilities, '+lots.filter(x=>x.issue).length+' readings unavailable, '+rejected+' invalid locations';
    });
    this.loop('Peretola METAR',900,()=>this.city.loadAirport());
    this.loop('city weather', 900, () => this.city.loadWeather());
    this.loop('city roadworks', 7200, () => this.city.loadRoadworks());
    this.loop('city bikes', 24 * 3600, () => this.city.loadBikes());
  }
  async loadBusNames() { const [d, note] = await this.timetable('bus', this.c.bus.static, file => this.readBuses(file)); this.bus.data = d;
    let missing=0;
    for (const t of d.trips.values()) if (!t.origin) missing++;
    return note+', '+missing+' of '+d.trips.size+' trips without origin time'; }
  async loadScheduled(s) {
    const tracks = s.def.tracks ? JSON.parse(await readFile(new URL(s.def.tracks,import.meta.url),'utf8')).tracks : null;
    const parse = buf=>loadSchedule(buf,this.c.bbox,tracks);
    const use = d=>{ d.version = Date.now().toString(36); s.data = d; };
    if (s.def.mode!=='tram') {
      const [d,note]=await this.timetable(s.def.id,s.def.static,async file=>parse(await readFile(file)));
      use(d);
      return note+', valid until '+d.lastDay;
    }
    const file=join(this.c.cacheDir,'tram.zip');
    const age=await stat(file).then(st=>(Date.now()-st.mtimeMs)/36e5,()=>Infinity);
    if (!s.data) {
      try {
        const cached=parse(await readFile(file));
        if (cached.trips.size) {
          use(cached);
        }
      } catch (e) { if (e.code!=='ENOENT') this.log(e.message); }
    }
    const soon = !s.data || s.data.lastDay<=serviceDay(Date.now(),-7).date;
    if (s.data && age < (soon?1:3)) return 'cached, valid until '+s.data.lastDay;
    const urls=new Set();
    if (s.def.catalog) {
      try {
        const catalog=JSON.parse(await this.get(s.def.catalog,12));
        for (const url of gestResources(catalog).slice(0,3)) urls.add(url);
      } catch (err) { this.log('[tram catalogue] '+err.message); }
    }
    urls.add(s.def.static);
    const failures=[];
    for (const url of urls) {
      try {
        const buf=await this.get(url), d=parse(buf);
        validateTram(d,s.data);
        await mkdir(this.c.cacheDir,{recursive:true});
        await writeFile(file+'.part',buf);
        await rename(file+'.part',file);
        use(d);
        return d.trips.size+' trips, valid until '+d.lastDay;
      } catch (err) { failures.push(err.message); }
    }
    throw new Error(failures.join(', ')+(s.data ? ', retained until '+s.data.lastDay : ''));
  }
  tramStatus(now=Date.now()) {
    const d=this.sched.get('tram')?.data;
    if (!d) return null;
    const day=serviceDay(now);
    if (this.tramDay?.day!==day.date || this.tramDay.data!==d)
      this.tramDay={day:day.date,data:d,active:available(d,day)};
    return {until:d.lastDay,active:this.tramDay.active,version:d.version};
  }
  async loadBusDelays() {
    let buf;
    try { buf = await this.get(this.c.bus.updates); }
    catch (err) {
      if (!this.c.bus.updatesAlt) throw err;
      buf = await this.get(this.c.bus.updatesAlt);
    }
    this.bus.delays = parseUpdates(buf);
    this.city.travel.observeStops(this.bus.delays, Date.now() / 1000);
    return this.bus.delays.map.size + ' trips';
  }
  noticesFresh(now=Date.now()/1000) {
    const age=now-Date.parse(this.status['bus notices']?.at)/1000;
    return age>=0 && age<=900;
  }
  async loadAlerts() { this.bus.alerts = parseAlerts(await this.get(this.c.bus.alerts)); return this.bus.alerts.size + ' lines with notices'; }
  async loadUpdates(s) { s.updates = parseUpdates(await this.get(s.def.updates)); return s.updates.map.size + ' trips'; }
  async loadFlixbusDelays() {
    if (!this.c.flixbus?.updates) return 'disabled';
    this.flixbus.delays = parseUpdates(await this.get(this.c.flixbus.updates));
    return this.flixbus.delays.map.size + ' trips';
  }
  async loadFlixbus() {
    if (!this.c.flixbus?.positions) return 'disabled';
    const [w, so, e, n] = this.c.bbox, next = new Map(), now = Date.now() / 1000;
    for (const v of parsePositions(await this.get(this.c.flixbus.positions))) {
      if (v.lon < w || v.lon > e || v.lat < so || v.lat > n || !v.at) continue;
      if (v.at > now || now - v.at > (this.c.flixbus.maxAgeSec || 600)) continue;
      const old = this.flixbus.list.get(v.id);
      if (next.has(v.id) && next.get(v.id).at >= v.at) continue;
      const moved = old && dist([old.lon, old.lat], [v.lon, v.lat]) > 15;
      next.set(v.id, { ...v, bearing: v.bearing ?? (moved ? bearing([old.lon, old.lat], [v.lon, v.lat]) : old?.bearing ?? 0) });
    }
    this.flixbus.list = next; this.flixbus.at = now;
    return next.size + ' intercity coaches';
  }
  async loadBuses() {
    const [w, so, e, n] = this.c.bbox, next = new Map(), now = Date.now() / 1000;
    let noTime = 0, same = 0, altUsed = 0;
    // Fuse primary regional feed + BusOne Toscana mirror when configured, keeping the strictly freshest fix per bus.
    const urls = [this.c.bus.positions];
    if (this.c.bus.positionsAlt) urls.push(this.c.bus.positionsAlt);
    const settled = await Promise.allSettled(urls.map(async url => parsePositions(await this.get(url))));
    if (settled.every(r=>r.status==='rejected')) throw settled[0].reason;
    const raw = new Map();
    let invalidTime=0;
    for (const [index,result] of settled.entries()) {
      if (result.status!=='fulfilled') continue;
      const alt=index>0;
      for (const v of result.value) {
        if (v.lon < w || v.lon > e || v.lat < so || v.lat > n) continue;
        if (!v.at) { noTime++; continue; }
        if (v.at>now || now-v.at>this.c.bus.maxAgeSec) { invalidTime++; continue; }
        const cur = raw.get(v.id);
        if (cur) {
          same++;
          if (v.at <= cur.at) continue;
          if (alt) altUsed++;
        } else if (alt) altUsed++;
        raw.set(v.id, v);
      }
    }
    for (const v of raw.values()) {
      const old=this.bus.list.get(v.id);
      next.set(v.id, old && old.at>v.at && old.at<=now ? old : this.onRoute(v,old));
    }
    this.kalman.prune(now);
    this.bus.list = next; this.bus.at = now;
    const failed=settled.flatMap((result,i)=>result.status==='rejected'?[i?'BusOne':'regional']:[]);
    return next.size + ' buses' + (failed.length?', unavailable: '+failed.join(', '):'') +
      (invalidTime?', '+invalidTime+' stale or future':'') + (altUsed ? `, ${altUsed} fresher via BusOne` : '') + (noTime ? `, ${noTime} without a time left out` : '') + (same ? `, ${same} repeated` : '');
  }
  // Puts a bus on the street its route follows, facing the way it drives, and tracks live segment speed.
  onRoute(v, old) {
    if (old && (old.trip!==v.trip || old.date!==v.date || v.at-old.at>this.c.bus.maxAgeSec)) {
      this.kalman.tracks.delete(v.id);
      old=null;
    }
    const t = this.bus.data?.trips.get(v.trip), shape = v.route && v.route!==t?.route ? null : t?.shape, path = this.bus.data?.paths.get(shape), p = [v.lon, v.lat];
    if (path) {
      // Where a route passes the same street twice, carry on from the last known place.
      const r = project(path, p, old?.shape === shape ? Math.max(0, old.d - 80) : 0, Infinity);
      if (r.off <= this.c.bus.offRouteM) {
        const out = { ...v, rawLon:v.lon, rawLat:v.lat, ...pointAt(path, r.at), d: r.at, shape, off: r.off, speed: old?.shape === shape ? old.speed : null, speedAt: old?.shape === shape ? old.speedAt : 0 };
        if (old?.shape===shape) {
          const anchor=old.stillAnchor || {at:old.at,d:old.d,xy:[old.rawLon??old.lon,old.rawLat??old.lat]};
          if (Math.abs(r.at-anchor.d)<=12 && dist(p,anchor.xy)<=15) out.stillAnchor=anchor;
        }
        if (out.stillAnchor && v.at-out.stillAnchor.at>=30) {
          out.stationary=true;
          out.speed=null;
          out.speedAt=0;
          this.kalman.tracks.delete(v.id);
        }
        if (old?.shape === shape && v.at > old.at + 10 && r.at >= old.d && !out.stationary) {
          const spd = (r.at - old.d) / (v.at - old.at);
          if (spd >= 0.5 && spd <= 18) {
            if (v.trip && old.trip===v.trip && v.date===old.date) this.city.travel.segment(shape,old.d,r.at,old.at,v.at);
            out.speed = old.speed != null ? old.speed * 0.4 + spd * 0.6 : spd;
            out.speedAt = v.at;
            const route=v.route||t?.route;
            if (!old.stationary && old.off<=30 && out.off<=30 &&
                this.city.recordStreetInterval(shape,old.d,r.at,old.at,v.at,v.trip,route)) {
              this.recordCorridorSpeed(route,out.lat,out.lon,spd,v.at);
              this.city.recordProbe(route,out.lat,out.lon,out.bearing,spd,v.at,v.trip);
            }
          }
        }
        this.kalman.observe(v.id, shape, r.at, v.at, out.speed);
        return out;
      }
    }
    if (path) this.kalman.tracks.delete(v.id);
    const moved = old && dist([old.lon, old.lat], p) > 15;
    return { ...v, offRoute:!!path, bearing: v.bearing ?? (moved ? bearing([old.lon, old.lat], p) : old?.bearing ?? null) };
  }
  recordCorridorSpeed(route, lat, lon, spd, at) {
    const keys = [`cell:${Math.round(lat * 200)},${Math.round(lon * 200)}`];
    if (route) keys.push('route:' + route);
    for (const k of keys) {
      const arr = (this.bus.corridors.get(k) || []).filter(x => at - x.at < 900);
      arr.push({ spd, at });
      if (arr.length > 30) arr.shift();
      this.bus.corridors.set(k, arr);
    }
  }
  corridorSpeed(route, lat, lon, now) {
    const samples = [];
    for (const k of [route ? 'route:' + route : null, `cell:${Math.round(lat * 200)},${Math.round(lon * 200)}`]) {
      if (!k) continue;
      const arr = this.bus.corridors.get(k);
      if (!arr) continue;
      for (const x of arr) if (now - x.at < 900) samples.push(x.spd);
    }
    if (!samples.length) return null;
    samples.sort((a, b) => a - b);
    return samples[samples.length >> 1]; // median resists outliers
  }
  estimateSpeed(v, route, now) {
    const own = v.speed != null && now - (v.speedAt || 0) < 720 ? v.speed : null;
    const corr = this.corridorSpeed(route, v.lat, v.lon, now);
    if (own != null && corr != null) return { speed: own * 0.65 + corr * 0.35, speedSource: 'kinematic' };
    if (own != null) return { speed: own, speedSource: 'kinematic' };
    if (corr != null) return { speed: corr, speedSource: 'corridor' };
    return { speed: 0, speedSource: null };
  }
  who(ip) { return createHash('sha256').update(this.salt).update(String(ip || 'x')).digest('hex').slice(0, 16); }
  // Crowdsourced live sighting: snaps a rider's confirmed location onto the vehicle's route/track,
  // or calibrates the nearest incoming tram from a stop-level "Tram just arrived here" tap.
  // Never stores raw user coordinates or PII; refuses off-route or implausible jumps.
  addSighting(body, ip, now = Date.now() / 1000) {
    const { vehicleId, stopId, line, lat, lon } = body || {}, [w, so, e, n] = this.c.bbox;
    for (const [k, arr] of this.sightHits) if (arr.every(t => now - t > 600)) this.sightHits.delete(k);
    const who = this.who(ip), recent = (this.sightHits.get(who) || []).filter(t => now - t < 600);
    if (recent.length >= 6) return { status: 429, error: 'too many sightings, try again later' };
    // Prune expired sightings
    for (const [id, s] of this.sightings) if (now - s.at > s.ttl) this.sightings.delete(id);

    // Stop-level tram calibration: "Tram just arrived at this stop"
    if (typeof stopId === 'string' && stopId) {
      const tram = this.sched.get('tram');
      if (!tram?.data) return { status: 404, error: 'tram data not ready' };
      let best = null;
      for (const r of this.running(tram, now, 900)) {
        if (r.cancelled) continue;
        if (line && r.trip.line !== line) continue;
        const idx = r.trip.stops.findIndex(st => st.id === stopId);
        if (idx < 0) continue;
        const offsetSec = now - r.times[idx].arr;
        if (Math.abs(offsetSec) > 720) continue;
        if (!best || Math.abs(offsetSec) < Math.abs(best.offsetSec)) {
          best = { r, idx, offsetSec, vid: `tram:${r.trip.number || r.trip.id}:${r.day.date}` };
        }
      }
      if (!best) return { status: 422, error: 'no tram expected near this stop right now' };
      const prev = this.sightings.get(best.vid);
      const blended = prev && now - prev.at < 300 ? prev.offsetSec * 0.35 + best.offsetSec * 0.65 : best.offsetSec;
      const s = { kind: 'sched', offsetSec: blended, d: best.r.trip.stops[best.idx].at, at: now, ttl: 900, count: (prev && now - prev.at < 900 ? prev.count : 0) + 1 };
      this.sightings.set(best.vid, s); this.sightHits.set(who, [...recent, now]);
      return { status: 201, sighting: { vehicleId: best.vid, line: best.r.trip.line, at: now, offsetSec: Math.round(blended), count: s.count } };
    }

    if (typeof vehicleId !== 'string' || !vehicleId || !Number.isFinite(lat) || !Number.isFinite(lon) || lon < w || lon > e || lat < so || lat > n)
      return { status: 400, error: 'invalid sighting' };

    if (vehicleId.startsWith('bus:')) {
      const busId = vehicleId.slice(4), v = this.bus.list.get(busId);
      const path = v?.shape && this.bus.data?.paths.get(v.shape);
      if (!v || !path) return { status: 404, error: 'vehicle not found' };
      const r = project(path, [lon, lat], Math.max(0, (v.d || 0) - 300), Infinity);
      if (r.off > 150) return { status: 422, error: 'not near this route' };
      if (v.d != null && Math.abs(r.at - v.d) > 2500) return { status: 422, error: 'too far from last known position' };
      const prev = this.sightings.get(vehicleId);
      const s = { kind: 'bus', d: r.at, at: now, ttl: 600, count: (prev && now - prev.at < 600 ? prev.count : 0) + 1 };
      this.sightings.set(vehicleId, s); this.sightHits.set(who, [...recent, now]);
      return { status: 201, sighting: { vehicleId, at: now, count: s.count } };
    }
    const i = vehicleId.indexOf(':'), feedId = vehicleId.slice(0, i), sched = this.sched.get(feedId);
    if (!sched?.data) return { status: 404, error: 'vehicle not found' };
    let match = null;
    for (const r of this.running(sched, now)) {
      if (`${sched.def.id}:${r.trip.number || r.trip.id}:${r.day.date}` === vehicleId) { match = r; break; }
    }
    if (!match) return { status: 404, error: 'vehicle not found' };
    const proj = project(match.trip.path, [lon, lat], 0, Infinity);
    if (proj.off > 150) return { status: 422, error: 'not near this line' };
    const expectedAt = timeAtDistance(match.trip, match.times, proj.at);
    if (expectedAt == null) return { status: 422, error: 'outside trip bounds' };
    const offsetSec = now - expectedAt;
    if (Math.abs(offsetSec) > 900) return { status: 422, error: 'outside plausible schedule window' };
    const prev = this.sightings.get(vehicleId);
    const blended = prev && now - prev.at < 300 ? prev.offsetSec * 0.35 + offsetSec * 0.65 : offsetSec;
    const s = { kind: 'sched', offsetSec: blended, d: proj.at, at: now, ttl: 900, count: (prev && now - prev.at < 900 ? prev.count : 0) + 1 };
    this.sightings.set(vehicleId, s); this.sightHits.set(who, [...recent, now]);
    return { status: 201, sighting: { vehicleId, at: now, offsetSec: Math.round(blended), count: s.count } };
  }

  fresh(u, now, max = this.c.delayMaxAgeSec) { return u && now - u.at < max; }
  // Every trip of a service running around `now`, with live times applied.
  *active(s, now, ahead = 0) {
    if (!s.data) return;
    const live = this.fresh(s.updates, now);
    // Yesterday's service runs past midnight, and a board looking ahead late in the evening needs tomorrow's.
    for (const back of [0, 1, -1]) {
      const day = serviceDay(now * 1000, back);
      if (now + ahead < day.start - 60) continue;
      for (const t of s.data.trips.values()) {
        const a = day.start + t.stops[0].arr, b = day.start + t.stops.at(-1).dep;
        if (now + ahead < a - 60 || now > b + 6 * 3600 || !runs(s.data.services, t.service, day)) continue;
        const u = live ? s.updates.map.get(t.id + '|' + day.date) || s.updates.map.get(t.id + '|') : null;
        if (!u && now > b + 60) continue;
        yield { trip: t, cancelled: !!u?.cancelled, live: !!u, times: realTimes(t, day.start, u), day };
      }
    }
  }
  // One entry per train number and day. A night train with coaches for two cities is listed twice in the
  // timetable but is one train: keep the one with live data, then the one with more stops.
  running(s, now, ahead = 0) {
    const best = new Map();
    for (const r of this.active(s, now, ahead)) {
      const k = (r.trip.number || r.trip.id) + '|' + r.day.date, o = best.get(k);
      if (!o || r.live - o.live > 0 || (r.live === o.live && r.trip.stops.length > o.trip.stops.length)) best.set(k, r);
    }
    return best.values();
  }
  vehicles(now = Date.now() / 1000, withoutFilter = null, motion = null) {
    const out = [], [w, so, e, n] = this.c.bbox, { data, list, delays } = this.bus;
    const noticesFresh=this.noticesFresh();
    const days=[serviceDay(now*1000),serviceDay(now*1000,1),serviceDay(now*1000,-1)];
    for (const v of list.values()) {
      if (now - v.at > this.c.bus.maxAgeSec) continue;
      const vid = 'bus:' + v.id;
      const t = data?.trips.get(v.trip), routeId = v.route || t?.route, line = data?.routes.get(routeId);
      const u = this.fresh(delays, now, this.c.bus.maxAgeSec) ? (delays.map.get(v.trip + '|' + v.date) || delays.map.get(v.trip + '|')) : null;
      if (u?.cancelled) continue;
      const at = u ? u.stops.find(s => s.stop === v.stop) : null;
      const path = v.shape && data.paths.get(v.shape);
      const sight = this.sightings.get(vid);
      const useSight = sight && now - sight.at < sight.ttl && sight.at > v.at;
      const anchorD = useSight ? sight.d : v.d, anchorAt = useSight ? sight.at : v.at;
      const departure=path && !useSight ? originDeparture(v,t,data,u,days) : null;
      const waiting=departure && departure.time>=now;
      const stationary=!useSight && !departure && v.stationary && now-v.at<90;
      const movementAt=departure?.time ?? anchorAt;
      const spd = path ? this.estimateSpeed(v, routeId, now) : { speed: 0, speedSource: null };
      // Fuse real city context: directional bus-probe traffic, upstream jam shockwaves, official alerts, weather, nearby rider warnings & OSM traffic signals
      const tr = path ? this.city.localTraffic(routeId, v.lat, v.lon, v.bearing, now) : { speed: null, ratio: 1, jam: false };
      const up = path ? this.city.upstreamTraffic(v.shape, anchorD, now) : null;
      const alertList = noticesFresh ? this.bus.alerts.get(routeId) || [] : [];
      let alertImpact = null;
      for (const a of alertList) { const c = classifyAlert(a); if (c && (!alertImpact || c.speedFactor < alertImpact.speedFactor)) alertImpact = c; }
      const ev = this.city.nearbyEvent(v.lon, v.lat, now * 1000);
      const rw = this.city.nearbyRoadwork(v.lon, v.lat);
      const wFresh = now - this.city.weather.at < 3600 ? this.city.weather : null;
      const histSpd = !spd.speed && tr.speed == null ? this.city.historicalSpeed(routeId, now) : null;
      const speedMod = (wFresh ? wFresh.speedFactor : 1) * (alertImpact ? alertImpact.speedFactor : 1) * (ev ? ev.speedFactor : 1) * (rw ? 0.78 : 1);
      const rawSpd = spd.speed > 0 ? spd.speed : (tr.speed ?? up?.speed ?? histSpd ?? 0);
      const blendedSpd = up && rawSpd > 0 ? Math.min(rawSpd, rawSpd * 0.55 + up.speed * 0.45) : rawSpd;
      const effSpeed = blendedSpd * speedMod;
      const effSource = spd.speedSource || (tr.speed != null || up || histSpd != null ? 'corridor' : null);
      const spreadAdd = (tr.jam || up?.jamAhead ? 70 : 0) + (alertImpact ? alertImpact.spreadAdd : 0) + (ev ? 60 : 0) + (rw ? 75 : 0);
      const stops = u && data ? u.stops.filter(s=>!s.skipped).map((s,i,calls)=>{
        const arr=s.arrTime ?? s.depTime;
        let dep=s.depTime ?? arr;
        if (arr && !s.depTime && calls[i+1]?.arrTime>arr) {
          const dwell=this.city.travel.dwell(s.stop,arr,now);
          if (dwell!=null) dep=arr+Math.min(dwell,45,(calls[i+1].arrTime-arr)*.3);
        }
        return {arr,dep,at:data.stops.get(s.stop)?.at};
      }).filter(s=>s.at) : null;
      let segment;
      const options={speed:effSpeed,speedSource:effSource,spreadAdd,
        profile:(start,end)=>{
          if (!segment || segment.start!==start || segment.end!==end) {
            segment={start,end,value:this.city.segmentProfile(v.shape,path,start,end,routeId,now)};
          }
          return segment.value;
        }};
      let pred=stationary ? null : waiting ? {d:anchorD,method:'predicted',spread:Math.round(35+(now-anchorAt)*.55)}
        : path ? predictDetail(path,anchorD,movementAt,stops,now,options) : null;
      let calibrated=false;
      if (!waiting && pred?.method==='predicted' && !useSight && line && now-anchorAt>=60) {
        const use=this.checks.useMotion(line,now);
        if (motion || use) {
          const trial=predictDetail(path,anchorD,movementAt,stops,now,{...options,motion:true});
          if (trial?.method==='predicted' && Number.isFinite(trial.d)) {
            if (motion) {
              const other=pointAt(path,use?pred.d:trial.d);
              motion.set(vid,{other:[other.lon,other.lat],used:use});
            }
            if (use) { pred=trial; calibrated=true; }
          }
        }
      }
      // If trip-updates had no prediction, refine dead-reckoning with the 1D Route Kalman Filter
      if (path && !stationary && !departure && !useSight && (!pred || pred.method !== 'predicted')) {
        const kf = this.kalman.predict(v.id, v.shape, now, effSpeed > 0 ? effSpeed : null, path.cum.at(-1));
        if (kf && kf.d > anchorD + 2) {
          // Capture the exact fallback before the filter takes over, only during scoring.
          if (withoutFilter) {
            const alt=pred ? pointAt(path,pred.d) : v;
            withoutFilter.set(vid,[alt.lon,alt.lat]);
          }
          pred = { d: kf.d, spread: Math.round(Math.max(kf.sigma, pred?.spread || 0) + spreadAdd), method: pred?.method || 'kinematic' };
        }
      }
      let express=false, expressUsed=false;
      if (path && line && !stationary && !waiting && !useSight && pred?.method!=='predicted' &&
          !u?.stops.some(s=>s.skipped)) {
        const trial=scheduledAdvance(v,t,days,movementAt,now);
        if (trial!==null) {
          express=true;
          expressUsed=this.checks.useExpress(line,now);
          if (motion) {
            const other=expressUsed ? (pred ? pointAt(path,pred.d) : v) : pointAt(path,trial);
            motion.set(vid,{other:[other.lon,other.lat],used:expressUsed,express:true});
            withoutFilter?.delete(vid);
          }
          if (expressUsed) pred={d:trial,method:'kinematic',
            spread:Math.round(Math.max(pred?.spread||0,70+(trial-anchorD)*.35+spreadAdd))};
        }
      }
      const d = pred ? pred.d : (useSight ? sight.d : null);
      const p = d == null ? v : { ...pointAt(path, d), d };
      const source = useSight ? 'crowd' : pred ? pred.method : 'gps';
      const spread = useSight ? Math.round(35 + (now - sight.at) * 0.45) : pred?.spread;
      const factors = [];
      if (tr.jam || up?.jamAhead) factors.push('jam');
      if (wFresh && wFresh.label !== 'clear') factors.push(wFresh.label);
      if (alertImpact) factors.push(alertImpact.kind);
      if (ev) factors.push('event');
      if (rw) factors.push('roadworks');
      const sigsAhead = path && p.d != null ? this.city.signalsAlong(v.shape, path).filter(s => s.d > p.d && s.d <= p.d + 1200).length : 0;
      const upcoming = [];
      for (const stop of u?.stops || []) {
        const expected = stop.arrTime ?? stop.depTime, name = data?.stops.get(stop.stop)?.name;
        if (name && !stop.skipped && expected >= now) upcoming.push({ name, expected, id:stop.stop });
        if (upcoming.length === 5) break;
      }
      out.push({ id: vid, mode: 'bus', operator: 'Autolinee Toscane', calibrated:calibrated || undefined, notices: alertList.length ? routeId : undefined, line: line || '', dest: t?.headsign || '', lat: p.lat, lon: p.lon, bearing: p.bearing,
        stationary:stationary || undefined,offRoute:v.offRoute || undefined,
        originAt:waiting?departure.time:undefined, originLive:waiting?departure.live:undefined,
        longLeg:express || pred?.longLeg || undefined, expressUsed:expressUsed || undefined,
        gpsLat: d != null ? v.lat : undefined, gpsLon: d != null ? v.lon : undefined, spread, sightings: useSight ? sight.count : undefined,
        factors: factors.length ? factors : undefined, signalsAhead: sigsAhead || undefined,
        nextStopId:upcoming[0]?.id, upcoming, next: upcoming[0]?.name ?? (!u ? data?.stops.get(v.stop)?.name : undefined), nextAt: upcoming[0]?.expected, delay: u ? u.delay ?? at?.arrDelay ?? null : null,
        path: v.shape ? 'bus:' + v.shape : undefined, d: p.d, source, within: !waiting && !pred?.longLeg && pred?.method === 'predicted' ? howClose(this.accuracy, 'bus', now - v.at) : undefined, at: anchorAt });
    }
    // Live FlixBus intercity coaches (GPS-tracked + live trip-updates delays)
    for (const v of this.flixbus.list.values()) {
      if (now - v.at > (this.c.flixbus?.maxAgeSec || 600)) continue;
      const u = this.fresh(this.flixbus.delays, now, 600)
        ? (this.flixbus.delays.map.get(v.trip + '|' + (v.date || '')) || this.flixbus.delays.map.get(v.trip + '|'))
        : null;
      if (u?.cancelled) continue;
      const ahead = u?.stops.find(s => (s.arrTime ?? s.depTime) >= now);
      const delay = u ? (u.delay ?? ahead?.arrDelay ?? ahead?.depDelay ?? null) : null;
      out.push({ id: 'flixbus:' + v.id, mode: 'bus', operator: 'FlixBus', line: v.route || 'FlixBus', dest: '', lat: v.lat, lon: v.lon, bearing: v.bearing || 0, source: 'gps', delay, nextAt: ahead?.arrTime ?? ahead?.depTime, at: v.at });
    }
    // Single-rail tram headway coupling: collect active positive delays on calibrated trams so trailing trams on the same line/direction don't overtake.
    const tramDelays = [];
    const tramSched = this.sched.get('tram');
    if (tramSched?.data) {
      for (const r of this.running(tramSched, now)) {
        if (r.cancelled) continue;
        const vid = `tram:${r.trip.number || r.trip.id}:${r.day.date}`;
        const sight = this.sightings.get(vid);
        if (!sight || now - sight.at >= sight.ttl || sight.offsetSec <= 30) continue;
        const age = now - sight.at, decay = age > 600 ? Math.max(0, 1 - (age - 600) / 300) : 1;
        tramDelays.push({ vid, line: r.trip.line, dest: r.trip.headsign, start: r.times[0].dep, offset: sight.offsetSec * decay, at: sight.at });
      }
    }
    for (const s of this.sched.values()) for (const r of this.running(s, now)) {
      if (r.cancelled) continue;
      const vid = `${s.def.id}:${r.trip.number || r.trip.id}:${r.day.date}`;
      const sight = this.sightings.get(vid);
      const useSight = sight && now - sight.at < sight.ttl;
      const sightAge = useSight ? now - sight.at : 0;
      const decay = useSight ? (sightAge > 600 ? Math.max(0, 1 - (sightAge - 600) / 300) : 1) : 0;
      let effOffset = useSight ? sight.offsetSec * decay : 0;
      let coupled = false;
      if (!useSight && s.def.mode === 'tram' && tramDelays.length) {
        const myStart = r.times[0].dep;
        for (const lead of tramDelays) {
          const headway = myStart - lead.start;
          if (lead.line === r.trip.line && lead.dest === r.trip.headsign && headway > 0 && headway <= 720) {
            const prop = lead.offset * 0.55 * (1 - headway / 900);
            if (prop > effOffset) { effOffset = prop; coupled = true; }
          }
        }
      }
      const mode = r.trip.line === 'BUS' ? 'bus' : s.def.mode;
      const phys = mode === 'tram' ? { ramp: 12, dwell: 12 } : /^(FR|FA|NTV)$/.test(r.trip.line) ? { ramp: 24, dwell: 0 } : { ramp: 18, dwell: 0 };
      const p = locate(r.trip, r.times, now - effOffset, phys);
      if (!p || p.lon < w || p.lon > e || p.lat < so || p.lat > n) continue;
      const source = useSight || coupled ? 'crowd' : r.live ? 'delay' : 'timetable';
      const delay = useSight || coupled ? Math.round((r.live ? p.delay : 0) + effOffset) : r.live ? p.delay : null;
      const spread = useSight ? Math.round(35 + sightAge * 0.4) : coupled ? 110 : mode === 'tram' ? 140 : r.live ? 180 : 350;
      const upcoming = [];
      for (let i = p.next; i < r.times.length && upcoming.length < 5; i++) {
        if (!r.times[i].skipped) upcoming.push({ name: r.trip.stops[i].name, expected: r.times[i].arr + Math.round(effOffset) });
      }
      // "BUS" lines in the train timetable are replacement coaches: they must not be drawn as trains.
      out.push({ id: vid, mode, operator: s.def.operator, line: r.trip.line, number: r.trip.number, dest: r.trip.headsign,
        lat: p.lat, lon: p.lon, bearing: p.bearing, spread, sightings: useSight ? sight.count : undefined,
        upcoming, next: upcoming[0]?.name, nextAt: upcoming[0]?.expected,
        path: `${s.def.id}:${s.data.version}-${s.data.paths.indexOf(r.trip.path)}`, d: p.d,
        delay, source, within: r.live && !useSight ? howClose(this.accuracy, 'train') : undefined, at: useSight ? sight.at : r.live ? s.updates.at : now });
    }
    markPairs(out);
    return out;
  }
  // The version stops an old number from pointing at another track after a new timetable arrives.
  trackPath(data, key) { const [v, i] = key.split('-'); return data && v === data.version ? data.paths[i] : null; }
  // The street or track a vehicle follows, cut to the area: `from` is the distance at its first point.
  path(id) {
    const i = id.indexOf(':'), kind = id.slice(0, i), key = id.slice(i + 1);
    const p = kind === 'bus' ? this.bus.data?.paths.get(key) : this.trackPath(this.sched.get(kind)?.data, key);
    if (!p) return null;
    const [w, s, e, n] = this.c.bbox, near = ([x, y]) => x > w - .02 && x < e + .02 && y > s - .02 && y < n + .02;
    let a = p.points.findIndex(near), b = p.points.findLastIndex(near);
    if (a < 0) return null;
    a = Math.max(0, a - 1); b = Math.min(p.points.length - 1, b + 1);
    const sigs = kind === 'bus' ? this.city.signalsAlong(key, p).filter(s => s.d >= p.cum[a] && s.d <= p.cum[b]).map(s => [s.lon, s.lat]) : undefined;
    return { points: p.points.slice(a, b + 1).map(q => [+q[0].toFixed(6), +q[1].toFixed(6)]), cum: p.cum.slice(a, b + 1).map(x => +x.toFixed(1)), signals: sigs?.length ? sigs : undefined };
  }
  // What riders must be told on screen. Never an empty map without a reason.
  problems(now = Date.now() / 1000) {
    const out = [], newest = Math.max(0, ...[...this.bus.list.values()].map(v => v.at));
    if (now - this.bus.at > 120 || now - newest > this.c.bus.maxAgeSec) out.push({ feed: 'bus', problem: 'down' });
    for (const s of this.sched.values()) {
      // The last service day ends when its last trip does, not at midnight.
      const nightService = () => !!s.data.trips?.size && !this.running(s, now).next().done;
      if (!s.data) out.push({ feed: s.def.id, problem: 'down' });
      else if (s.data.lastDay < serviceDay(now * 1000).date && !nightService()) out.push({ feed: s.def.id, problem: 'expired' });
      else if (s.def.mode==='tram' && s.data.services && !this.tramStatus(now*1000).active && !nightService()) out.push({feed:'tram',problem:'noCalendar'});
      else if (s.def.mode === 'tram' && s.data.lastDay <= serviceDay((now + 3 * 86400) * 1000).date) out.push({ feed: s.def.id, problem: 'expiring', until: s.data.lastDay });
      else if (s.def.updates && !this.fresh(s.updates, now)) out.push({ feed: s.def.id, problem: 'no-live' });
    }
    return out;
  }
  board(station, now = Date.now() / 1000, limit = 15) {
    const out = [];
    for (const s of this.sched.values()) {
      if (s.def.mode !== 'train') continue;
      for (const r of this.running(s, now, 3 * 3600)) {
        const i = r.trip.stops.findIndex(x => dist([x.lon, x.lat], [station.lon, station.lat]) < station.radius);
        if (i < 0) continue;
        const t = r.times[i], last = i === r.trip.stops.length - 1;
        if (t.dep < now - 60 || t.dep > now + 3 * 3600) continue;
        out.push({ operator: s.def.operator, line: r.trip.line, number: r.trip.number, kind: last ? 'arrival' : 'departure', place: last ? r.trip.stops[0].name : r.trip.headsign,
          planned: t.planned, expected: t.dep, delay: r.live ? t.delay : null, platform: s.data.platforms.get(t.platform), cancelled: r.cancelled || !!t.skipped });
      }
    }
    return out.sort((a, b) => a.expected - b.expected).slice(0, limit).sort((a, b) => a.planned - b.planned); // the next ones to run, listed by timetable like the station's own board
  }
  stops() {
    const [w, s, e, n] = this.c.bbox, stops = [];
    for (const [id, {name, at: [lon, lat]}] of this.bus.data?.stops || []) {
      if (name && lon >= w && lon <= e && lat >= s && lat <= n)
        stops.push({ id: 'bus:' + id, name, lon, lat, mode: 'bus' });
    }
    const seen = new Set();
    for (const trip of this.sched.get('tram')?.data?.trips.values() || []) {
      for (const { id, name, lon, lat } of trip.stops) {
        if (seen.has(id)) continue;
        seen.add(id);
        stops.push({ id, name, lon, lat, mode: 'tram' });
      }
    }
    return stops;
  }
  busBoard(id, now, limit) {
    const { data, delays, list } = this.bus, stop = data?.stops.get(id);
    if (!stop) return null;
    const live = !!this.fresh(delays, now, this.c.bus.maxAgeSec), arrivals = [];
    if (live) {
      const ids = new Map();
      for (const v of list.values()) {
        if (now - v.at > this.c.bus.maxAgeSec) continue;
        ids.set(v.trip + '|' + (v.date || ''), 'bus:' + v.id);
        ids.set(v.trip + '|', 'bus:' + v.id);
      }
      for (const [key, update] of delays.map) {
        if (update.cancelled) continue;
        const trip = data.trips.get(key.slice(0, key.lastIndexOf('|')));
        if (!trip) continue;
        for (const call of update.stops) {
          if (call.stop !== id || call.skipped) continue;
          // A bus waiting at the stop is still boardable until its departure.
          const useArrival = Number.isFinite(call.arrTime) && call.arrTime >= now;
          const expected = useArrival ? call.arrTime : call.depTime;
          if (!Number.isFinite(expected) || expected < now || expected > now + 3600) continue;
          const delay = (useArrival ? call.arrDelay : call.depDelay) ?? update.delay ?? null;
          arrivals.push({ vehicleId: ids.get(key), line: data.routes.get(trip.route) || '', dest: trip.headsign,
            expected, delay, source: 'predicted' });
        }
      }
    }
    return { stopId: 'bus:' + id, name: stop.name, live, updatedAt: live ? delays.at : null, arrivals: arrivals.sort((a,b) => a.expected - b.expected).slice(0, limit) };
  }
  stopBoard(stopId, now = Date.now() / 1000, limit = 10) {
    if (stopId.startsWith('bus:')) return this.busBoard(stopId.slice(4), now, limit);
    const tram = this.sched.get('tram');
    if (!tram?.data) return null;
    let stopName = null;
    const platforms=tramPlatforms(tram.data,stopId);
    const out = [];
    for (const r of this.running(tram, now, 3600)) {
      if (r.cancelled) continue;
      const idx = r.trip.stops.findIndex(st => platforms.has(st.id));
      if (idx < 0) continue;
      stopName ||= r.trip.stops[idx].name;
      const vid = `tram:${r.trip.number || r.trip.id}:${r.day.date}`;
      const sight = this.sightings.get(vid);
      const useSight = sight && now - sight.at < sight.ttl;
      const age = useSight ? now - sight.at : 0;
      const decay = useSight ? (age > 600 ? Math.max(0, 1 - (age - 600) / 300) : 1) : 0;
      const effOffset = useSight ? Math.round(sight.offsetSec * decay) : 0;
      const planned = r.times[idx].arr, expected = planned + effOffset;
      if (expected < now - 45 || expected > now + 3600) continue;
      out.push({ vehicleId: vid, line: r.trip.line, dest: r.trip.headsign, planned, expected, delay: useSight ? effOffset : null, source: useSight ? 'crowd' : 'timetable' });
    }
    if (!stopName) stopName = this.stops().find(x => x.mode === 'tram' && x.id === stopId)?.name;
    if (!stopName) return null;
    return { stopId, name: stopName, active:this.tramStatus(now*1000).active, arrivals: out.sort((a, b) => a.expected - b.expected).slice(0, limit) };
  }
  lines() {
    const f = [];
    for (const s of this.sched.values()) {
      for (const l of s.data?.lines || [])
        f.push({ type: 'Feature', properties: { mode: s.def.mode, line: l.line }, geometry: { type: 'LineString', coordinates: l.points } });
      if (s.def.mode === 'tram' && s.data) {
        const stations=new Map();
        for (const trip of s.data.trips.values()) for (const st of trip.stops) {
          if (!stations.has(st.id)) stations.set(st.id,{st,lines:new Set()});
          stations.get(st.id).lines.add(trip.line.replace(/^(T\d+)\..*$/,'$1'));
        }
        for (const {st,lines} of stations.values()) {
          const label=[...lines].sort().join(' · ');
          f.push({type:'Feature',properties:{mode:'tram-stop',id:st.id,name:st.name,label},
            geometry:{type:'Point',coordinates:[st.lon,st.lat]}});
        }
      }
    }
    return { type: 'FeatureCollection', features: f };
  }
}

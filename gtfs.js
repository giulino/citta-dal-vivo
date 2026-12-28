// Reads GTFS timetable files and works out where a vehicle should be.
import { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';
import AdmZip from 'adm-zip';

// Big files are read in pieces: one string cannot hold the largest timetables.
export function* csv(buf, chunk = 1 << 24) {
  let head = null, pos = buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF ? 3 : 0;
  while (pos < buf.length) {
    // Cut only at a line end that is outside quotes.
    let end = Math.min(buf.length, pos + chunk), quotes = 0;
    if (end < buf.length) {
      for (let i = pos; i < end; i++) if (buf[i] === 34) quotes++;
      let cut = -1, q = quotes;
      for (let i = end - 1; i >= pos; i--) { if (buf[i] === 34) q--; else if (buf[i] === 10 && q % 2 === 0) { cut = i + 1; break; } }
      if (cut < 0) { chunk *= 2; continue; }
      end = cut;
    }
    for (const row of lines(buf.toString('utf8', pos, end))) {
      if (!head) { head = row.map(h => h.trim()); continue; }
      if (row.length === 1 && row[0] === '') continue;
      const o = {};
      for (let i = 0; i < head.length; i++) o[head[i]] = row[i] ?? '';
      yield o;
    }
    pos = end;
  }
}
function* lines(text) {
  let pos = 0;
  const n = text.length;
  while (pos < n) {
    const row = [];
    for (;;) {
      let cell;
      if (text[pos] === '"') {
        cell = ''; pos++;
        for (;;) {
          const q = text.indexOf('"', pos);
          if (q < 0) { cell += text.slice(pos); pos = n; break; }
          cell += text.slice(pos, q); pos = q + 1;
          if (text[pos] === '"') { cell += '"'; pos++; } else break;
        }
        while (pos < n && text[pos] !== ',' && text[pos] !== '\n') pos++;
      } else {
        const start = pos;
        while (pos < n && text[pos] !== ',' && text[pos] !== '\n') pos++;
        cell = text.slice(start, pos).trim();
      }
      row.push(cell);
      if (text[pos] === ',') { pos++; continue; }
      pos++; break;
    }
    yield row;
  }
}

// One zip can hold the files at its root, in folders (one per area) or in nested zips.
export function openFeeds(buf) {
  const groups = new Map();
  for (const e of new AdmZip(buf).getEntries()) {
    if (e.isDirectory) continue;
    if (/\.(zip|gtfs)$/i.test(e.entryName)) { groups.set(e.entryName, openFeeds(e.getData())); continue; }
    const i = e.entryName.lastIndexOf('/');
    const dir = e.entryName.slice(0, i + 1);
    if (!groups.has(dir)) groups.set(dir, {});
    groups.get(dir)[e.entryName.slice(i + 1)] = () => e.getData();
  }
  return [...groups.values()].flat().filter(f => f['routes.txt'] && f['trips.txt']);
}
const rows = (f, name) => f[name] ? csv(f[name]()) : [];

// Reads one file of a zip piece by piece, so an 800 MB timetable never has to fit in memory.
async function* rowsOf(entry) {
  const src = Readable.from([entry.getCompressedData()]);
  const text = entry.header.method === 0 ? src : src.pipe(createInflateRaw());
  let rest = Buffer.alloc(0), head = null;
  for await (const part of text) {
    const buf = rest.length ? Buffer.concat([rest, part]) : part;
    // Cut at the last line end outside quotes; `rest` always starts at the start of a row.
    let cut = 0, open = false;
    for (let i = 0; i < buf.length; i++) { if (buf[i] === 34) open = !open; else if (buf[i] === 10 && !open) cut = i + 1; }
    rest = Buffer.from(buf.subarray(cut));
    if (cut) yield* batch(buf.subarray(0, cut));
  }
  if (rest.length) yield* batch(rest);
  function* batch(b) {
    for (const o of csv(head ? Buffer.concat([head, b]) : b)) yield o;
    if (!head) head = Buffer.from(b.subarray(0, b.indexOf(10) + 1));
  }
}
// Version for buses: names, stops and the street route of every trip that enters the area.
// Index local departures as flat trip/time pairs. The region’s stop_times
// file can contain millions of rows and is not necessarily sorted.
function departureSeconds(value) {
  const m=/^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(value||'');
  return m ? Number(m[1])*3600+Number(m[2])*60+Number(m[3]) : null;
}
function collectLongLegs(trip,calls,out,paths) {
  if (!trip || trip[3]?.[0]<0 || !out.shapes[trip[2]]) return;
  calls.sort((a,b)=>a.seq-b.seq);
  if (calls.some((c,i)=>i && c.seq===calls[i-1].seq)) return;
  for (let i=1;i<calls.length;i++) {
    const a=calls[i-1], b=calls[i], length=b.d-a.d;
    if (!(a.d>=0 && length>=2000)) continue;
    const dep=departureSeconds(a.dep), arr=departureSeconds(b.arr);
    if (dep===null || arr===null || arr<=dep || length/(arr-dep)<4 || length/(arr-dep)>32) continue;
    if (!paths.has(trip[2])) paths.set(trip[2],buildPath(out.shapes[trip[2]]));
    const path=paths.get(trip[2]);
    const matches=c=>{
      const stop=out.stops[c.id], p=pointAt(path,c.d);
      return stop && dist(stop.at,[p.lon,p.lat])<=100;
    };
    if (b.d>path.cum.at(-1)+100 || !matches(a) || !matches(b)) continue;
    (trip[4]??=[]).push([a.d,Math.min(b.d,path.cum.at(-1)),dep,arr]);
  }
}
export async function loadBusTimetable(buf, bbox) {
  const out = { trips: {}, routes: {}, stops: {}, shapes: {}, tripsRead: 0, noShape: 0,
    services: Object.create(null), calls: Object.create(null), tripIds: [], invalidCalls: 0 };
  const inside = (lon, lat) => lon > bbox[0] && lon < bbox[2] && lat > bbox[1] && lat < bbox[3];
  const groups = new Map();
  for (const e of new AdmZip(buf).getEntries()) { const i = e.entryName.lastIndexOf('/') + 1, d = e.entryName.slice(0, i); if (!groups.has(d)) groups.set(d, {}); groups.get(d)[e.entryName.slice(i)] = e; }
  for (const f of groups.values()) {
    if (!f['routes.txt'] || !f['trips.txt']) continue;
    const service = id => out.services[id] ??= {add:[], del:[]};
    const weekdays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    if (f['calendar.txt']) for await (const c of rowsOf(f['calendar.txt'])) {
      Object.assign(service(c.service_id), {start:c.start_date,end:c.end_date,week:weekdays.map(k=>c[k]==='1')});
    }
    if (f['calendar_dates.txt']) for await (const c of rowsOf(f['calendar_dates.txt'])) {
      if (c.exception_type==='1' || c.exception_type==='2')
        service(c.service_id)[c.exception_type==='1'?'add':'del'].push(c.date);
    }
    for await (const r of rowsOf(f['routes.txt'])) out.routes[r.route_id] = r.route_short_name || r.route_long_name;
    // All stops, also outside the area: a bus on its way out still needs the times of the stops ahead of it.
    if (f['stops.txt']) for await (const s of rowsOf(f['stops.txt'])) out.stops[s.stop_id] = { name: s.stop_name, at: [+s.stop_lon, +s.stop_lat] };
    const here = new Set(), known = new Set(), raw = {};
    if (f['shapes.txt']) {
      // Twice: first to learn which routes enter the area, then to keep only those.
      for await (const r of rowsOf(f['shapes.txt'])) { known.add(r.shape_id); if (inside(+r.shape_pt_lon, +r.shape_pt_lat)) here.add(r.shape_id); }
      for await (const r of rowsOf(f['shapes.txt'])) if (here.has(r.shape_id)) (raw[r.shape_id] ??= []).push(+r.shape_pt_sequence, +r.shape_pt_lon, +r.shape_pt_lat); // flat: a third of the memory
    }
    for (const id in raw) {
      const r = raw[id], order = Array.from({ length: r.length / 3 }, (_, i) => i * 3).sort((a, b) => r[a] - r[b]);
      out.shapes[id] = thin(order.map(i => [+r[i + 1].toFixed(6), +r[i + 2].toFixed(6)])); delete raw[id];
    }
    const localTrips=new Map();
    for await (const t of rowsOf(f['trips.txt'])) {
      out.tripsRead++;
      if (!known.has(t.shape_id)) out.noShape++; else if (!here.has(t.shape_id)) continue;
      out.trips[t.trip_id] = [t.route_id, t.trip_headsign, t.shape_id];
      const trip = out.trips[t.trip_id];
      trip[5] = t.service_id;
      trip.index = out.tripIds.push(t.trip_id)-1;
      localTrips.set(t.trip_id,trip);
    }
    // Buffer one trip. Repeated blocks cannot guarantee consecutive stops.
    const seen=new Set(), paths=new Map();
    let current, calls=[];
    if (f['stop_times.txt']) for await (const r of rowsOf(f['stop_times.txt'])) {
      const trip=localTrips.get(r.trip_id);
      if (trip!==current) {
        collectLongLegs(current,calls,out,paths);
        current=trip;
        calls=[];
        if (seen.has(trip)) trip[4]=null;
        else if (trip) seen.add(trip);
      }
      if (!trip) continue;
      const seq=Number(r.stop_sequence);
      if (!r.stop_sequence?.trim() || !Number.isSafeInteger(seq) || seq<0) {
        trip[3]=[-1,null,null];
        continue;
      }
      const stop = out.stops[r.stop_id];
      if (stop && inside(...stop.at) && r.pickup_type!=='1') {
        const at=departureSeconds(r.departure_time || r.arrival_time);
        if (at===null) out.invalidCalls++;
        else (out.calls[r.stop_id] ??= []).push(trip.index,at);
      }
      if (trip[4]!==null) calls.push({seq,id:r.stop_id,dep:r.departure_time,arr:r.arrival_time,
        d:r.shape_dist_traveled?.trim()?Number(r.shape_dist_traveled):NaN});
      if (trip[3] && seq>trip[3][0]) continue;
      const seconds=departureSeconds(r.departure_time);
      trip[3]=trip[3]?.[0]===seq || seconds===null || !r.stop_id
        ? [seq,null,null] : [seq,r.stop_id,seconds];
    }
    collectLongLegs(current,calls,out,paths);
  }
  return out;
}
// Drops points that lie within half a metre of the straight line between their neighbours (Douglas-Peucker).
export function thin(p, tol = .5) {
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const todo = [[0, p.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(); let far = 0, at = -1;
    const k = Math.cos(p[a][1] * Math.PI / 180), dx = (p[b][0] - p[a][0]) * k, dy = p[b][1] - p[a][1], l2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const x = (p[i][0] - p[a][0]) * k, y = p[i][1] - p[a][1], f = l2 ? Math.max(0, Math.min(1, (x * dx + y * dy) / l2)) : 0;
      const d = Math.hypot(x - f * dx, y - f * dy) * R; if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
export function openBusTimetable(d) {
  const services = new Map(Object.entries(d.services || {}).map(([id,s])=>
    [id,{...s,add:new Set(s.add),del:new Set(s.del)}]));
  return { services, calls:d.calls, tripIds:d.tripIds, invalidCalls:d.invalidCalls,
    trips: new Map(Object.entries(d.trips).map(([id, [route, headsign, shape,origin,express,service]]) => [id, { route, headsign, shape, express, service, origin:origin?.[1] ? origin : null }])), routes: new Map(Object.entries(d.routes)), stops: new Map(Object.entries(d.stops)),
    paths: new Map(Object.entries(d.shapes).map(([id, p]) => [id, buildPath(p)])), tripsRead: d.tripsRead, noShape: d.noShape };
}

const R = 111320;
export function dist(a, b) {
  const k = Math.cos((a[1] + b[1]) * Math.PI / 360);
  return Math.hypot((a[0] - b[0]) * R * k, (a[1] - b[1]) * R);
}
export function bearing(a, b) {
  const k = Math.cos(a[1] * Math.PI / 180);
  return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180 / Math.PI + 360) % 360;
}
const secs = t => { const m = /^\s*(\d+):(\d+):(\d+)/.exec(t || ''); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };

function buildPath(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  return { points, cum };
}
// Distance along the path of the closest point to p, never going back before `from`.
// The path may pass the same place twice, so take the first close match, not the global best.
export function project(path, p, from, stopAfter = 400) {
  let best = Infinity, at = from, seen = false;
  const k = Math.cos(p[1] * Math.PI / 180);
  for (let i = 1; i < path.points.length; i++) {
    if (path.cum[i] < from) continue;
    const a = path.points[i - 1], b = path.points[i];
    const dx = (b[0] - a[0]) * k, dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    let f = l2 ? (((p[0] - a[0]) * k) * dx + (p[1] - a[1]) * dy) / l2 : 0;
    f = Math.max(0, Math.min(1, f));
    const q = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    const d = dist(p, q), along = path.cum[i - 1] + (path.cum[i] - path.cum[i - 1]) * f;
    if (d < best && along >= from) { best = d; at = along; }
    if (best < 60) seen = true;
    if (seen && d > stopAfter) break;
  }
  return { at, off: best };
}
export function pointAt(path, d) {
  const { points, cum } = path;
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const a = points[lo], b = points[hi] || a, span = cum[hi] - cum[lo];
  const f = span ? Math.max(0, Math.min(1, (d - cum[lo]) / span)) : 0;
  return { lon: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f, bearing: bearing(a, b) };
}

// Full version for trams and trains. Keeps only trips that stop inside the bbox.
// `tracks` (optional) holds the real track between neighbouring stops, for operators whose own drawing is poor.
export function loadSchedule(buf, bbox, tracks = null) {
  const trips = new Map(), lines = new Map(), services = new Map();
  const platforms = new Map(); let lastDay = '';
  for (const f of openFeeds(buf)) {
    const stops = new Map();
    for (const s of rows(f, 'stops.txt')) if (s.platform_code) platforms.set(s.stop_id, s.platform_code);
    for (const s of rows(f, 'stops.txt')) stops.set(s.stop_id, { id: s.stop_id, name: s.stop_name, lon: +s.stop_lon, lat: +s.stop_lat });
    const inside = new Set([...stops.values()].filter(s => s.lon > bbox[0] && s.lon < bbox[2] && s.lat > bbox[1] && s.lat < bbox[3]).map(s => s.id));
    const wanted = new Set();
    for (const r of rows(f, 'stop_times.txt')) if (inside.has(r.stop_id)) wanted.add(r.trip_id);
    // Also trains that run through the area without stopping in it.
    const through = new Set();
    for (const r of rows(f, 'shapes.txt')) if (+r.shape_pt_lon > bbox[0] && +r.shape_pt_lon < bbox[2] && +r.shape_pt_lat > bbox[1] && +r.shape_pt_lat < bbox[3]) through.add(r.shape_id);
    const routes = new Map();
    for (const r of rows(f, 'routes.txt')) routes.set(r.route_id, r.route_short_name || r.route_long_name);
    const mine = new Map();
    for (const t of rows(f, 'trips.txt')) if (wanted.has(t.trip_id) || through.has(t.shape_id))
      mine.set(t.trip_id, { id: t.trip_id, route: t.route_id, line: routes.get(t.route_id) || '', number: t.trip_short_name || '', headsign: t.trip_headsign || '', service: t.service_id, shape: t.shape_id, stops: [] });
    for (const r of rows(f, 'stop_times.txt')) {
      const t = mine.get(r.trip_id), s = stops.get(r.stop_id);
      if (t && s) t.stops.push({ ...s, seq: +r.stop_sequence, arr: secs(r.arrival_time), dep: secs(r.departure_time) });
    }
    const usedShapes = new Set([...mine.values()].map(t => t.shape).filter(Boolean)), raw = new Map();
    for (const r of rows(f, 'shapes.txt')) if (usedShapes.has(r.shape_id)) {
      if (!raw.has(r.shape_id)) raw.set(r.shape_id, []);
      raw.get(r.shape_id).push([+r.shape_pt_sequence, +r.shape_pt_lon, +r.shape_pt_lat]);
    }
    const paths = new Map();
    for (const [id, p] of raw) paths.set(id, buildPath(p.sort((a, b) => a[0] - b[0]).map(x => [x[1], x[2]])));
    const cache = new Map();
    for (const t of mine.values()) {
      t.stops.sort((a, b) => a.seq - b.seq);
      fillTimes(t.stops);
      if (t.stops.length < 2 || t.stops[0].dep == null) continue;
      const key = (t.shape || '') + '|' + t.stops.map(s => s.id).join('>');
      let c = cache.get(key);
      if (!c) { c = onTracks(tracks, t.stops) || place(paths.get(t.shape), t.stops); cache.set(key, c); if (t.shape) lines.set(key, { line: t.line, points: c.path.points }); }
      t.path = c.path; t.stops.forEach((s, i) => { s.at = c.at[i]; });
      t.headsign ||= t.stops.at(-1).name;
      trips.set(t.id, t);
    }
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const svc = id => { if (!services.has(id)) services.set(id, { add: new Set(), del: new Set() }); return services.get(id); };
    // BusOne adds made-up "provisional" dates that run next year's versions of a train today, as duplicates.
    // It also ships the operator's own calendar inside busone_calendar.json: use that one.
    let own = null;
    if (f['busone_calendar.json']) {
      own = JSON.parse(f['busone_calendar.json']().toString('utf8')).original_calendars;
      if (!own?.['calendar.txt'] && !own?.['calendar_dates.txt']) throw new Error('busone_calendar.json has no original calendars');
    }
    const cal = name => own ? csv(Buffer.from(own[name] || '')) : rows(f, name);
    for (const c of cal('calendar.txt')) Object.assign(svc(c.service_id), { week: days.map(d => c[d] === '1'), start: c.start_date, end: c.end_date });
    for (const c of cal('calendar_dates.txt')) svc(c.service_id)[c.exception_type === '1' ? 'add' : 'del'].add(c.date);
  }
  const used = new Set([...trips.values()].map(t => t.service));
  for (const id of used) { const s = services.get(id); if (!s) continue; for (const d of s.add) if (d > lastDay) lastDay = d; if (s.week?.some(Boolean) && s.end > lastDay) lastDay = s.end; }
  return { version: '0', trips, services, platforms, lastDay, lines: [...lines.values()], paths: [...new Set([...trips.values()].map(t => t.path))] };
}
function onTracks(tracks, stops) {
  if (!tracks) return null;
  const points = [], marks = [0];
  for (let i = 1; i < stops.length; i++) {
    const l = tracks[stops[i - 1].id + '>' + stops[i].id]; if (!l) return null; // a new stop: use the operator's drawing
    points.push(...(points.length ? l.slice(1) : l)); marks.push(points.length - 1);
  }
  const path = buildPath(points);
  return { path, at: marks.map(i => path.cum[i]) };
}
function place(path, stops) {
  const pts = stops.map(s => [s.lon, s.lat]);
  if (path && path.points.length > 1) {
    const at = []; let from = 0, bad = false;
    for (const p of pts) { const r = project(path, p, from); if (r.off > 1500) bad = true; at.push(from = r.at); }
    if (!bad) return { path, at };
  }
  const p = buildPath(pts); // no usable shape: straight lines between stops
  return { path: p, at: p.cum };
}
// GTFS lets minor stops leave times empty: spread them evenly between known ones.
function fillTimes(s) {
  for (const x of s) { x.arr ??= x.dep; x.dep ??= x.arr; }
  for (let i = 1; i < s.length; i++) if (s[i].arr == null) {
    let j = i; while (j < s.length && s[j].arr == null) j++;
    if (j === s.length) { s.length = i; return; }
    for (let k = i; k < j; k++) s[k].arr = s[k].dep = Math.round(s[i - 1].dep + (s[j].arr - s[i - 1].dep) * (k - i + 1) / (j - i + 1));
  }
}

// --- Time: GTFS times count from "noon minus 12 hours" of the local service day ---
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const local = ms => { const p = Object.fromEntries(fmt.formatToParts(ms).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second); };
export function serviceDay(nowMs, back = 0) {
  const d = new Date(local(nowMs) - back * 864e5);
  const noonUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
  const start = noonUtc - (local(noonUtc) - noonUtc) - 12 * 36e5;
  return { date: d.toISOString().slice(0, 10).replace(/-/g, ''), weekday: d.getUTCDay(), start: start / 1000 };
}
export function runs(services, id, day) {
  const s = services.get(id);
  if (!s || s.del.has(day.date)) return false;
  return s.add.has(day.date) || !!(s.week?.[day.weekday] && s.start <= day.date && day.date <= s.end);
}

// Applies live delays. A delay carries on to later stops until a newer one replaces it.
// `seen` times were really observed. The others are forecasts, and forecasts must be possible:
// a train does not leave before its timetable, and does not cover a stretch in under 80% of the planned time.
// When >= 2 consecutive observed stops show a real delay drift, carries a gentle damped trend onto unobserved legs.
export function realTimes(trip, dayStart, update) {
  let delay = update?.delay ?? 0, last = -Infinity;
  let prevObsDelay = null, prevObsPlan = null, trendRate = 0;
  return trip.stops.map((s, i) => {
    const u = update?.stops.find(x => (x.seq != null ? x.seq === s.seq : x.stop === s.id));
    const planArr = dayStart + s.arr, planDep = dayStart + s.dep, before = trip.stops[i - 1];
    const hasExplicitArr = !!(u?.arrTime || u?.arrDelay != null || (u?.depTime && s.arr === s.dep));
    if (u?.arrTime) delay = u.arrTime - planArr; else if (u?.arrDelay != null) delay = u.arrDelay;
    else if (u?.depTime && s.arr === s.dep) delay = u.depTime - planDep;
    else if (update && !u?.arrSeen && before && trendRate !== 0) {
      const leg = Math.max(0, s.arr - before.dep);
      delay += Math.max(-120, Math.min(120, Math.round(trendRate * leg * 0.35)));
      trendRate *= 0.5; // damp across subsequent unobserved legs
    }
    let arr = planArr + delay;
    if (update && !u?.arrSeen && before) arr = Math.max(arr, last + .8 * (s.arr - before.dep));
    arr = Math.max(arr, last);
    if (u?.depTime) delay = u.depTime - planDep; else if (u?.depDelay != null) delay = u.depDelay;
    let dep = planDep + delay;
    if (update && !u?.depSeen && i < trip.stops.length - 1) dep = Math.max(dep, planDep);
    // Now and then an "observed" departure is many minutes before the arrival: a mistake at the source.
    if (dep < arr) dep = Math.max(arr, Math.min(planDep, arr + s.dep - s.arr));
    if (u?.arrSeen || u?.depSeen) {
      const obsDelay = u?.depSeen ? dep - planDep : arr - planArr;
      const obsPlan = u?.depSeen ? planDep : planArr;
      if (prevObsDelay != null && obsPlan > prevObsPlan + 120) {
        trendRate = Math.max(-0.15, Math.min(0.25, (obsDelay - prevObsDelay) / (obsPlan - prevObsPlan)));
      }
      prevObsDelay = obsDelay; prevObsPlan = obsPlan;
    } else if (hasExplicitArr) {
      trendRate = 0;
    }
    last = dep; delay = dep - planDep;
    return { arr, dep, delay: i === trip.stops.length - 1 ? arr - planArr : delay, planned: planDep, platform: u?.platform, skipped: u?.skipped };
  });
}
// A GPS anchor may already be moving. Ramp up only on departure, and
// reserve a braking interval at the next stop. Integrate a trapezoid.
export function motionFraction(f,span,distance,departing) {
  if (f<=0 || f>=1 || !(span>0) || !(distance>0)) return Math.max(0,Math.min(1,f));
  const cruise=distance/span;
  const start=departing ? Math.min(.45,cruise/1.1/span) : 0;
  const end=Math.min(.45,cruise/1.3/span);
  const area=1-(start+end)/2;
  if (f<start) return f*f/(2*start*area);
  if (f>1-end) return 1-(1-f)**2/(2*end*area);
  return (f-start/2)/area;
}

// Where a bus should be now: from its last GPS point, on to the stops ahead at the times the operator predicts,
// or dead-reckoned along its street shape when live observed speed is available.
export function predictDetail(path, from, at, stops, now, opts = {}) {
  const age = Math.max(0, now - at);
  let d = from, t = at;
  for (const s of stops || []) {
    const arr = s.arr ?? s.time, dep = s.dep ?? arr;
    if (!arr) continue;
    if (arr<=at) {
      // An arrival can precede a GPS fix taken during the dwell. Only
      // respect that departure time when the anchor really is at the stop.
      if (opts.motion && t===at && dep>at && Array.isArray(s.at)) {
        const anchor=pointAt(path,from);
        if (dist([anchor.lon,anchor.lat],s.at)<=30) {
          if (dep>=now) return {d:from,spread:Math.round(30+age*.4+(opts.spreadAdd||0)),method:'predicted'};
          t=dep;
        }
      }
      continue;
    }
    const r = project(path, s.at, d);
    if (r.off > 80) continue;
    const dt = arr - t, dd = r.at - d;
    if (dt < 0 || dd < 0 || dd > 35*dt || dep<arr) continue; // over 125 km/h: not a believable prediction
    if (arr >= now) {
      const span = arr - t, f = span > 0 ? (now - t) / span : 1;
      const ef = opts.motion ? motionFraction(f,span,dd,t>at) : ease(f, span, 10);
      const prof = opts.profile ? opts.profile(d, r.at) : null;
      const pos = prof ? prof.atTimeFrac(ef,opts.motion ? span : undefined) : d + dd * ef;
      const vPred = span > 0 ? dd / span : 0;
      const vDiff = opts.speed > 0 && vPred > 0 ? Math.abs(vPred - opts.speed) : 0;
      const spread = Math.round(35 + age * 0.55 + Math.min(180, vDiff * age * 0.12) + (opts.spreadAdd || 0));
      // Sparse calls on express routes can be many kilometres apart.
      // Bound each side of the interpolated leg by the same feasibility
      // check as the input times, including a long estimated signal wait.
      if (dd>=2000) {
        const low=Math.max(d,r.at-35*(arr-now)), high=Math.min(r.at,d+35*(now-t));
        return {d:Math.min(high,Math.max(low,pos)),spread,method:'predicted',longLeg:true};
      }
      return { d: pos, spread, method: 'predicted' };
    }
    if (dep >= now) return { d: r.at, spread: Math.round(30 + age * 0.4 + (opts.spreadAdd || 0)), method: 'predicted' };
    d = r.at; t = dep;
  }
  if (t > at) return { d, spread: Math.round(45 + age * 0.65 + (opts.spreadAdd || 0)), method: 'predicted' }; // past the last prediction: wait there
  if (opts.speed > 0 && age > 0 && path.cum.length > 1) {
    const tau = opts.tau ?? 180, maxExtra = opts.maxExtraM ?? 1200;
    const extra = Math.min(path.cum.at(-1) - from, maxExtra, opts.speed * tau * (1 - Math.exp(-age / tau)));
    if (extra > 2) return { d: from + extra, spread: Math.round(55 + age * 1.05 + (opts.spreadAdd || 0)), method: opts.speedSource || 'kinematic' };
  }
  return null;
}
export function predict(path, from, at, stops, now, opts) {
  return predictDetail(path, from, at, stops, now, opts)?.d ?? null;
}
// Share of the way covered after share `f` of the time: `ramp` s to speed up, `ramp` s to brake, steady in between.
export function ease(f, span, ramp = 15) {
  const r = Math.min(.5, ramp / Math.max(span, 1)), v = 1 / (1 - r);
  return f < r ? v * f * f / (2 * r) : f > 1 - r ? 1 - v * (1 - f) ** 2 / (2 * r) : v * (f - r / 2);
}
export function locate(trip, times, now, opts = {}) {
  if (now < times[0].arr - 60 || now > times.at(-1).dep + 60) return null;
  const ramp = opts.ramp ?? 15, synthDwell = opts.dwell ?? 0;
  let i = 0;
  while (i < times.length - 1 && now > times[i + 1].arr) i++;
  let d = trip.stops[i].at, next = i;
  if (i < times.length - 1 && now > times[i].dep) {
    const rawSpan = times[i + 1].arr - times[i].dep;
    const dwell = i > 0 && times[i].dep === times[i].arr && rawSpan > synthDwell * 3 ? synthDwell : 0;
    const moveStart = times[i].dep + dwell, span = times[i + 1].arr - moveStart;
    if (now > moveStart) {
      const f = span > 0 ? Math.min(1, (now - moveStart) / span) : 1;
      d += (trip.stops[i + 1].at - d) * ease(f, span, ramp);
    }
    next = i + 1;
  }
  return { ...pointAt(trip.path, d), d, next, delay: times[next].delay };
}
// Inverse of locate: given a distance `d` along a trip's path, return the scheduled/live timestamp there.
export function timeAtDistance(trip, times, d) {
  const s = trip.stops;
  if (!s.length || d < s[0].at - 100 || d > s.at(-1).at + 100) return null;
  if (d <= s[0].at) return times[0].dep;
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i].at, b = s[i + 1].at;
    if (d <= b || i === s.length - 2) {
      const f = b > a ? Math.max(0, Math.min(1, (d - a) / (b - a))) : 0;
      return times[i].dep + (times[i + 1].arr - times[i].dep) * f;
    }
  }
  return times.at(-1).arr;
}

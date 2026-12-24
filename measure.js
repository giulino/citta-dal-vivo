// How close are the estimates to the truth?
//   node measure.js record 60     saves every new version of the live feeds for 60 minutes, in data/recording
//   node measure.js score         replays them and writes accuracy.json, which the app shows to riders
// Buses: predict from one GPS fix, using only what was public before the next one, and compare with that next real fix.
// Trains: compare what the map showed with where the station times observed later say the train was.
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { config as live } from './config.js';
import { Feeds, parsePositions, parseUpdates } from './feeds.js';
import { dist, loadSchedule, locate, pointAt, predictDetail, project, realTimes, serviceDay } from './gtfs.js';

// Replayed recordings must never replace the speeds the running server has learned.
const config = { ...live, learn: false };
const dir = process.env.RECORDING || './data/recording', feeds = new Feeds(config, () => {});
const trains = config.scheduled.filter(s => s.updates);
const list = async n => (await readdir(dir)).filter(f => f.startsWith(n + '-') && f.endsWith('.pb')).map(f => { const [seen, made] = f.slice(n.length + 1, -3).split('-').map(Number); return { file: `${dir}/${f}`, seen, made }; }).sort((a, b) => a.seen - b.seen);
const stats = e => { e.sort((a, b) => a - b); const q = p => Math.round(e[Math.min(e.length - 1, Math.floor(e.length * p))]); return e.length ? { n: e.length, half: q(.5), most: q(.8), p90: q(.9) } : { n: 0 }; };

async function record(minutes) {
  await mkdir(dir, { recursive: true });
  const end = Date.now() + minutes * 6e4, jobs = [['vp', config.bus.positions, 15], ['tu', config.bus.updates, 15], ...trains.map(s => [s.id, s.updates, 60])];
  await Promise.all(jobs.map(async ([name, url, sec]) => {
    for (let last = 0; Date.now() < end; await new Promise(r => setTimeout(r, sec * 1000))) try {
      const b = await feeds.get(url), made = name === 'vp' ? Math.max(...parsePositions(b).map(v => v.at)) : parseUpdates(b).at;
      if (made !== last) { last = made; await writeFile(`${dir}/${name}-${Math.floor(Date.now() / 1000)}-${made}.pb`, b); }
    } catch (e) { await appendFile(`${dir}/errors.txt`, `${new Date().toISOString()} ${name} ${e.message}\n`); }
  }));
}
async function scoreBuses() {
  await feeds.loadBusNames();
  await feeds.city.loadSignals().catch(() => {});
  const data = feeds.bus.data, V = await list('vp'), T = await list('tu'), found = [], left = { newTrip: 0, offRoute: 0, noPrediction: 0 };
  const load = async f => new Map(parsePositions(await readFile(f.file)).filter(v => data.trips.has(v.trip)).map(v => [v.id, v])), all = [];
  for (const f of V) all.push(await load(f));
  for (let i = 1; i < V.length; i++) {
    const tu = T.filter(t => t.seen < V[i].seen - 1).at(-1); if (!tu) continue;
    const u = parseUpdates(await readFile(tu.file));
    for (const back of [1, 2]) { // two steps back shows what happens when an update is missed
      if (!all[i - back]) continue;
      for (const [id, n] of all[i]) {
        const a = all[i - back].get(id); if (!a || n.at <= a.at) { left.newTrip++; continue; }
        const trip = data.trips.get(n.trip), path = data.paths.get(trip.shape); if (!path) continue;
        const from = project(path, [a.lon, a.lat], 0, Infinity), to = project(path, [n.lon, n.lat], Math.max(0, from.at - 80), Infinity);
        if (from.off > config.bus.offRouteM || to.off > config.bus.offRouteM) { left.offRoute++; continue; }
        const x = u.map.get(id);
        const stops = x ? x.stops.map(s => ({ arr: s.arrTime ?? s.depTime, dep: s.depTime ?? s.arrTime, at: data.stops.get(s.stop)?.at })).filter(s => s.at) : null;
        const pred = predictDetail(path, from.at, a.at, stops, n.at, {
          speed: feeds.city.localTraffic(trip.route, a.lat, a.lon, a.bearing, a.at).speed || 0,
          profile: (d0, d1) => feeds.city.segmentProfile(trip.shape, path, d0, d1, trip.route, a.at)
        });
        // Feed observed speed from (a -> n) into the city probe grid for subsequent snapshots (strictly causal!)
        if (back === 1 && to.at > from.at && n.at > a.at + 10) {
          const pA = pointAt(path, from.at);
          feeds.city.recordProbe(trip.route, pA.lat, pA.lon, pA.bearing, (to.at - from.at) / (n.at - a.at), n.at);
        }
        if (!pred) { left.noPrediction++; continue; }
        found.push({ age: n.at - a.at, error: Math.abs(pred.d - to.at), still: Math.abs(from.at - to.at), signed: pred.d - to.at });
      }
    }
  }
  const ages = [180, 240, 360, 480, 720].map((max, i, all) => ({ maxAgeSec: max, ...stats(found.filter(f => f.age <= max && f.age > (all[i - 1] || 0)).map(f => f.error)) })).filter(b => b.n >= 50);
  const bias = found.map(f => f.signed).sort((a, b) => a - b)[found.length >> 1];
  return { updates: V.length, ...stats(found.map(f => f.error)), bias: bias == null ? null : Math.round(bias), withoutEstimate: stats(found.map(f => f.still)), byAge: ages, notScored: left };
}
async function scoreTrains() {
  const errors = [], shown = new Set();
  for (const def of trains) {
    const F = await list(def.id); if (F.length < 3) continue;
    const s = feeds.sched.get(def.id); await feeds.loadScheduled(s);
    const known = parseUpdates(await readFile(F.at(-1).file)).map;
    for (const f of F.slice(0, -1)) {
      const now = f.seen, day = serviceDay(now * 1000), u = parseUpdates(await readFile(f.file)).map;
      for (const [key, x] of u) {
        const [id, date] = key.split('|'), t = s.data.trips.get(id), y = known.get(key);
        if (!t || !y || x.cancelled || date !== day.date) continue;
        const stop = i => y.stops.find(z => z.seq === t.stops[i].seq);
        for (let i = 0; i < t.stops.length - 1; i++) {
          const a = stop(i), b = stop(i + 1); if (!a?.depSeen || !b?.arrSeen || a.depTime > now || b.arrTime < now || b.arrTime <= a.depTime) continue;
          const p = locate(t, realTimes(t, day.start, x), now); if (!p) break;
          const q = pointAt(t.path, t.stops[i].at + (t.stops[i + 1].at - t.stops[i].at) * (now - a.depTime) / (b.arrTime - a.depTime));
          const [w, so, e, n] = config.bbox; if (q.lon < w || q.lon > e || q.lat < so || q.lat > n) break; // only what riders see
          errors.push(dist([p.lon, p.lat], [q.lon, q.lat])); shown.add(id); break;
        }
      }
    }
  }
  return { trains: shown.size, ...stats(errors) };
}
if (process.argv[2] === 'record') await record(Number(process.argv[3]) || 60);
else if (process.argv[2] === 'score') {
  const V = await list('vp'), out = { measured: new Date(V[0].seen * 1000).toISOString(), minutes: Math.round((V.at(-1).seen - V[0].seen) / 60), bus: await scoreBuses(), train: await scoreTrains() };
  console.log(JSON.stringify(out, null, 1));
  if (process.argv[3] === '--save') { await writeFile(new URL('./accuracy.json', import.meta.url), JSON.stringify(out, null, 1) + '\n'); console.log('saved accuracy.json'); }
} else console.log('Use: node measure.js record <minutes>   or   node measure.js score --save');

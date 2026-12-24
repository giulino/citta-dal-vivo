// Run this first:  npm run check
// It tests every feed once, all at the same time, and says how fresh and complete each one is.
// The first run downloads the bus timetable, which takes a few minutes: the regional server is slow.
import { config } from './config.js';
import { Feeds } from './feeds.js';
const f = new Feeds(config, () => {});
const now = () => Date.now() / 1000;
let failed = 0;
async function check(name, fn) {
  await f.run(name, fn); const s = f.status[name]; if (!s.ok) failed++;
  console.log(s.ok ? 'OK  ' : 'FAIL', name.padEnd(22), s.ok ? s.note : s.error);
}
const jobs = [check('bus notices', () => f.loadAlerts()), check('bus timetable', () => f.loadBusNames()), check('bus positions', () => f.loadBuses()), check('bus delays', async () => `${await f.loadBusDelays()}, ${Math.round(now() - f.bus.delays.at)} s old`)];
for (const s of f.sched.values()) {
  jobs.push(check(s.def.id + ' timetable', () => f.loadScheduled(s)));
  if (s.def.updates) jobs.push(check(s.def.id + ' delays', async () => `${await f.loadUpdates(s)}, ${Math.round(now() - s.updates.at)} s old`));
}
await Promise.all(jobs);
await check('bus positions again', () => f.loadBuses()); // now with routes, so they can be put on the street
const v = f.vehicles(), c = {};
for (const x of v) { const k = `${x.operator} (${{ gps: 'GPS', predicted: 'estimated from last GPS', delay: 'estimated, live delay', timetable: 'estimated, timetable only' }[x.source]})`; c[k] = (c[k] || 0) + 1; }
const buses = v.filter(x => x.id.startsWith('bus:')), ages = buses.map(x => now() - x.at).sort((a, b) => a - b), share = n => `${n} of ${buses.length}`;
console.log('\nOn the map right now:', c);
if (buses.length) {
  console.log('Age of bus positions: typical', Math.round(ages[ages.length >> 1]), 's, oldest', Math.round(ages.at(-1)), 's');
  console.log('Buses with a known line:', share(buses.filter(x => x.line).length), '| on their route:', share(buses.filter(x => x.path).length));
}
console.log('Problems shown to riders:', f.problems().length ? f.problems() : 'none');
process.exit(failed ? 1 : 0);

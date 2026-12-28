// Each test here failed before its fix (24 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AdmZip from 'adm-zip';
import { config } from '../fixture-config.js';
import { Feeds } from '../feeds.js';
import { CityContext, classifyAlert } from '../city.js';
import { Reports } from '../reports.js';
import { createApp } from '../server.js';
import { loadSchedule } from '../gtfs.js';
import * as planner from '../public/planner.js';

const zip = files => { const z = new AdmZip(); for (const [k, v] of Object.entries(files)) z.addFile(k, Buffer.from(v)); return z.toBuffer(); };
const at = s => Date.parse(s) / 1000; // Rome is UTC+1 in December
const cache = () => mkdtemp(join(tmpdir(), 'firenze-regression-'));
// EARLY leaves shortly after midnight; LATE starts before midnight and ends after it.
const service = (from, to) => loadSchedule(zip({
  'routes.txt': 'route_id,route_short_name\nR1,T1\n',
  'trips.txt': 'route_id,service_id,trip_id,trip_headsign,trip_short_name,shape_id\nR1,S,EARLY,Roma,1,\nR1,S,LATE,Roma,2,\n',
  'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nFI,Firenze SMN,43.7765,11.2480\nRM,Roma,41.9,12.5\n',
  'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nEARLY,00:25:00,00:25:00,FI,1\nEARLY,02:00:00,02:00:00,RM,2\nLATE,23:50:00,23:50:00,FI,1\nLATE,24:40:00,24:40:00,RM,2\n',
  'calendar.txt': `service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nS,1,1,1,1,1,1,1,${from},${to}\n`
}), [10, 41, 13, 45]);
const wide = () => new Feeds({ ...config, bbox: [10, 41, 13, 45] }, () => {});

test('boards late in the evening include departures after midnight, once each', () => {
  const f = wide(), now = at('2026-12-28T23:30:00+01:00');
  f.sched.get('trenitalia').data = service('20261201', '20261231');
  f.sched.get('tram').data = service('20261201', '20261231');
  assert.deepEqual(f.board(config.stations[0], now).map(x => [x.number, x.expected]),
    [['2', at('2026-12-28T23:50:00+01:00')], ['1', at('2026-12-29T00:25:00+01:00')]]);
  assert.deepEqual(f.stopBoard('FI', now).arrivals.map(x => x.expected),
    [at('2026-12-28T23:50:00+01:00'), at('2026-12-29T00:25:00+01:00')]);
  // Tomorrow's trips are not on the map yet, and nothing appears after the calendar ends.
  assert.equal(f.vehicles(now).length, 0);
  assert.deepEqual(f.board(config.stations[0], at('2026-12-31T23:30:00+01:00')).map(x => x.number), ['2']);
});

test('the last service day is not called expired while its night trips still run', () => {
  const f = wide(), problem = iso => f.problems(at(iso)).find(p => p.feed === 'tram')?.problem;
  f.sched.get('tram').data = service('20261201', '20261230');
  assert.equal(problem('2026-12-31T00:20:00+01:00'), 'expiring');
  assert.equal(problem('2026-12-31T00:50:00+01:00'), 'expired');
  assert.equal(problem('2026-12-31T10:00:00+01:00'), 'expired');
});

test('a notice is classified by its most serious effect, not by its first word', () => {
  const kind = it => classifyAlert({ title: { it } })?.kind;
  assert.equal(kind('Lavori stradali in via Roma: deviazione linea 14'), 'diversion');
  assert.equal(kind('Deviazione linea 14 per lavori stradali'), 'diversion');
  assert.equal(kind('Interruzione stradale a Vernio, deviazione linea 14'), 'diversion');
  assert.equal(kind('Corteo e sciopero generale'), 'strike');
  assert.equal(kind('Interruzione del servizio'), 'strike');
  assert.equal(kind('Lavori stradali in via Roma'), 'congestion');
  assert.equal(kind('Nuovo orario invernale'), undefined);
});

test('after a restart saved construction areas are used while the city feed is down, up to a day', async () => {
  const cacheDir = await cache(), file = join(cacheDir, 'tram-321-works.json');
  await writeFile(file, JSON.stringify([{ lon: 11.255, lat: 43.772, title: 'Viale' }]));
  const load = async hours => {
    const old = Date.now() / 1000 - hours * 3600; await utimes(file, old, old);
    const c = new CityContext({ ...config, cacheDir });
    await assert.rejects(c.loadRoadworks(async () => { throw new Error('offline'); }), /offline/);
    return c.roadworks.length;
  };
  assert.equal(await load(5), 1);
  assert.equal(await load(30), 0);
});

test('replaying recordings never writes the learned speeds of the running server', async () => {
  const cacheDir = await cache(), file = join(cacheDir, 'speed-memory.json');
  const probe = async extra => { const c = new CityContext({ ...config, cacheDir, ...extra }); c.recordProbe('14', 43.772, 11.255, 90, 5, 1798000000); await c.saveSpeedMemory(true); };
  await probe({ learn: false });
  await assert.rejects(stat(file), { code: 'ENOENT' });
  await probe({});
  assert.equal(Object.keys(JSON.parse(await readFile(file, 'utf8'))).length, 1);
  assert.match(await readFile(new URL('../measure.js', import.meta.url), 'utf8'), /learn: false/);
});

test('a malformed address is refused as a bad request', async () => {
  const f = new Feeds({ ...config, cacheDir: await cache() }, () => {}), app = createApp(f, { current: () => [] });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  const { request } = await import('node:http');
  const status = path => new Promise((ok, no) => request({ port: app.address().port, host: '127.0.0.1', path }, r => { r.resume(); ok(r.statusCode); }).on('error', no).end());
  const log = console.error; console.error = () => {};
  try {
    assert.equal(await status('/api/path/%zz'), 400);
    assert.equal(await status('/api/stop/%zz'), 400);
    assert.equal(await status('//'), 400);
    assert.equal(await status('/api/path/bus%3Anothing'), 404);
  } finally { console.error = log; app.close(); }
});

test('a damaged reports file starts an empty list', async () => {
  const file = join(await cache(), 'reports.json'); await writeFile(file, '{}');
  assert.deepEqual(new Reports({ ...config.reports, file }, config.bbox).current(), []);
});

test('a moved reminder fires at once when less than five minutes are left', () => {
  const now = 10000, early = { expected: now + 1200, due: now + 900 }, late = { expected: now + 200, due: now + 200 };
  assert.equal(planner.movedDue(early, now + 900, now), now + 600);
  assert.equal(planner.movedDue(early, now + 180, now), now);
  assert.equal(planner.movedDue(late, now + 60, now), now + 60);
  assert.equal(planner.movedDue(late, now + 900, now), now + 600);
});

test('health, privacy page and persisted community secret work without a hardcoded default', async () => {
  const dir = await cache();
  const prev = process.env.COMMUNITY_SECRET;
  delete process.env.COMMUNITY_SECRET;
  const f = new Feeds({ ...config, cacheDir: dir }, () => {}), app = createApp(f, { current: () => [] });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${app.address().port}`;
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    const privacy = await fetch(`${base}/privacy`);
    assert.equal(privacy.status, 200);
    assert.match(await privacy.text(), /Privacy e fonti dati/);

    const missing = await fetch(`${base}/../package.json`);
    assert.equal(missing.status, 404);

    const secret = (await readFile(join(dir, '.community-secret'), 'utf8')).trim();
    assert.match(secret, /^[0-9a-f]{64}$/);
    assert.notEqual(secret, 'florence-local-dev');
  } finally {
    app.close();
    if (prev !== undefined) process.env.COMMUNITY_SECRET = prev;
  }
});

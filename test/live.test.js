import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import AdmZip from 'adm-zip';
import rt from 'gtfs-realtime-bindings';
import { config } from '../fixture-config.js';
import { Feeds, howClose, parseAlerts, parseUpdates } from '../feeds.js';
import { CityContext, classifyAlert } from '../city.js';
import { Reports } from '../reports.js';
import { createApp } from '../server.js';
import { loadSchedule, loadBusTimetable, openBusTimetable, thin, realTimes, ease, serviceDay, csv } from '../gtfs.js';
const { FeedMessage } = rt.transit_realtime;

const zip = (files, dir = '') => { const z = new AdmZip(); for (const [k, v] of Object.entries(files)) z.addFile(dir + k, Buffer.from(v)); return z.toBuffer(); };
const train = { 'routes.txt': 'route_id,route_short_name\nR1,FR\n', 'trips.txt': 'route_id,service_id,trip_id,trip_headsign,trip_short_name,shape_id\nR1,S,T1,"Roma, Termini",9520,\n',
  'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nBO,Bologna,44.506,11.343\nFI,Firenze SMN,43.7765,11.2480\nRM,Roma,41.9,12.5\n',
  'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,10:00:00,10:00:00,BO,1\nT1,10:40:00,10:48:00,FI,2\nT1,12:20:00,12:20:00,RM,3\n',
  'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nS,1,1,1,1,1,1,1,20260101,20271231\n' };
const at = s => Date.parse(s) / 1000; // Rome is UTC+1 in December
const fakes = () => { const f = new Feeds({ ...config, bbox: [10, 43, 12, 45] }, () => {}); const s = f.sched.get('trenitalia'); s.data = loadSchedule(zip(train), f.c.bbox); return { f, s }; };
const update = (delay, t) => FeedMessage.encode(FeedMessage.create({ header: { gtfsRealtimeVersion: '2.0', timestamp: t }, entity: [{ id: '1', tripUpdate: { trip: { tripId: 'T1', startDate: '20261223' }, stopTimeUpdate: [{ stopSequence: 1, departure: { delay } }] } }] })).finish();

test('csv handles quotes, commas and Windows line ends', () => {
  assert.deepEqual([...csv(Buffer.from('\uFEFFa,b\r\n"x, ""y""",2\r\n,3\r\n'))], [{ a: 'x, "y"', b: '2' }, { a: '', b: '3' }]);
});
test('train is halfway at half time, and 10 minutes behind when 10 minutes late', () => {
  const { f, s } = fakes(), now = at('2026-12-23T10:20:00+01:00');
  const v = f.vehicles(now)[0];
  assert.ok(Math.abs(v.lat - (44.506 + 43.7765) / 2) < 0.002); assert.equal(v.source, 'timetable'); assert.equal(v.dest, 'Roma, Termini'); assert.equal(v.delay, null);
  s.updates = parseUpdates(update(600, now - 20));
  const w = f.vehicles(now)[0];
  assert.ok(Math.abs(w.lat - (44.506 + (43.7765 - 44.506) / 4)) < 0.002); assert.equal(w.delay, 600); assert.equal(w.source, 'delay');
});
test('old live data is ignored', () => { const { f, s } = fakes(), now = at('2026-12-23T10:20:00+01:00'); s.updates = parseUpdates(update(600, now - 900)); assert.equal(f.vehicles(now)[0].source, 'timetable'); });
test('station board shows the delayed time', () => {
  const { f, s } = fakes(), now = at('2026-12-23T10:20:00+01:00'); s.updates = parseUpdates(update(600, now));
  const b = f.board(config.stations[0], now); assert.equal(b.length, 1); assert.equal(b[0].expected, at('2026-12-23T10:58:00+01:00')); assert.equal(b[0].planned, at('2026-12-23T10:48:00+01:00'));
});
test('service day is right across the clock change', () => {
  assert.equal(serviceDay(Date.parse('2026-12-23T00:30:00+01:00')).date, '20261223');
  assert.equal(serviceDay(Date.parse('2026-10-25T12:00:00+01:00')).start, Date.parse('2026-10-25T00:00:00+01:00') / 1000);
});
test('downloads, bus names and web API work end to end', async () => {
  const now = Math.floor(Date.now() / 1000);
  const pos = FeedMessage.encode(FeedMessage.create({ header: { gtfsRealtimeVersion: '2.0', timestamp: now }, entity: [
    { id: 'a', vehicle: { vehicle: { id: '101' }, trip: { tripId: 'B1' }, timestamp: now, position: { latitude: 43.77, longitude: 11.25, bearing: 90 } } },
    { id: 'b', vehicle: { vehicle: { id: '102' }, timestamp: now, position: { latitude: 43.72, longitude: 10.4 } } },
    { id: 'c', vehicle: { vehicle: { id: '103' }, timestamp: now - 999, position: { latitude: 43.77, longitude: 11.25 } } }] })).finish();
  const names = zip({ 'routes.txt': 'route_id,route_short_name\n77,14\n', 'trips.txt': 'route_id,service_id,trip_id,trip_headsign\n77,S,B1,Careggi\n' }, 'firenze/');
  const src = http.createServer((q, r) => r.end(q.url === '/pos' ? pos : names)); await new Promise(r => src.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + src.address().port;
  const f = new Feeds({ ...config, cacheDir: '/tmp/firenze-test-' + process.pid + '/cache', bus: { ...config.bus, static: base + '/zip', positions: base + '/pos' } }, () => {});
  await f.run('n', () => f.loadBusNames()); await f.run('p', () => f.loadBuses());
  const app = createApp(f, new Reports({ ...config.reports, file: '/tmp/firenze-test-' + process.pid + '/r.json' }, config.bbox)); await new Promise(r => app.listen(0, '127.0.0.1', r));
  const u = 'http://127.0.0.1:' + app.address().port, post = (p, b) => fetch(u + p, { method: 'POST', body: JSON.stringify(b) });
  try {
    const s = await (await fetch(u + '/api/state')).json();
    assert.equal(s.vehicles.length, 1); assert.equal(s.vehicles[0].line, '14'); assert.equal(s.vehicles[0].dest, 'Careggi');
    const times = await (await fetch(u + '/api/history')).json();
    assert.equal(times.length, 1);
    const frame = await (await fetch(u + '/api/history/' + times[0])).json();
    assert.equal(frame.length, 1);
    assert.deepEqual(frame[0].slice(0,2), ['bus','14']);
    assert.equal((await fetch(u + '/api/history/0')).status, 404);
    assert.equal((await fetch(u + '/api/stop/%ZZ')).status, 400);
    assert.equal((await fetch(u + '/api/stops')).status, 200);
    assert.equal((await post('/api/reports', { type: 'hack', lat: 43.77, lon: 11.25 })).status, 400);
    assert.equal((await post('/api/reports', null)).status, 400);
    const codes = []; for (let i = 0; i < 4; i++) codes.push((await post('/api/reports', { type: 'unsafe', lat: 43.77, lon: 11.25 })).status);
    assert.deepEqual(codes, [201, 409, 409, 429]);
    assert.equal((await fetch(u + '/')).status, 200); assert.equal((await fetch(u + '/..%2fserver.js')).status, 404);
    assert.equal((await fetch(u + '/api/stations/smn')).status, 200);
  } finally { src.closeAllConnections(); src.close(); app.closeAllConnections(); app.close(); }
});

// --- Bugs found on the real feeds, 23 December 2026 ---
test('csv gives the same rows when read in small pieces, also with line breaks inside quotes', () => {
  const b = Buffer.from('\uFEFFa,b\n' + Array.from({ length: 200 }, (_, i) => i % 7 ? `${i},Città ${i}` : `${i},"due\nrighe, ""${i}"""`).join('\n') + '\n');
  const all = [...csv(b)]; assert.equal(all.length, 200); assert.equal(all[7].b, 'due\nrighe, "7"');
  for (const n of [16, 37, 100]) assert.deepEqual([...csv(b, n)], all);
});
test("BusOne's provisional dates do not add ghost trains", () => {
  const cal = "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nS,1,1,1,1,1,1,1,20260101,20261231\nJ,1,1,1,1,1,1,1,20270118,20270131\n";
  const files = { ...train, 'calendar.txt': cal, 'calendar_dates.txt': 'service_id,date,exception_type\nJ,20261223,1\n',
    'trips.txt': train['trips.txt'] + 'R1,J,T1-january,"Roma, Termini",9520,\n', 'stop_times.txt': train['stop_times.txt'] + train['stop_times.txt'].split('\n').slice(1).join('\n').replaceAll('T1,', 'T1-january,') };
  const count = z => { const f = new Feeds({ ...config, bbox: [10, 43, 12, 45] }, () => {}); f.sched.get('trenitalia').data = loadSchedule(z, f.c.bbox); return [...f.active(f.sched.get('trenitalia'), at('2026-12-23T10:20:00+01:00'))].length; };
  assert.equal(count(zip(files)), 2); // the feed as published really does contain both
  assert.equal(count(zip({ ...files, 'busone_calendar.json': JSON.stringify({ original_calendars: { 'calendar.txt': cal, 'calendar_dates.txt': '' } }) })), 1);
  assert.throws(() => count(zip({ ...files, 'busone_calendar.json': '{"version":2}' })), /original/);
});
test('a train listed twice is drawn once, and the copy with live data wins', () => {
  const { f, s } = fakes(), now = at('2026-12-23T10:20:00+01:00'), t = s.data.trips.get('T1');
  s.data.trips = new Map([['T0', { ...t, id: 'T0' }], ['T1', t], ['T2', { ...t, id: 'T2' }]]); s.updates = parseUpdates(update(600, now));
  const v = f.vehicles(now); assert.equal(v.length, 1); assert.equal(v[0].source, 'delay');
});
const busFeed = (list, t) => FeedMessage.encode(FeedMessage.create({ header: { gtfsRealtimeVersion: '2.0', timestamp: t }, entity: list.map(([trip, lat, lon], i) => ({ id: String(i + 1), vehicle: { trip: { tripId: trip, startDate: '20261223', routeId: '77' }, timestamp: t, position: { latitude: lat, longitude: lon } } })) })).finish();
const buses = async files => openBusTimetable(await loadBusTimetable(zip(files), config.bbox));
const street = { 'routes.txt': 'route_id,route_short_name\n77,14\n', 'trips.txt': 'route_id,service_id,trip_id,trip_headsign,shape_id\n77,S,B1,Careggi,L\n77,S,B2,Ripa,L\n', 'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\n1,Duomo,43.77,11.25\n',
  'shapes.txt': 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nL,43.770,11.250,1\nL,43.770,11.260,2\nL,43.780,11.260,3\n' };
test('buses keep their identity when the feed changes its order', async () => {
  const f = new Feeds(config, () => {}), now = Date.now() / 1000; let buf = busFeed([['B1', 43.77, 11.25], ['B2', 43.78, 11.26]], now); f.get = async () => buf;
  await f.loadBuses(); const a = new Map(f.vehicles(now).map(v => [v.id, v.lat]));
  buf = busFeed([['B2', 43.78, 11.26], ['B1', 43.77, 11.25]], now); await f.loadBuses();
  assert.equal(a.size, 2); for (const v of f.vehicles(now)) assert.equal(v.lat, a.get(v.id));
});
test('a bus is put on its street, but a bus far from its route stays where its GPS says', async () => {
  const f = new Feeds(config, () => {}), now = Date.now() / 1000; f.bus.data = await buses(street);
  f.get = async () => busFeed([['B1', 43.7701, 11.255], ['B2', 43.775, 11.255]], now); await f.loadBuses();
  const [a, b] = f.vehicles(now);
  assert.ok(Math.abs(a.lat - 43.77) < 1e-6); assert.ok(Math.abs(a.bearing - 90) < 1); assert.equal(a.line, '14');
  assert.ok(Math.abs(b.lat - 43.775) < 1e-5); assert.equal(b.path, undefined);
  assert.equal(f.path(a.path).points.length, 3); assert.equal(f.path('bus:nothing'), null); assert.equal(f.path('trenitalia:9-9'), null);
});
test('without the timetable a bus has no line name, not a wrong one', async () => { const f = new Feeds(config, () => {}), now = Date.now() / 1000; f.get = async () => busFeed([['B1', 43.77, 11.25]], now); await f.loadBuses(); assert.equal(f.vehicles(now)[0].line, ''); });
test('riders are told when a feed is down, out of date or not live', async () => {
  const { f, s } = fakes(), find = (id, now) => f.problems(now).find(p => p.feed === id)?.problem;
  let now = at('2026-12-23T10:20:00+01:00'); assert.equal(find('bus', now), 'down'); assert.equal(find('tram', now), 'down'); assert.equal(find('trenitalia', now), 'no-live');
  s.updates = parseUpdates(update(0, now)); assert.equal(find('trenitalia', now), undefined);
  assert.equal(find('trenitalia', at('2028-01-02T10:00:00+01:00')), 'expired');
  now = Date.now() / 1000; f.get = async () => busFeed([['B1', 43.77, 11.25]], now); await f.loadBuses(); assert.equal(find('bus', now), undefined);
});
test('replacement coaches in the train timetable are not drawn as trains', () => { const { f, s } = fakes(); s.data.trips.get('T1').line = 'BUS'; assert.equal(f.vehicles(at('2026-12-23T10:20:00+01:00'))[0].mode, 'bus'); });
test('between GPS fixes a bus is moved on by predicted stop times, and is labelled as estimated', async () => {
  const f = new Feeds(config, () => {}), now = Date.now() / 1000, fix = now - 200;
  f.bus.data = await buses({ ...street, 'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nA,Start,43.770,11.250\nB,Corner,43.770,11.260\nC,End,43.780,11.260\n' });
  f.get = async () => busFeed([['B1', 43.77, 11.25]], Math.floor(fix)); await f.loadBuses();
  assert.equal(f.vehicles(now)[0].source, 'gps'); // no prediction: the real GPS point, called GPS
  const stops = [['B', fix + 100], ['C', fix + 300]].map(([stop, t]) => ({ stop, arrTime: t, arrDelay: 0 }));
  f.bus.delays = { at: now, map: new Map([['B1|20261223', { delay: 0, stops }]]) };
  const v = f.vehicles(now)[0]; assert.equal(v.source, 'predicted'); assert.equal(v.next, 'End'); assert.ok(Math.abs(v.at - fix) < 1.5);
  assert.ok(Math.abs(v.lat - 43.775) < 2e-4 && Math.abs(v.lon - 11.26) < 1e-6, `${v.lat} ${v.lon}`);
});
test('the board shows the platform number, not its code', () => {
  const { f, s } = fakes(), now = at('2026-12-23T10:20:00+01:00');
  s.data = loadSchedule(zip({ ...train, 'stops.txt': train['stops.txt'].replace('stop_lon\n', 'stop_lon,platform_code\n') + 'FI:p:3,Firenze SMN,43.7765,11.2480,3\n' }), f.c.bbox);
  s.updates = { at: now, map: new Map([['T1|', { delay: 0, stops: [{ seq: 2, platform: 'FI:p:3' }] }]]) };
  assert.equal(f.board(config.stations[0], now)[0].platform, '3');
});
test('a big bus timetable read in pieces loses no trip and no route point', async () => {
  const n = 40000, pts = ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence'], trips = ['route_id,service_id,trip_id,trip_headsign,shape_id'];
  for (let i = 0; i < n; i++) { pts.push(`L${i % 7},${(43.7 + i / 1e6).toFixed(6)},${(11.2 + (Math.floor(i / 7) % 2) / 100).toFixed(6)},${i}`); trips.push(`77,S,B${i},"Città, ""${i}"" ${i * 31337 % 9973}",L${i % 7}`); }
  const d = await loadBusTimetable(zip({ ...street, 'shapes.txt': pts.join('\n') + '\n', 'trips.txt': trips.join('\r\n') }), config.bbox);
  assert.equal(d.tripsRead, n); assert.equal(Object.keys(d.trips).length, n); assert.equal(d.trips.B39999[1], `Città, "39999" ${39999 * 31337 % 9973}`);
  assert.equal(Object.values(d.shapes).reduce((a, p) => a + p.length, 0), n); // a zig-zag: every point is a corner
});
test('thinning drops points on a straight street but keeps corners and there-and-back routes', () => {
  assert.deepEqual(thin([[11.25, 43.77], [11.255, 43.77], [11.26, 43.77], [11.26, 43.775], [11.26, 43.78]]), [[11.25, 43.77], [11.26, 43.77], [11.26, 43.78]]);
  assert.equal(thin([[11.25, 43.77], [11.26, 43.77], [11.25, 43.77]]).length, 3);
});
test('a train is not shown leaving early, unless it was really seen to', () => {
  const { f, s } = fakes(), now = at('2026-12-23T10:45:00+01:00'), t = s.data.trips.get('T1'), day = serviceDay(now * 1000), run = stops => realTimes(t, day.start, { delay: null, stops });
  const dep = at('2026-12-23T10:48:00+01:00');
  assert.equal(run([{ seq: 2, arrDelay: -300, depDelay: -240 }])[1].dep, dep);
  assert.equal(run([{ seq: 2, arrDelay: -300, depDelay: -60, depSeen: true }])[1].dep, dep - 60);
  const odd = run([{ seq: 2, arrDelay: 60, arrSeen: true, depDelay: -1230, depSeen: true }]); assert.ok(odd[1].dep >= odd[1].arr && odd[1].delay > -400);
  const r = run([{ seq: 1, depDelay: 1800, depSeen: true }, { seq: 2, arrDelay: 0, depDelay: 0 }]); assert.equal(r[1].arr - r[0].dep, .8 * 2400); // no 40-minute trip in 10
});
test('a train that passes through without stopping is on the map', () => {
  const files = { ...train, 'stops.txt': train['stops.txt'].replace('43.7765,11.2480', '43.9999,12.9'), 'trips.txt': train['trips.txt'].replace('9520,\n', '9520,L\n'), 'shapes.txt': 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nL,44.506,11.343,1\nL,43.7765,11.2480,2\nL,41.9,12.5,3\n' };
  assert.equal(loadSchedule(zip(files), config.bbox).trips.size, 1);
});
test('trams follow the given track, stop on it, and brake before a stop', () => {
  const track = { 'BO>FI': [[11.343, 44.506], [11.3, 44.2], [11.248, 43.7765]] }, two = { ...train, 'stop_times.txt': train['stop_times.txt'].split('\n').slice(0, 3).join('\n') + '\n' };
  const t = loadSchedule(zip(two), [10, 43, 12, 45], track).trips.get('T1'); assert.equal(t.path.points.length, 3); assert.equal(t.stops[1].at, t.path.cum[2]);
  assert.equal(loadSchedule(zip(two), [10, 43, 12, 45], {}).trips.get('T1').path.points.length, 2); // unknown stops: old way
  assert.equal(ease(0, 60), 0); assert.equal(ease(1, 60), 1); assert.ok(Math.abs(ease(.5, 60) - .5) < 1e-9); assert.ok(ease(.05, 60) < .02);
  let p = 0; for (let f = 0; f <= 1; f += .01) { assert.ok(ease(f, 20) >= p - 1e-12); p = ease(f, 20); }
});
test('only notices in force are kept, for their own lines, as plain text', () => {
  const a = (id, start, end, route) => ({ id, alert: { activePeriod: [{ start, end }], informedEntity: [{ routeId: route }], headerText: { translation: [{ language: 'it', text: 'Sciopero <b>oggi</b> #at_Firenze' }] } } });
  const m = parseAlerts(FeedMessage.encode(FeedMessage.create({ header: { gtfsRealtimeVersion: '2.0', timestamp: 100 }, entity: [a('1', 50, 200, '77'), a('2', 10, 20, '77'), a('3', 150, 200, '78')] })).finish(), 100);
  assert.deepEqual([...m.keys()], ['77']); assert.equal(m.get('77').length, 1); assert.equal(m.get('77')[0].title.it, 'Sciopero oggi');
});
test('accuracy is shown only when it was measured on enough vehicles', () => {
  const acc = { bus: { byAge: [{ maxAgeSec: 240, n: 200, most: 412 }, { maxAgeSec: 480, n: 60, most: 900 }] }, train: { n: 20, most: 900 } };
  assert.equal(howClose(acc, 'bus', 200), 450); assert.equal(howClose(acc, 'bus', 300), undefined); assert.equal(howClose(acc, 'bus', 999), undefined);
  assert.equal(howClose(acc, 'train'), undefined); assert.equal(howClose(null, 'bus', 1), undefined);
});
test('a bus leaving the area keeps its estimate', async () => {
  const far = { ...street, 'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nZ,Lontano,43.77,11.80\n', 'shapes.txt': 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nL,43.77,11.25,1\nL,43.77,11.80,2\n' };
  const f = new Feeds(config, () => {}), now = Date.now() / 1000; f.bus.data = await buses(far); f.get = async () => busFeed([['B1', 43.77, 11.30]], Math.floor(now - 120)); await f.loadBuses();
  f.bus.delays = { at: now, map: new Map([['B1|20261223', { delay: 0, stops: [{ stop: 'Z', arrTime: now + 2400 }] }]]) }; assert.equal(f.vehicles(now)[0].source, 'predicted');
});
test('buses learn observed speed from consecutive GPS fixes and share corridor traffic live', async () => {
  const f = new Feeds(config, () => {}), now = Date.now() / 1000;
  f.bus.data = await buses(street);
  // First fix for B1 at 11.250, then 60s later at 11.253 (~240m -> ~4 m/s)
  f.get = async () => busFeed([['B1', 43.770, 11.250]], Math.floor(now - 120)); await f.loadBuses();
  f.get = async () => busFeed([['B1', 43.770, 11.253], ['B2', 43.770, 11.251]], Math.floor(now - 60)); await f.loadBuses();
  const vs = new Map(f.vehicles(now).map(v => [v.id, v]));
  const b1 = vs.get('bus:B1|20261223'), b2 = vs.get('bus:B2|20261223');
  assert.equal(b1.source, 'kinematic'); assert.ok(b1.lon > 11.253 && b1.lon < 11.260); assert.ok(b1.spread > 50); assert.ok(Math.abs(b1.gpsLon - 11.253) < 1e-4);
  assert.equal(b2.source, 'corridor'); assert.ok(b2.lon > 11.251 && b2.lon < 11.260);
});
test('crowd sightings calibrate trams and buses, and refuse off-route, implausible or spam inputs', async () => {
  const { f, s } = fakes(), now = at('2026-12-23T10:20:00+01:00');
  const v0 = f.vehicles(now)[0]; assert.equal(v0.source, 'timetable');
  // Valid sighting 5 minutes behind schedule along the Bologna -> Firenze line
  const behindLat = 44.506 + (43.7765 - 44.506) * (15 / 40), behindLon = 11.343 + (11.2480 - 11.343) * (15 / 40);
  const ok = f.addSighting({ vehicleId: v0.id, lat: behindLat, lon: behindLon }, '1.2.3.4', now);
  assert.equal(ok.status, 201); assert.ok(Math.abs(ok.sighting.offsetSec - 300) < 25);
  const v1 = f.vehicles(now)[0]; assert.equal(v1.source, 'crowd'); assert.ok(Math.abs(v1.delay - 300) < 25); assert.equal(v1.sightings, 1);
  // Refusal paths: bad body, unknown vehicle, off-route, implausible jump, rate limit
  assert.equal(f.addSighting({ vehicleId: v0.id, lat: 'bad', lon: 11.25 }, '1.2.3.4', now).status, 400);
  assert.equal(f.addSighting({ vehicleId: 'trenitalia:NOPE:20261223', lat: behindLat, lon: behindLon }, '1.2.3.4', now).status, 404);
  assert.equal(f.addSighting({ vehicleId: v0.id, lat: behindLat, lon: behindLon + 0.05 }, '1.2.3.4', now).status, 422);
  assert.equal(f.addSighting({ vehicleId: v0.id, lat: 44.505, lon: 11.342 }, '1.2.3.4', now).status, 422); // ~20 min off > 15 min bound
  for (let i = 0; i < 5; i++) assert.equal(f.addSighting({ vehicleId: v0.id, lat: behindLat, lon: behindLon }, '1.2.3.4', now + i + 1).status, 201);
  assert.equal(f.addSighting({ vehicleId: v0.id, lat: behindLat, lon: behindLon }, '1.2.3.4', now + 10).status, 429);
});
test('bus sighting acts as a fresh anchor until a newer official GPS fix arrives', async () => {
  const f = new Feeds(config, () => {}), now = Date.now() / 1000 - 20;
  f.bus.data = await buses(street);
  f.get = async () => busFeed([['B1', 43.770, 11.250]], Math.floor(now - 180)); await f.loadBuses();
  const r = f.addSighting({ vehicleId: 'bus:B1|20261223', lat: 43.770, lon: 11.255 }, '5.6.7.8', now);
  assert.equal(r.status, 201);
  const v = f.vehicles(now)[0]; assert.equal(v.source, 'crowd'); assert.ok(Math.abs(v.lon - 11.255) < 1e-4);
  // Newer official GPS supersedes the sighting
  f.get = async () => busFeed([['B1', 43.770, 11.257]], Math.floor(now + 10)); await f.loadBuses();
  assert.notEqual(f.vehicles(now + 10)[0].source, 'crowd');
});
test('alert classifier matches real disruptions and ignores routine notices', () => {
  assert.equal(classifyAlert({ title: { it: 'Sciopero nazionale del trasporto pubblico' } }).kind, 'strike');
  assert.equal(classifyAlert({ title: { it: 'Deviazione linea 14 per corteo in centro' } }).kind, 'diversion');
  assert.equal(classifyAlert({ title: { it: 'Rallentamenti per lavori stradali in Viale Lavagnini' } }).kind, 'congestion');
  assert.equal(classifyAlert({ title: { en: 'Road closure near Piazza della Libertà' } }).kind, 'diversion');
  // Must-not-match benign notices
  assert.equal(classifyAlert({ title: { it: 'Nuovo orario invernale in vigore dal lunedì' } }), null);
  assert.equal(classifyAlert({ title: { en: 'Ticket office open until 20:00' } }), null);
});
test('traffic lights, directional jams, rain and rider events shape live bus predictions', async () => {
  const f = new Feeds(config, () => {}), now = Date.now() / 1000;
  f.bus.data = await buses(street);
  const path = f.bus.data.paths.get('L');
  // Place 3 traffic signals in the first half of the eastbound stretch (11.251..11.253)
  f.city.indexSignals([
    { lat: 43.770, lon: 11.251, kind: 'signal' },
    { lat: 43.770, lon: 11.252, kind: 'signal' },
    { lat: 43.770, lon: 11.253, kind: 'signal' }
  ]);
  const prof = f.city.segmentProfile('L', path, 0, 800, '77', now);
  assert.equal(prof.signals.length, 3);
  assert.ok(prof.atTimeFrac(.5,40)>prof.atTimeFrac(.5));
  assert.equal(prof.atTimeFrac(.5,600),prof.atTimeFrac(.5));
  // At 50% of travel time, signals in the first half mean the bus has covered less than 50% of the distance
  assert.ok(prof.atTimeFrac(0.5) < 380, `expected < 380m, got ${prof.atTimeFrac(0.5)}`);
  // Directional congestion: two slow eastbound probes trigger an eastbound jam, NOT a westbound jam
  f.city.recordProbe('77', 43.770, 11.252, 90, 1.5, now - 30);
  f.city.recordProbe('77', 43.770, 11.252, 90, 1.8, now - 10);
  assert.equal(f.city.localTraffic('77', 43.770, 11.252, 90, now).jam, true);
  assert.equal(f.city.localTraffic('77', 43.770, 11.252, 270, now).jam, false);
  // Weather loader handles rain and refuses malformed payload
  await f.city.loadWeather(async () => ({ ok: true, json: async () => ({ current: { rain: 2.4, precipitation: 2.4, weather_code: 61 } }) }), now);
  assert.equal(f.city.weather.label, 'rain'); assert.ok(f.city.weather.speedFactor < 0.9);
  await assert.rejects(() => f.city.loadWeather(async () => ({ ok: true, json: async () => ({}) }), now));
  // Active rider warning near the bus slows its estimate and appears in `factors`
  const rep = new Reports({ ...config.reports, file: '/tmp/firenze-city-' + process.pid + '.json' }, config.bbox);
  rep.add({ type: 'delay', lat: 43.770, lon: 11.252 }, '9.9.9.9', now * 1000);
  assert.equal(rep.current(now*1000).length,0);
  rep.add({ type:'delay',lat:43.771,lon:11.252 },'8.8.8.8',now*1000);
  f.city.setReports(rep);
  f.get = async () => busFeed([['B1', 43.770, 11.251]], Math.floor(now - 60)); await f.loadBuses();
  const v = f.vehicles(now)[0];
  assert.ok(v.factors.includes('rain')); assert.ok(v.factors.includes('event')); assert.ok(v.signalsAhead >= 2);
});
test('speed memory, municipal roadworks and live traffic GeoJSON work end to end', async () => {
  const c = new CityContext({ ...config, cacheDir: '/tmp/firenze-mem-' + process.pid }, () => {});
  const now = at('2026-12-23T09:15:00+01:00');
  for (let i = 0; i < 4; i++) c.recordProbe('14', 43.772, 11.255, 90, 2.0, now - i * 20);
  assert.ok(Math.abs(c.historicalSpeed('14', now) - 2.0) < 0.2);
  await c.saveSpeedMemory(true);
  const c2 = new CityContext({ ...config, cacheDir: '/tmp/firenze-mem-' + process.pid }, () => {});
  await c2.loadSpeedMemory();
  assert.ok(Math.abs(c2.historicalSpeed('14', now) - 2.0) < 0.2);
  // Roadworks loader accepts valid WFS GeoJSON and refuses invalid payloads
  await c.loadRoadworks(async () => ({ ok: true, json: async () => ({ features: [{ geometry: { type: 'Point', coordinates: [11.255, 43.772] }, properties: { descrizione: 'Lavori Via Cavour' } }] }) }));
  assert.ok(c.nearbyRoadwork(11.255, 43.772));
  const geo = c.trafficGeoJSON(now);
  assert.ok(geo.features.some(f => f.properties.jam === 1));
  assert.ok(geo.features.some(f => f.properties.roadwork === 1));
});
test('tram stop arrivals board and 1-tap stop-level tram calibration work', () => {
  const f = new Feeds({ ...config, bbox: [10, 43, 12, 45] }, () => {});
  const tram = f.sched.get('tram');
  tram.data = loadSchedule(zip(train), f.c.bbox);
  const now = at('2026-12-23T10:35:00+01:00'); // scheduled at FI at 10:40 (5 min away)
  const b0 = f.stopBoard('FI', now);
  assert.equal(b0.name, 'Firenze SMN'); assert.equal(b0.arrivals.length, 1); assert.equal(b0.arrivals[0].source, 'timetable');
  // Rider taps "Tram just arrived here" 5 min early -> calibrates tram offset to -300s
  const cal = f.addSighting({ stopId: 'FI' }, '7.7.7.7', now);
  assert.equal(cal.status, 201); assert.ok(Math.abs(cal.sighting.offsetSec + 300) < 5);
  const b1 = f.stopBoard('FI', now);
  assert.equal(b1.arrivals[0].source, 'crowd'); assert.ok(Math.abs(b1.arrivals[0].delay + 300) < 5);
  // Refuses unknown stop or no tram within window
  assert.equal(f.addSighting({ stopId: 'NOPE' }, '7.7.7.7', now).status, 422);
});

test('a failed GEST replacement preserves the last working timetable in memory and on disk',async()=>{
  const {mkdtemp,readFile,utimes}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const cacheDir=await mkdtemp(join(tmpdir(),'gest-refresh-'));
  const f=new Feeds({...config,cacheDir},()=>{});
  const tram=f.sched.get('tram');
  const fixture=end=>zip({...train,'calendar.txt':train['calendar.txt'].replace('20260101','20000101').replace('20271231',end)});
  const original=fixture('20991231');
  const resource={name:'GEST.gtfs',url:'https://dati.toscana.it/dataset/a/resource/b/download/gest.gtfs'};
  const calls=[];
  f.get=async url=>{
    calls.push(url);
    return url===tram.def.catalog?Buffer.from(JSON.stringify({success:true,result:{resources:[resource]}})):original;
  };
  await f.loadScheduled(tram);
  if (tram.def.catalog) assert.equal(calls[1],resource.url);
  const file=join(cacheDir,'tram.zip');
  await utimes(file,1,1);
  f.get=async()=>fixture('20010101');
  await assert.rejects(f.loadScheduled(tram),/retained/);
  assert.equal(tram.data.lastDay,'20991231');
  assert.deepEqual(await readFile(file),original);
});

test('mirror survives malformed primary, rejects future fixes and keeps the latest known GPS',async()=>{
  const f=new Feeds({...config,bus:{...config.bus,positionsAlt:'mirror'}},()=>{});
  const now=Math.floor(Date.now()/1000);
  const pack=t=>busFeed([['B1',43.77,11.25]],t);
  f.get=async url=>url==='mirror'?pack(now-5):Buffer.from([255]);
  assert.match(await f.loadBuses(),/regional.*1 fresher via BusOne/);
  f.get=async url=>pack(url==='mirror'?now+300:now-90);
  assert.match(await f.loadBuses(),/1 stale or future/);
  assert.equal([...f.bus.list.values()][0].at,now-5);
  f.get=async()=>Buffer.from([255]);
  await assert.rejects(f.loadBuses());
});

test('traffic API groups notices on active local routes, excluding remote and stale alerts',async t=>{
  const f=new Feeds(config,()=>{}), now=Math.floor(Date.now()/1000);
  f.bus.list=new Map(['1','2','3'].map(route=>[route,{route,at:route==='3'?now-9999:now}]));
  const item=id=>({id,title:{it:'Deviazione '+id}});
  f.bus.alerts=new Map([['1',[item('A')]],['2',[item('A')]],['3',[item('B')]],['4',[item('C')]]]);
  f.status['bus notices']={ok:true,at:new Date().toISOString()};
  const app=createApp(f,{current:()=>[]});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const data=await (await fetch('http://127.0.0.1:'+app.address().port+'/api/traffic')).json();
  assert.equal(data.noticesAvailable,true);
  assert.deepEqual(data.incidents.map(i=>i.line),['1, 2']);
});

test('operator notices expire during outages and a new trip resets motion estimates',async()=>{
  const f=new Feeds(config,()=>{}), now=Date.now()/1000;
  assert.equal(f.noticesFresh(now),false);
  f.status['bus notices']={at:new Date((now-899)*1000).toISOString()};
  assert.equal(f.noticesFresh(now),true);
  assert.equal(f.noticesFresh(now+2),false);
  f.bus.data=await buses(street);
  const a=f.onRoute({id:'V',trip:'B1',lon:11.25,lat:43.77,at:now-75});
  const b=f.onRoute({id:'V',trip:'B2',lon:11.253,lat:43.77,at:now},a);
  assert.ok(a.shape && a.shape===b.shape);
  assert.equal(b.speed,null);
  assert.equal(f.city.probes.size,0);
});

test('Kalman scoring captures the actual pre-filter fallback without changing the served estimate',async()=>{
  const f=new Feeds(config,()=>{}), now=Math.floor(Date.now()/1000);
  f.bus.data=await buses(street);
  f.get=async()=>busFeed([['B1',43.77,11.25]],now-150);
  await f.loadBuses();
  f.kalman.predict=()=>({d:300,sigma:20});
  const shadow=new Map(), first=f.vehicles(now,shadow)[0];
  assert.equal(first.d,300);
  assert.equal(f.vehicles(now)[0].d,first.d);
  assert.ok(Math.abs(shadow.get(first.id)[0]-11.25)<.0001);
  assert.equal(JSON.stringify(first).includes('withoutFilter'),false);
  f.kalman.predict=()=>null;
  const alt=f.vehicles(now)[0];
  assert.deepEqual(shadow.get(first.id),[alt.lon,alt.lat]);
});

test('accuracy endpoint returns aggregates, hiding individual results for sparse groups',async t=>{
  const f=new Feeds(config,()=>{}), now=Math.floor(Date.now()/1000);
  f.checks.errors=Array.from({length:30},(_,i)=>[now-i,50,110,'14',3,i===0?13:null]);
  const app=createApp(f,{current:()=>[]});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const response=await fetch('http://127.0.0.1:'+app.address().port+'/api/accuracy');
  assert.equal(response.status,200);
  const data=await response.json();
  const group=data.groups.find(g=>g.line==='14' && g.slot===3);
  assert.equal(group.model.median,50);
  assert.equal(group.model.better,30);
  assert.deepEqual(group.kalman,{count:1,batches:1});
  assert.ok(data.groups.every(g=>!('rows' in g)));
});

import {motionFraction,predictDetail} from '../gtfs.js';
test('movement respects ongoing dwell at the anchor, never a distant stop, and brakes on approach',()=>{
  const path={points:[[11.25,43.77],[11.26,43.77]],cum:[0,800]};
  const calls=[{at:path.points[0],arr:90,dep:130},{at:path.points[1],arr:240}];
  const at=(time,stops=calls)=>predictDetail(path,0,100,stops,time,{motion:true}).d;
  assert.ok(predictDetail(path,0,100,calls,115).d>0);
  assert.equal(at(115),0);
  assert.equal(at(130),0);
  assert.ok(at(115,[{...calls[0],at:[11.255,43.77]},calls[1]])>0);
  assert.equal(at(240),800);
  assert.ok(at(131)<at(155)-at(154));
  assert.ok(at(240)-at(239)<at(155)-at(154));
  for(const departing of [false,true]) for (const span of [1,12,150]) {
    let last=0;
    for (let i=0;i<=100;i++) {
      const d=motionFraction(i/100,span,600,departing);
      assert.ok(d>=last && d<=1);
      last=d;
    }
    assert.equal(last,1);
  }
});

test('a selected motion model also records the untouched standard prediction',async()=>{
  const f=new Feeds(config,()=>{}), now=Math.floor(Date.now()/1000);
  f.bus.data=await buses({...street,'stops.txt':'stop_id,stop_name,stop_lat,stop_lon\nB,Corner,43.77,11.26\n'});
  f.get=async()=>busFeed([['B1',43.77,11.25]],now-75);
  await f.loadBuses();
  f.bus.delays={at:now,map:new Map([['B1|20261223',{stops:[{stop:'B',arrTime:now+75}]}]])};
  const pairs=new Map(), standard=f.vehicles(now,null,pairs)[0];
  assert.equal(standard.calibrated,undefined);
  const trial=pairs.get(standard.id).other;
  assert.notEqual(trial[0],standard.lon);
  f.checks.useMotion=()=>true;
  const selected=f.vehicles(now,null,pairs)[0];
  assert.equal(selected.calibrated,true);
  assert.deepEqual([selected.lon,selected.lat],trial);
  assert.deepEqual(pairs.get(selected.id).other,[standard.lon,standard.lat]);
});

test('stationary fixes override extrapolation, resume on movement and fall back to raw GPS on detours',async()=>{
  const f=new Feeds(config,()=>{}), now=Math.floor(Date.now()/1000);
  f.bus.data=await buses(street);
  const fix=(lon,lat,at,old)=>f.onRoute({id:'test',trip:'B1',date:'20261223',lon,lat,at},old);
  const a=fix(11.251,43.77,now-40);
  const b=fix(11.25102,43.77,now-20,a);
  const stopped=fix(11.25104,43.77,now,b);
  f.bus.list.set('test',stopped);
  f.kalman.predict=()=>({d:400,sigma:20});
  assert.equal(f.vehicles(now+10)[0].d,stopped.d);
  assert.equal(f.vehicles(now+10)[0].stationary,true);
  const moving=fix(11.253,43.77,now+50,stopped);
  assert.ok(!moving.stationary);
  assert.equal(f.city.shapeBins.size,0);
  const off=fix(11.253,43.775,now+85,moving);
  assert.ok(off.offRoute);
  assert.equal(off.shape,undefined);
  assert.equal(off.lat,43.775);
  assert.equal(f.kalman.tracks.has('test'),false);
});

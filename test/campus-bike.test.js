import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CityContext } from '../city.js';
import { config } from '../config.js';
import { campusPlaces, campusText, campusVerdict, nearbyLiveLines, bikeReachTargets } from '../public/campus.js';

const tmpCache = () => mkdtemp(join(tmpdir(), 'campus-bike-'));

test('campus directory covers UniFi, independent academies and Florence high schools with valid coordinates', () => {
  const [w, s, e, n] = config.bbox;
  const unis = campusPlaces.filter(p => p.kind === 'university');
  const schools = campusPlaces.filter(p => p.kind === 'school');
  assert.ok(unis.length >= 15, `expected >= 15 universities, got ${unis.length}`);
  assert.ok(schools.length >= 15, `expected >= 15 high schools, got ${schools.length}`);
  const keys = new Set();
  for (const p of campusPlaces) {
    assert.ok(!keys.has(p.key), `duplicate key ${p.key}`);
    keys.add(p.key);
    assert.ok(p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n, `out of bbox: ${p.label}`);
  }
  assert.deepEqual(Object.keys(campusText.en).sort(), Object.keys(campusText.it).sort());
});

test('campusVerdict prioritizes rain+slowdown, weather, traffic and roadworks cleanly', () => {
  assert.equal(campusVerdict(0, 0, { label: 'clear' }, 'it').level, 'ok');
  assert.equal(campusVerdict(2, 0, { label: 'clear' }, 'it').level, 'late');
  assert.match(campusVerdict(2, 0, { label: 'rain' }, 'it').text, /Pioggia e traffico/);
  assert.match(campusVerdict(0, 1, { label: 'clear' }, 'en').text, /Tram 3\.2\.1/);
});

test('nearbyLiveLines and bikeReachTargets connect campuses with stations and bike bays', () => {
  const novoli = campusPlaces.find(p => p.key === 'campus:unifi-novoli');
  const stations = [['smn', 'Santa Maria Novella', 11.2480, 43.7765]];
  const vehicles = [
    { id: 'tram:T2-1', mode: 'tram', line: 'T2', lon: 11.225, lat: 43.792, delay: 0 },
    { id: 'tram:T2-2', mode: 'tram', line: 'T2', lon: 11.248, lat: 43.776, delay: 0 },
    { id: 'bus:far', mode: 'bus', line: '99', lon: 11.350, lat: 43.700, delay: 0 }
  ];
  const res = nearbyLiveLines(novoli, vehicles, stations);
  assert.equal(res.lines.length, 1);
  assert.equal(res.lines[0].line, 'T2');
  assert.deepEqual(res.stationLinks, [['Santa Maria Novella', ['T2']]]);

  // From a central bike-sharing bay near Via dei Benci, SMN & historic campuses are within 10 min (~2 km)
  const reach = bikeReachTargets({ lon: 11.2598, lat: 43.7681 }, stations);
  assert.ok(reach.some(p => p.kind === 'station' && p.id === 'smn'));
  assert.ok(reach.some(p => p.kind === 'university'));
  assert.ok(reach.every(p => p.d <= 2000));
});

test('CityContext.loadBikes parses official bike-sharing bays and cycle lanes, caches atomically and refuses bad input', async () => {
  const dir = await tmpCache();
  const c = new CityContext({ ...config, cacheDir: dir }, () => {});
  const hubsJson = {
    features: [
      { geometry: { type: 'Point', coordinates: [11.2598, 43.7681] }, properties: { id: 36, indirizzo: 'VIA DEI BENCI' } },
      { geometry: { type: 'Point', coordinates: [9.19, 45.46] }, properties: { id: 99, indirizzo: 'MILANO' } } // outside bbox
    ]
  };
  const lanesJson = {
    features: [
      { geometry: { type: 'MultiLineString', coordinates: [[[11.255, 43.770], [11.260, 43.772]]] } }
    ]
  };
  const fakeFetch = async url => ({
    ok: true,
    json: async () => (url.includes('id=6558') ? hubsJson : lanesJson)
  });
  const note = await c.loadBikes(fakeFetch);
  assert.match(note, /1 bike-sharing bays, 1 cycle lanes/);
  const geo = c.bikesGeoJSON();
  assert.equal(geo.hubs, 1);
  assert.equal(geo.lanes, 1);
  assert.equal(geo.features.length, 2);

  // Cached reload works without network
  const c2 = new CityContext({ ...config, cacheDir: dir }, () => {});
  const note2 = await c2.loadBikes(async () => { throw new Error('offline'); });
  assert.match(note2, /cached/);
  assert.equal(c2.bikesGeoJSON().hubs, 1);

  // Bad payload is refused cleanly
  const c3 = new CityContext({ ...config, cacheDir: await tmpCache() }, () => {});
  await assert.rejects(() => c3.loadBikes(async () => ({ ok: true, json: async () => ({}) })));
});

test('a campus is only called smooth when a bus speed was measured nearby', async () => {
  const { campusConditions } = await import('../public/campus.js');
  const place = campusPlaces[0], here = [place.lon, place.lat], dry = { label: 'clear' };
  const f = (type, coordinates, properties = {}) => ({ geometry: { type, coordinates }, properties });
  const text = (data, weather = dry) => campusConditions(place, data, weather, 'en').text;
  const en = campusText.en;
  assert.equal(text(null), en.verdictUnknown);
  assert.equal(text({ features: [] }), en.verdictUnknown);
  assert.equal(text({ features: [f('LineString', [[11.1, 43.7], [11.11, 43.7]])] }), en.verdictUnknown);
  assert.equal(text({ features: [f('LineString', [here, [11.1, 43.7]])] }), en.verdictSmooth);
  assert.equal(text({ features: [f('Point', here)] }), en.verdictSlow);
  assert.equal(text({ features: [f('Point', here, { roadwork: 1 })] }), en.verdictWorks);
  assert.equal(text(null, { label: 'rain' }), en.verdictRain);
});

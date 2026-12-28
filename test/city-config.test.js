import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CITY_SLUG_RE, listCities, loadCityConfig, publicCityConfig, validateCityConfig } from '../city-config.js';
import { createApp } from '../server.js';
import { Feeds } from '../feeds.js';
import { config } from '../fixture-config.js';

test('CITY_SLUG_RE accepts valid slugs and refuses traversal or invalid characters', () => {
  for (const ok of ['firenze', 'bologna', 'milano-metro', 'roma2026', 'a']) {
    assert.equal(CITY_SLUG_RE.test(ok), true, `expected valid slug: ${ok}`);
  }
  for (const bad of ['', '_template', '../etc', 'Firenze', 'firenze/1', 'fi renze', '-bad', 'a'.repeat(41)]) {
    assert.equal(CITY_SLUG_RE.test(bad), false, `expected invalid slug: ${bad}`);
  }
});

test('loadCityConfig loads Florence and lists available cities excluding _template', () => {
  const cities = listCities();
  assert.ok(cities.includes('firenze'));
  assert.equal(cities.includes('_template'), false);

  const fi = loadCityConfig('firenze');
  assert.equal(fi.id, 'firenze');
  assert.equal(fi.name, 'Firenze');
  assert.equal(fi.stations.length, 3);
  assert.equal(fi.features.community, true);

  const pub = publicCityConfig(fi);
  assert.equal(pub.id, 'firenze');
  assert.equal('feeds' in pub, false, 'public city config must not leak internal feed URLs');
});

test('loadCityConfig fails closed on unknown, traversal, or malformed city configs', () => {
  assert.throws(() => loadCityConfig('../package.json'), /Invalid CITY/);
  assert.throws(() => loadCityConfig('_template'), /Invalid CITY/);
  assert.throws(() => loadCityConfig('does-not-exist'), /Could not load city config/);

  const dir = mkdtempSync(join(tmpdir(), 'city-cfg-'));
  try {
    mkdirSync(join(dir, 'bad-bbox'), { recursive: true });
    writeFileSync(join(dir, 'bad-bbox', 'city.json'), JSON.stringify({
      id: 'bad-bbox',
      name: 'Broken',
      timezone: 'Europe/Rome',
      bbox: [12, 44, 11, 45], // west >= east
      map: { center: [11.5, 44.5] },
      stations: [],
      feeds: { bus: { static: 'https://example.org/gtfs.zip' } }
    }));
    assert.throws(() => loadCityConfig('bad-bbox', dir), /bounds out of range/);

    assert.throws(() => validateCityConfig({ id: 'wrong', name: 'X', timezone: 'UTC' }, 'other'), /does not match directory/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('/api/city-config serves sanitized active city metadata', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'city-http-'));
  const f = new Feeds({ ...config, cacheDir: dir }, () => {});
  const app = createApp(f, { current: () => [] });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  try {
    const res = await fetch(`http://127.0.0.1:${app.address().port}/api/city-config`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, 'firenze');
    assert.equal(body.name, 'Firenze');
    assert.equal(body.stations.length, 3);
    assert.equal('feeds' in body, false);
  } finally {
    app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

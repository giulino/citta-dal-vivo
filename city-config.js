import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CITY_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const DEFAULT_CITIES_DIR = join(fileURLToPath(new URL('.', import.meta.url)), 'cities');

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function assertBbox(bbox, label = 'bbox') {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(isFiniteNum)) {
    throw new Error(`Invalid city config: ${label} must be [west, south, east, north] numbers`);
  }
  const [w, s, e, n] = bbox;
  if (w < -180 || e > 180 || s < -90 || n > 90 || w >= e || s >= n) {
    throw new Error(`Invalid city config: ${label} bounds out of range (${bbox.join(', ')})`);
  }
}

export function validateCityConfig(raw, expectedId) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid city config: root must be a JSON object');
  }
  if (typeof raw.id !== 'string' || !CITY_SLUG_RE.test(raw.id)) {
    throw new Error(`Invalid city config: id "${raw.id}" must match ${CITY_SLUG_RE}`);
  }
  if (expectedId && raw.id !== expectedId) {
    throw new Error(`Invalid city config: id "${raw.id}" does not match directory "${expectedId}"`);
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new Error('Invalid city config: name is required');
  }
  if (typeof raw.timezone !== 'string' || !raw.timezone.trim()) {
    throw new Error('Invalid city config: timezone is required');
  }
  assertBbox(raw.bbox, 'bbox');
  const center = raw.map?.center;
  if (!Array.isArray(center) || center.length !== 2 || !center.every(isFiniteNum) ||
      center[0] < -180 || center[0] > 180 || center[1] < -90 || center[1] > 90) {
    throw new Error('Invalid city config: map.center must be [lon, lat]');
  }
  if (!Array.isArray(raw.stations)) {
    throw new Error('Invalid city config: stations must be an array');
  }
  for (const st of raw.stations) {
    if (!st || typeof st.id !== 'string' || !st.id || typeof st.name !== 'string' || !st.name ||
        !isFiniteNum(st.lat) || !isFiniteNum(st.lon) || !isFiniteNum(st.radius) || st.radius <= 0) {
      throw new Error(`Invalid city config: malformed station "${st?.id || 'unknown'}"`);
    }
  }
  if (!raw.feeds || typeof raw.feeds !== 'object' || !raw.feeds.bus || typeof raw.feeds.bus.static !== 'string') {
    throw new Error('Invalid city config: feeds.bus.static is required');
  }
  if (raw.feeds.scheduled && !Array.isArray(raw.feeds.scheduled)) {
    throw new Error('Invalid city config: feeds.scheduled must be an array');
  }
  return raw;
}

export function listCities(citiesDir = DEFAULT_CITIES_DIR) {
  try {
    return readdirSync(citiesDir, { withFileTypes: true })
      .filter(d => d.isDirectory() && CITY_SLUG_RE.test(d.name))
      .map(d => d.name)
      .sort();
  } catch {
    return [];
  }
}

export function loadCityConfig(cityId = process.env.CITY || 'firenze', citiesDir = DEFAULT_CITIES_DIR) {
  const slug = String(cityId || '').trim();
  if (!CITY_SLUG_RE.test(slug)) {
    throw new Error(`Invalid CITY "${cityId}": must match ${CITY_SLUG_RE}`);
  }
  const file = join(citiesDir, slug, 'city.json');
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    const known = listCities(citiesDir);
    const hint = known.length ? ` Available cities: ${known.join(', ')}` : '';
    throw new Error(`Could not load city config "${slug}" (${err.message}).${hint}`);
  }
  return validateCityConfig(raw, slug);
}

export function publicCityConfig(city) {
  return {
    id: city.id,
    name: city.name,
    title: city.title || `${city.name} Live`,
    country: city.country || null,
    language: city.language || 'it',
    timezone: city.timezone,
    bbox: city.bbox,
    map: city.map,
    features: { ...(city.features || {}) },
    stations: city.stations.map(({ id, name, lat, lon, radius }) => ({ id, name, lat, lon, radius })),
    landmarks: Array.isArray(city.landmarks) ? city.landmarks : [],
    attributions: Array.isArray(city.attributions) ? city.attributions : []
  };
}

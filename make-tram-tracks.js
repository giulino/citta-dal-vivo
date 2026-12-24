// Run when the tram network changes:  node make-tram-tracks.js [osm-tracks.json]
// The operator's own line drawing is up to 100 m off, so trams follow the real tracks from OpenStreetMap (ODbL).
// Writes tram-tracks.json: the track between every two neighbouring stops of the timetable.
import { readFile, writeFile } from 'node:fs/promises';
import { config } from './config.js';
import { Feeds } from './feeds.js';
import { dist, loadSchedule } from './gtfs.js';

const [w, s, e, n] = config.bbox, tram = config.scheduled.find(x => x.id === 'tram'), feeds = new Feeds(config, () => {});
const ask = `[out:json][timeout:60];way["railway"="tram"](${s},${w},${n},${e});out tags geom;`;
const osm = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': config.userAgent }, body: new URLSearchParams({ data: ask }) }).then(r => { if (!r.ok) throw new Error('Overpass HTTP ' + r.status); return r.json(); });
const nodes = new Map();
const node = p => { const k = p.lat.toFixed(7) + ',' + p.lon.toFixed(7); if (!nodes.has(k)) nodes.set(k, { k, p: [p.lon, p.lat], to: [] }); return nodes.get(k); };
for (const way of osm.elements.filter(x => x.tags?.railway === 'tram')) for (let i = 1; i < way.geometry.length; i++) {
  const a = node(way.geometry[i - 1]), b = node(way.geometry[i]), l = dist(a.p, b.p) * (way.tags.service ? 3 : 1);
  a.to.push([b, l]); b.to.push([a, l * (way.tags.oneway === 'yes' ? 20 : 1.05)]); // the wrong way only where there is no other
}
// Cheapest way from any starting point (with the cost so far) to every node.
function spread(starts) {
  const cost = new Map(starts), from = new Map(), heap = [...starts].map(([x, c]) => [c, x]);
  const up = i => { while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { [heap[i], heap[(i - 1) >> 1]] = [heap[(i - 1) >> 1], heap[i]]; i = (i - 1) >> 1; } };
  const down = () => { let i = 0; for (;;) { let m = i; for (const j of [2 * i + 1, 2 * i + 2]) if (j < heap.length && heap[j][0] < heap[m][0]) m = j; if (m === i) return; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } };
  heap.sort((a, b) => a[0] - b[0]);
  while (heap.length) {
    const [c, x] = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; down(); }
    if (c > cost.get(x)) continue;
    for (const [y, l] of x.to) if (c + l < (cost.get(y) ?? Infinity)) { cost.set(y, c + l); from.set(y, x); heap.push([c + l, y]); up(heap.length - 1); }
  }
  return { cost, from };
}
const near = p => { const c = [...nodes.values()].map(x => [x, dist(x.p, p)]).filter(x => x[1] < 60).sort((a, b) => a[1] - b[1]).slice(0, 25); if (!c.length) throw new Error('no track near ' + p); return c; };
const timetable = loadSchedule(await feeds.get(tram.static), config.bbox), out = {}, patterns = new Map();
for (const t of timetable.trips.values()) patterns.set(t.stops.map(x => x.id).join('>'), t.stops);
for (const stops of patterns.values()) {
  let layer = new Map(near([stops[0].lon, stops[0].lat]).map(([x, d]) => [x, d * 3])); const steps = [];
  for (let i = 1; i < stops.length; i++) {
    const r = spread(layer); layer = new Map(near([stops[i].lon, stops[i].lat]).filter(([x]) => r.cost.has(x)).map(([x, d]) => [x, r.cost.get(x) + d * 3])); steps.push({ ...r, layer });
  }
  let x = [...layer].sort((a, b) => a[1] - b[1])[0][0];
  for (let i = steps.length - 1; i >= 0; i--) {
    const line = [x.p]; while (steps[i].from.has(x)) { x = steps[i].from.get(x); line.unshift(x.p); }
    out[stops[i].id + '>' + stops[i + 1].id] = line.map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]);
  }
}
for (const [k, l] of Object.entries(out)) { const len = l.slice(1).reduce((a, p, i) => a + dist(l[i], p), 0), air = dist(l[0], l.at(-1)); if (len > air * 2 + 200) console.log('check this one:', k, Math.round(len), 'm of track for', Math.round(air), 'm'); }
await writeFile(new URL('./tram-tracks.json', import.meta.url), JSON.stringify({ source: '© OpenStreetMap contributors, ODbL', tracks: out }));
console.log(Object.keys(out).length, 'pieces of track,', patterns.size, 'stop patterns');

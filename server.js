import { Replay } from './replay.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { config } from './config.js';
import { Feeds } from './feeds.js';
import { classifyAlert } from './city.js';
import { Reports } from './reports.js';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export function createApp(feeds, reports) {
  feeds.city?.setReports(reports);
  // Every visitor shares one calculation, so 10 or 10,000 people cost the feeds the same.
  const memo = new Map();
  const cached = (key, ms, fn) => { const m = memo.get(key); if (m && Date.now() - m.t < ms) return m.v; const v = fn(); memo.set(key, { t: Date.now(), v }); return v; };
  const send = (req, res, status, body, type = 'application/json', cache = 'no-store') => {
    let b = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const h = { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' };
    if (b.length > 1000 && /gzip/.test(req.headers['accept-encoding'] || '')) { b = gzipSync(b); h['Content-Encoding'] = 'gzip'; }
    res.writeHead(status, h).end(b);
  };
  // TRUST_PROXY=1 on hosts such as Render or Fly, which add the visitor's address as the last entry.
  const ip = req => process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() || 'x' : req.socket.remoteAddress || 'x';
  const read = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 2000) { no(new Error('too large')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(s)); } catch (e) { no(e); } }); req.on('error', no); });

  const replay = new Replay(join(feeds.c.cacheDir,'replay'));
  const ready = replay.load().catch(err=>{
    feeds.status.replay={ok:false,error:err.message};
    console.error('Replay index',err.message);
  });
  async function record(vehicles) {
    await ready;
    const minute = Math.floor(Date.now()/60000);
    if (replay.index.has(minute)) return;
    try {
      await replay.record(vehicles ?? feeds.vehicles(),minute);
      feeds.status.replay = {ok:true, at:new Date().toISOString(), frames:replay.index.size};
    } catch (err) {
      feeds.status.replay = {ok:false,error:err.message};
    }
  }
  const timer = setInterval(()=>record(),60000);
  timer.unref();
  const server = http.createServer(async (req, res) => {
    try {
      let p; try { p = new URL(req.url, 'http://x').pathname; } catch { return send(req, res, 400, { error: 'invalid address' }); }
      if (req.method === 'POST') {
        const vote = /^\/api\/reports\/([\w-]{36})\/vote$/.exec(p);
        if (p !== '/api/reports' && p !== '/api/sightings' && !vote) return send(req, res, 404, { error: 'not found' });
        let body; try { body = await read(req); } catch { return send(req, res, 400, { error: 'invalid request' }); }
        if (p === '/api/sightings') {
          const r = feeds.addSighting(body, ip(req));
          if (r.status === 201) memo.delete('state');
          return send(req, res, r.status, r);
        }
        const r = vote ? reports.vote(vote[1], body?.ok === true, ip(req)) : reports.add(body, ip(req));
        return send(req, res, r.status, r);
      }
      if (req.method !== 'GET') return send(req, res, 405, { error: 'method not allowed' });
      if (p === '/api/state') {
        const v = cached('state', 1500, () => ({ now: Date.now() / 1000, vehicles: feeds.vehicles(), problems: feeds.problems(), reports: reports.current(), tram: feeds.tramStatus(), conditions: feeds.city?.summary() }));
        if (!v.vehicles.length) memo.delete('state');
        else await record(v.vehicles);
        return send(req, res, 200, v);
      }
      if (p === '/api/lines') {
        const version=feeds.tramStatus()?.version;
        if (memo.get('lines')?.version!==version) memo.delete('lines');
        const v = cached('lines', 60000, () => feeds.lines());
        memo.get('lines').version=version;
        if (!v.features.length) memo.delete('lines');
        return send(req, res, 200, v);
      }
      if (p === '/api/accuracy') return send(req,res,200,cached('accuracy',15000,()=>feeds.checks.breakdown(Date.now()/1000)));
      if (p === '/api/city') {
        const now = Date.now()/1000;
        const lots = feeds.parking.lots.map(lot=>now-lot.at>900 ? {...lot,free:null,issue:'stale'} : lot);
        return send(req,res,200,{now,lots,checks:feeds.checks.summary(now),trend:feeds.checks.trend(now)});
      }
      if (p === '/api/history') { await ready; return send(req, res, 200, replay.times()); }
      if (/^\/api\/history\/\d+$/.test(p)) {
        await ready;
        const frame = await replay.read(Number(p.split('/').at(-1)));
        return frame ? send(req, res, 200, frame) : send(req, res, 404, { error: 'frame unavailable' });
      }
      if (p === '/api/bikes') {
        const v = cached('bikes', 60000, () => feeds.city.bikesGeoJSON());
        if (!v.hubs) memo.delete('bikes');
        return send(req, res, 200, v);
      }
      if (p === '/api/stops') {
        const version=feeds.tramStatus()?.version;
        if (memo.get('stops')?.version!==version) memo.delete('stops');
        const stops = cached('stops', 60000, () => feeds.stops());
        memo.get('stops').version=version;
        if (!feeds.bus.data || !feeds.sched.get('tram')?.data) memo.delete('stops');
        return send(req, res, 200, stops);
      }
      if (p === '/api/traffic') return send(req, res, 200, cached('traffic', 10000, () => {
        const base = feeds.city.trafficGeoJSON();
        const ribbons = feeds.city.trafficRibbons(feeds.bus.data?.paths);
        const now=Date.now()/1000;
        const routes=new Set();
        for (const v of feeds.bus.list.values()) {
          if (v.at<=now && now-v.at<=feeds.c.bus.maxAgeSec)
            routes.add(v.route || feeds.bus.data?.trips.get(v.trip)?.route);
        }
        routes.delete(undefined);
        routes.delete('');
        const noticesAvailable=feeds.noticesFresh(now) && routes.size>0;
        const incidents=[], byId=new Map();
        if (noticesAvailable) for (const [routeId,list] of feeds.bus.alerts) {
          if (!routes.has(routeId)) continue;
          const line=feeds.bus.data?.routes.get(routeId) || routeId;
          for (const a of list) {
            const c=classifyAlert(a);
            if (!c) continue;
            if (!byId.has(a.id)) byId.set(a.id,{source:'operator',kind:c.kind,lines:new Set(),title:a.title});
            byId.get(a.id).lines.add(line);
          }
        }
        for (const {lines,...alert} of byId.values()) incidents.push({...alert,line:[...lines].join(', ')});
        for (const r of reports.current()) {
          if (r.type === 'unsafe') continue;
          incidents.push({ source: 'rider', kind: r.type, lat: r.lat, lon: r.lon, at: Math.floor(r.at / 1000), confirms: r.yes || 1 });
        }
        return { ...base, features: [...ribbons, ...base.features], incidents, noticesAvailable };
      }));
      const ts = /^\/api\/stop\/([\w:.%-]{1,80})$/.exec(p);
      if (ts) {
        let sid;
        try { sid = decodeURIComponent(ts[1]); } catch { return send(req, res, 400, { error: 'invalid stop' }); }
        const b = feeds.stopBoard(sid);
        return b ? send(req, res, 200, { now: Date.now() / 1000, ...b }) : send(req, res, 404, { error: 'stop not found' });
      }
      const al = /^\/api\/notices\/([\w-]{1,40})$/.exec(p);
      if (al) return send(req, res, 200, feeds.noticesFresh() ? (feeds.bus.alerts.get(al[1]) || []).slice(0, 3) : []);
      const pa = /^\/api\/path\/([\w:.%-]{1,120})$/.exec(p);
      if (pa) { let id; try { id = decodeURIComponent(pa[1]); } catch { return send(req, res, 400, { error: 'invalid path' }); } const v = feeds.path(id); return v ? send(req, res, 200, v, 'application/json', 'public, max-age=3600') : send(req, res, 404, { error: 'not found' }); }
      if (p === '/api/status') return send(req, res, 200, feeds.status);
      const st = /^\/api\/stations\/([\w-]+)$/.exec(p), station = st && config.stations.find(s => s.id === st[1]);
      if (station) return send(req, res, 200, cached(p, 10000, () => ({ now: Date.now() / 1000, station: station.name, trains: feeds.board(station) })));
      const file = normalize(join(root, p === '/' ? 'index.html' : p));
      if (!file.startsWith(root) || !types[extname(file)]) return send(req, res, 404, { error: 'not found' });
      return send(req, res, 200, await readFile(file), types[extname(file)], 'no-cache');
    } catch (e) {
      if (e.code === 'ENOENT') return send(req, res, 404, { error: 'not found' });
      console.error(e); if (!res.headersSent) send(req, res, 500, { error: 'server error' });
    }
  });
  server.on('close', () => clearInterval(timer));
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const feeds = new Feeds(config); feeds.start();
  createApp(feeds, new Reports(config.reports, config.bbox)).listen(config.port, () => console.log(`Open http://localhost:${config.port}  (feed health: /api/status)`));
}

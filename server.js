import {historyStats} from './history-stats.js';
import { calendarDate, stopRoutes } from './stop-routes.js';
import { Replay } from './replay.js';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { config } from './config.js';
import { Feeds } from './feeds.js';
import { classifyAlert } from './city.js';
import { Reports } from './reports.js';
import { Community } from './community.js';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };

function resolveCommunitySecret(cacheDir) {
  if (process.env.COMMUNITY_SECRET) return process.env.COMMUNITY_SECRET;
  const file = join(cacheDir, '.community-secret');
  try {
    const existing = readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {}
  const fresh = randomBytes(32).toString('hex');
  try {
    mkdirSync(cacheDir, { recursive: true });
    const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    writeFileSync(tmp, fresh, { mode: 0o600 });
    renameSync(tmp, file);
  } catch {}
  return fresh;
}

function cookieValue(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function createApp(feeds, reports, communityArg) {
  feeds.city?.setReports(reports);
  const ownsCommunity = !communityArg;
  const community = communityArg || new Community({
    dbPath: join(feeds.c.cacheDir, 'community.sqlite'),
    photosDir: join(feeds.c.cacheDir, 'photos'),
    bbox: feeds.c.bbox,
    secret: resolveCommunitySecret(feeds.c.cacheDir)
  });
  // Every visitor shares one calculation, so 10 or 10,000 people cost the feeds the same.
  const memo = new Map();
  const cached = (key, ms, fn) => { const m = memo.get(key); if (m && Date.now() - m.t < ms) return m.v; const v = fn(); memo.set(key, { t: Date.now(), v }); return v; };
  const send = (req, res, status, body, type = 'application/json', cache = 'no-store', extraHeaders = {}) => {
    let b = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const h = { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding', ...extraHeaders };
    if (b.length > 1000 && !type.startsWith('image/') && /gzip/.test(req.headers['accept-encoding'] || '')) { b = gzipSync(b); h['Content-Encoding'] = 'gzip'; }
    res.writeHead(status, h).end(b);
  };
  // TRUST_PROXY=1 on hosts such as Render or Fly, which add the visitor's address as the last entry.
  const ip = req => process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() || 'x' : req.socket.remoteAddress || 'x';
  const read = (req, maxBytes = 2000) => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > maxBytes) { no(new Error('too large')); req.destroy(); } }); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { no(e); } }); req.on('error', no); });

  const replay = new Replay(join(feeds.c.cacheDir,'replay'));
  const stats = historyStats(replay);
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
      let urlObj; try { urlObj = new URL(req.url, 'http://x'); } catch { return send(req, res, 400, { error: 'invalid address' }); }
      const p = urlObj.pathname;
      if (req.method === 'POST') {
        const token = cookieValue(req, 'fl_guest');
        const publish = write => {
          const {result, token: fresh} = community.guestWrite(token, ip(req), write);
          if (fresh) {
            const secure = process.env.TRUST_PROXY ? '; Secure' : '';
            res.setHeader('Set-Cookie', `fl_guest=${fresh}; Path=/api/community; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`);
          }
          if (result.status === 201) memo.delete('safety');
          return send(req, res, result.status, result);
        };
        if (p === '/api/community/posts') {
          let body; try { body = await read(req, 750000); } catch { return send(req, res, 400, { error: 'invalid or oversized payload' }); }
          return publish(user => community.createPost({ ...body, userLat: null, userLon: null }, user, ip(req)));
        }
        const cComment = /^\/api\/community\/posts\/([\w-]{36})\/comments$/.exec(p);
        if (cComment) {
          let body; try { body = await read(req); } catch { return send(req, res, 400, { error: 'invalid request' }); }
          return publish(user => community.addComment(cComment[1], body, user, ip(req)));
        }
        const cInteract = /^\/api\/community\/posts\/([\w-]{36})\/interact$/.exec(p);
        if (cInteract) {
          if (!community.isPublic(cInteract[1])) return send(req,res,404,{error:'post not found'});
          let body; try { body = await read(req); } catch { return send(req, res, 400, { error: 'invalid request' }); }
          const r = community.interact(cInteract[1], String(body?.kind || ''), community.getUserFromToken(token), ip(req));
          if (r.status === 200) memo.delete('safety');
          return send(req, res, r.status, r);
        }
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
      if (p === '/health') return send(req, res, 200, { ok: true });
      if (p === '/api/community/posts') {
        const posts = community.listPosts({
          category: urlObj.searchParams.get('category') || undefined,
          anchorKey: urlObj.searchParams.get('anchor') || undefined,
          hours: urlObj.searchParams.has('hours') ? Number(urlObj.searchParams.get('hours')) : null,
          limit: urlObj.searchParams.has('limit') ? Number(urlObj.searchParams.get('limit')) : 60
        });
        return send(req, res, 200, { now: Date.now(), posts });
      }
      if (p === '/api/community/history') return send(req,res,200,{posts:community.reportHistory()});
      if (p === '/api/community/safety') return send(req, res, 200, cached('safety', 10000, () => community.safetyGeoJSON()));
      const cCommentsGet = /^\/api\/community\/posts\/([\w-]{36})\/comments$/.exec(p);
      if (cCommentsGet) return send(req, res, 200, { comments: community.listComments(cCommentsGet[1]) });
      const cPhoto = /^\/api\/community\/photos\/([0-9a-f-]{36}\.(?:webp|jpg|png))$/.exec(p);
      if (cPhoto) {
        const img = community.readPhoto(cPhoto[1]);
        return img ? send(req, res, 200, img.buffer, img.mime, 'no-store') : send(req, res, 404, { error: 'photo not found' });
      }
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
      if (p === '/api/history/stats') { await ready; return send(req,res,200,await stats()); }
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
      const routeRequest = /^\/api\/stop-routes\/([\w:.%-]{1,100})$/.exec(p);
      if (routeRequest) {
        let id;
        try { id=decodeURIComponent(routeRequest[1]); } catch { return send(req,res,400,{error:'invalid stop'}); }
        const value=urlObj.searchParams.get('date');
        const date=value===null?null:calendarDate(value);
        if (value!==null && date===null) return send(req,res,400,{error:'invalid date'});
        const schedule=stopRoutes(feeds,id,Date.now()/1000,date);
        return schedule ? send(req,res,200,schedule) : send(req,res,404,{error:'schedule unavailable'});
      }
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
      if (p === '/api/city-config') return send(req, res, 200, feeds.c.city || config.city, 'application/json', 'public, max-age=300');
      if (p === '/api/status') return send(req, res, 200, feeds.status);
      const st = /^\/api\/stations\/([\w-]+)$/.exec(p), station = st && (feeds.c.stations || config.stations).find(s => s.id === st[1]);
      if (station) return send(req, res, 200, cached(p, 10000, () => ({ now: Date.now() / 1000, station: station.name, trains: feeds.board(station) })));
      const rel = p === '/' ? 'index.html' : p === '/privacy' ? 'privacy.html' : p;
      const file = normalize(join(root, rel));
      if (!file.startsWith(root) || !types[extname(file)]) return send(req, res, 404, { error: 'not found' });
      return send(req, res, 200, await readFile(file), types[extname(file)], 'no-cache');
    } catch (e) {
      if (e.code === 'ENOENT') return send(req, res, 404, { error: 'not found' });
      console.error(e); if (!res.headersSent) send(req, res, 500, { error: 'server error' });
    }
  });
  server.on('close', () => { clearInterval(timer); if (ownsCommunity) community.close(); });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const feeds = new Feeds(config); feeds.start();
  createApp(feeds, new Reports(config.reports, config.bbox)).listen(config.port, () => console.log(`Open http://localhost:${config.port}  (feed health: /api/status)`));
}

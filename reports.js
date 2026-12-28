// Rider warnings: fixed categories only (no free text, no personal data), and they expire by themselves.
import { randomUUID, createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export class Reports {
  constructor(c, bbox) {
    this.c = c; this.bbox = bbox; this.list = []; this.hits = new Map(); this.votes = new Map(); this.salt = randomBytes(16);
    try { const saved = JSON.parse(readFileSync(c.file, 'utf8')); if (Array.isArray(saved)) this.list = saved.filter(r=>r.yes>=2); } catch {}
  }
  // Addresses are kept in memory only, hashed, for 10 minutes, to stop spam.
  who(ip) { return createHash('sha256').update(this.salt).update(ip).digest('hex').slice(0, 16); }
  current(now = Date.now()) {
    this.list = this.list.filter(r => now - r.at < this.c.ttlMin * 6e4);
    for (const id of this.votes.keys()) if (!this.list.some(r => r.id === id)) this.votes.delete(id);
    return this.list.filter(r=>r.yes>=2);
  }
  save() { try { mkdirSync(dirname(this.c.file), { recursive: true }); writeFileSync(this.c.file, JSON.stringify(this.list)); } catch (e) { console.log('[reports] not saved:', e.message); } }
  add(body, ip, now = Date.now()) {
    const { type, lat, lon } = body || {}, [w, s, e, n] = this.bbox;
    if (!this.c.types.includes(type) || !Number.isFinite(lat) || !Number.isFinite(lon) || lon < w || lon > e || lat < s || lat > n) return { status: 400, error: 'invalid report' };
    for (const [k, v] of this.hits) if (v.every(t => now - t > 6e5)) this.hits.delete(k);
    const k = this.who(ip), recent = (this.hits.get(k) || []).filter(t => now - t < 6e5);
    if (recent.length >= this.c.perIpPer10Min) return { status: 429, error: 'too many reports, try again later' };
    this.hits.set(k, [...recent, now]);
    this.current(now);
    const nearby=this.list.find(r=>r.type===type && Math.hypot((lat-r.lat)*111320,(lon-r.lon)*80400)<=500);
    if (nearby) {
      const voters=this.votes.get(nearby.id) || new Set();
      if (voters.has(k)) return {status:409,error:'already reported'};
      voters.add(k); this.votes.set(nearby.id,voters);
      nearby.yes++; this.save();
      return {status:201,report:nearby};
    }
    const r = { id: randomUUID(), type, lat: +lat.toFixed(5), lon: +lon.toFixed(5), at: now, yes: 1, no: 0 };
    this.list.push(r); this.votes.set(r.id, new Set([k])); this.save();
    return { status: 201, report: r };
  }
  vote(id, ok, ip) {
    const r = this.current().find(x => x.id === id), k = this.who(ip);
    if (!r) return { status: 404, error: 'report has expired' };
    if (!this.votes.has(id)) this.votes.set(id, new Set());
    if (this.votes.get(id).has(k)) return { status: 409, error: 'already voted' };
    this.votes.get(id).add(k);
    if (ok) r.yes++; else r.no++;
    if (r.no >= r.yes + 2) this.list = this.list.filter(x => x !== r);
    this.save();
    return { status: 200, report: r };
  }
}

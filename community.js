// Citizen community, photo check-ins, and urban safety engine.
// Backed by standard SQLite (node:sqlite) with a schema that runs unchanged on Cloudflare D1.
import { lifetimes, radius } from './public/report-rules.js';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCHEMA_PATH = join(fileURLToPath(new URL('.', import.meta.url)), 'db', 'schema.sql');
const SCHEMA_SQL = readFileSync(SCHEMA_PATH, 'utf8');

export const CATEGORIES = new Set(Object.keys(lifetimes));
export const SAFETY_CATEGORIES = new Set(['theft', 'bike_theft', 'harassment', 'unsafe_area']);
export const INTERACTION_KINDS = new Set(['confirm', 'clear', 'helpful', 'flag']);

const MAX_PHOTO_BYTES = 450 * 1024;
const ON_SITE_METERS = 300;
const TRUSTED_SCORE = 35;
const THROTTLED_SCORE = 2;

const sha256 = s => createHash('sha256').update(s).digest('hex');
const distM = (lat1, lon1, lat2, lon2) => Math.hypot((lon1 - lon2) * 80400, (lat1 - lat2) * 111320);

// bbox matches config.bbox: [west, south, east, north]
function inside(lat, lon, bbox) {
  return Number.isFinite(lat) && Number.isFinite(lon) && lon >= bbox[0] && lon <= bbox[2] && lat >= bbox[1] && lat <= bbox[3];
}

// Strip EXIF/XMP/IPTC/COM metadata from JPEG buffers without external dependencies.
export function stripJpegMetadata(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) return null;
    while (i < buf.length && buf[i] === 0xff) i++;
    if (i >= buf.length) break;
    const marker = buf[i++];
    if (marker === 0xd9) { out.push(Buffer.from([0xff, 0xd9])); break; }
    if (marker === 0xda) { out.push(Buffer.from([0xff, 0xda]), buf.subarray(i)); break; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { out.push(Buffer.from([0xff, marker])); continue; }
    if (i + 2 > buf.length) return null;
    const len = buf.readUInt16BE(i);
    if (len < 2 || i + len > buf.length) return null;
    const isMeta = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMeta) out.push(Buffer.from([0xff, marker]), buf.subarray(i, i + len));
    i += len;
  }
  return Buffer.concat(out);
}

// Strip EXIF and XMP chunks from WebP RIFF containers cleanly.
export function stripWebpMetadata(buf) {
  if (buf.length < 12 || buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WEBP') return null;
  const chunks = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const fourcc = buf.subarray(i, i + 4).toString('ascii');
    const size = buf.readUInt32LE(i + 4);
    const padded = size + (size % 2);
    if (i + 8 + size > buf.length) return null;
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') chunks.push(buf.subarray(i, Math.min(buf.length, i + 8 + padded)));
    i += 8 + padded;
  }
  if (!chunks.length) return null;
  const payload = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + payload.length, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, payload]);
}

// Validate data URL or base64 image, verify magic bytes, strip metadata, return clean buffer + ext + hash.
export function sanitizePhoto(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return { error: 'invalid image format' };
  const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!m) return { error: 'unsupported image type (use webp, jpeg or png)' };
  const kind = m[1];
  const raw = Buffer.from(m[2], 'base64');
  if (!raw.length || raw.length > MAX_PHOTO_BYTES) return { error: 'photo too large (max 450 KB)' };
  let clean = null;
  if (kind === 'webp') {
    clean = stripWebpMetadata(raw);
    if (!clean) return { error: 'corrupt webp image' };
  } else if (kind === 'jpeg') {
    clean = stripJpegMetadata(raw);
    if (!clean) return { error: 'corrupt jpeg image' };
  } else if (kind === 'png') {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (raw.length < 16 || !raw.subarray(0, 8).equals(sig)) return { error: 'corrupt png image' };
    clean = raw;
  }
  return { buffer: clean, ext: kind === 'jpeg' ? 'jpg' : kind, hash: sha256(clean) };
}

// SQLite cannot extend a CHECK constraint in place. Preserve child references
// and rebuild the indexes after dropping the old table, all in one transaction.
function upgradePosts(db) {
  const schema=db.prepare("SELECT sql FROM sqlite_master WHERE name='posts'").get().sql;
  if (schema.includes("'checkpoint'")) return;
  db.exec('PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON; BEGIN IMMEDIATE');
  try {
    db.exec('ALTER TABLE posts RENAME TO old_posts');
    db.exec(SCHEMA_SQL);
    db.exec('INSERT INTO posts SELECT * FROM old_posts; DROP TABLE old_posts');
    db.exec(SCHEMA_SQL);
    const cap=db.prepare('UPDATE posts SET expires_at=created_at+? WHERE category=? AND (expires_at IS NULL OR expires_at>created_at+?)');
    for (const [kind,m] of Object.entries(lifetimes)) cap.run(m*60000,kind,m*60000);
    db.exec("UPDATE posts SET status='pending' WHERE status='confirmed' AND confirms<2");
    if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Invalid community references');
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  finally { db.exec('PRAGMA legacy_alter_table=OFF; PRAGMA foreign_keys=ON'); }
}

export class Community {
  constructor({ dbPath, photosDir, bbox, secret = 'florence-local-dev' }) {
    this.bbox = bbox;
    this.secret = secret;
    this.photosDir = photosDir;
    this.limits = new Map(); // rate-limit buckets: key -> timestamps[]
    mkdirSync(dirname(dbPath), { recursive: true });
    mkdirSync(photosDir, { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA_SQL);
    upgradePosts(this.db);
  }

  close() {
    try { this.db.close(); } catch {}
  }

  actorHash(ip) {
    return sha256(`${this.secret}:ip:${ip || 'x'}`).slice(0, 24);
  }

  rateLimit(key, max, windowMs, now = Date.now()) {
    const arr = (this.limits.get(key) || []).filter(t => now - t < windowMs);
    if (arr.length >= max) { this.limits.set(key, arr); return false; }
    arr.push(now);
    this.limits.set(key, arr);
    return true;
  }

  // Reuse the existing user schema without collecting email or exposing a public identity.
  guestWrite(token, ip, write, now = Date.now()) {
    const current = this.getUserFromToken(token, now);
    if (current) return { result: write(current) };
    if (!this.rateLimit('guest:' + this.actorHash(ip), 30, 1800000, now))
      return { result: { status: 429, error: 'Troppe richieste. Riprova più tardi.' } };
    const id = randomUUID();
    const user = { id, nickname: 'Ospite', trust_score: 10, created_at: now };
    const fresh = randomBytes(24).toString('base64url');
    this.db.exec('BEGIN');
    try {
      this.db.prepare('INSERT INTO users (id,email_hash,nickname,trust_score,created_at) VALUES (?,?,?,?,?)')
        .run(id, 'guest:' + id, user.nickname, user.trust_score, now);
      const result = write(user);
      if (result.status !== 201) {
        this.db.exec('ROLLBACK');
        return { result };
      }
      this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
      this.db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)')
        .run(sha256(`${this.secret}:sess:${fresh}`), id, now + 30 * 86400000);
      this.db.exec('COMMIT');
      return { result, token: fresh };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  getUserFromToken(token, now = Date.now()) {
    if (!token || typeof token !== 'string' || token.length < 16) return null;
    const tokenHash = sha256(`${this.secret}:sess:${token}`);
    const row = this.db.prepare(`
      SELECT u.id, u.nickname, u.trust_score, u.created_at, s.expires_at
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND u.email_hash LIKE 'guest:%'
    `).get(tokenHash);
    if (!row || row.expires_at <= now) return null;
    return row;
  }

  createPost(body, user, ip, now = Date.now()) {
    if (!user) return { status: 401, error: 'missing author' };
    const category = String(body?.category || '');
    if (category === 'photo' || !CATEGORIES.has(category)) return { status: 400, error: 'invalid category' };
    const lat = Number(body?.lat), lon = Number(body?.lon);
    if (!inside(lat, lon, this.bbox)) return { status: 400, error: 'location outside Florence' };
    if (body.text!=null && typeof body.text!=='string') return {status:400,error:'Descrizione non valida.'};
    const text = String(body.text ?? '').replace(/\s+/g, ' ').trim();
    if (text.length > 320) return { status: 400, error: 'Usa al massimo 320 caratteri.' };

    const normalized=text.normalize('NFKC').toLowerCase();
    if (text && (/(?:https?:\/\/|www\.)/u.test(normalized) || new Set(normalized.match(/[\p{L}\p{N}]/gu)).size<Math.min(3,Array.from(normalized).length)))
      return {status:400,error:'Descrivi il problema senza link o caratteri ripetuti.'};

    const anchorKey = body?.anchorKey ? String(body.anchorKey).slice(0, 80) : null;
    const anchorLabel = body?.anchorLabel ? String(body.anchorLabel).replace(/\s+/g, ' ').trim().slice(0, 80) : null;

    // Rate limit: stricter for shadow-throttled accounts
    const throttled = user.trust_score <= THROTTLED_SCORE;
    if (throttled) {
      if (!this.rateLimit('post:u:' + user.id, 1, 24 * 3600 * 1000, now)) return { status: 429, error: 'posting temporarily limited' };
    } else {
      if (!this.rateLimit('post:u:' + user.id, 6, 30 * 60 * 1000, now)) return { status: 429, error: 'too many posts, please wait' };
      if (!this.rateLimit('post:ip:' + this.actorHash(ip), 12, 30 * 60 * 1000, now)) return { status: 429, error: 'too many posts from this network' };
    }

    const recent=text && this.db.prepare('SELECT text FROM posts WHERE user_id=? AND created_at>?').all(user.id,now-1800000);
    if (text && recent.some(p=>p.text.normalize('NFKC').toLowerCase()===normalized))
      return {status:409,error:'Hai già inviato questo testo negli ultimi 30 minuti.'};

    // Check on-site GPS proximity (reporter's exact GPS is NEVER stored)
    let onSite = 0;
    const uLat = Number(body?.userLat), uLon = Number(body?.userLon);
    if (Number.isFinite(uLat) && Number.isFinite(uLon) && inside(uLat, uLon, this.bbox)) {
      if (distM(lat, lon, uLat, uLon) <= ON_SITE_METERS) onSite = 1;
    }
    const cameraFresh = body?.cameraFresh === true ? 1 : 0;

    // Optional photo sanitization & duplicate-hash refusal
    let photoId = null, photoExt = null, photoHash = null, photoBuf = null;
    if (body?.photo) {
      const clean = sanitizePhoto(body.photo);
      if (clean.error) return { status: 400, error: clean.error };
      const dup = this.db.prepare('SELECT id FROM posts WHERE photo_hash = ? AND created_at > ?').get(clean.hash, now - 24 * 3600 * 1000);
      if (dup) return { status: 409, error: 'duplicate photo already posted recently' };
      photoId = randomUUID();
      photoExt = clean.ext;
      photoHash = clean.hash;
      photoBuf = clean.buffer;
    }

    // Match the nearest original point, never chain distant submissions.
    const candidates=this.db.prepare(`
      SELECT id, lat, lon FROM posts WHERE category=? AND status IN ('pending','confirmed')
      AND expires_at>? AND lat BETWEEN ? AND ?
    `).all(category,now,lat-0.005,lat+0.005);
    let match, nearest=radius;
    for (const p of candidates) {
      const distance=distM(lat,lon,p.lat,p.lon);
      if (distance<=nearest) { match=p; nearest=distance; }
    }
    if (match) {
      const vote=this.interact(match.id,'confirm',user,ip,now);
      if (vote.already) return { status:409, error:'Hai già segnalato questo evento o è stata usata la stessa rete.' };
      if (vote.status!==200) return vote;
      return {status:201,merged:true,post:vote.post.status==='confirmed'?vote.post:{status:'pending',expiresAt:vote.post.expiresAt}};
    }
    const initialStatus='pending';

    if (photoBuf) {
      const finalPath = join(this.photosDir, `${photoId}.${photoExt}`);
      const tmpPath = `${finalPath}.tmp-${process.pid}-${now}`;
      writeFileSync(tmpPath, photoBuf);
      renameSync(tmpPath, finalPath);
    }

    const id = randomUUID();
    const expiresAt = now + lifetimes[category]*60000;
    this.db.prepare(`
      INSERT INTO posts (id, user_id, category, anchor_key, anchor_label, lat, lon, text, photo_id, photo_ext, photo_hash, on_site, camera_fresh, status, confirms, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, user.id, category, anchorKey, anchorLabel, lat, lon, text, photoId, photoExt, photoHash, onSite, cameraFresh, initialStatus, now, expiresAt);

    // Record author's own confirmation so they cannot double-confirm their own post
    this.db.prepare('INSERT OR IGNORE INTO interactions (post_id, actor_key, kind, created_at) VALUES (?, ?, ?, ?)').run(id, `u:${user.id}`, 'confirm', now);
    this.db.prepare('INSERT OR IGNORE INTO interactions (post_id, actor_key, kind, created_at) VALUES (?, ?, ?, ?)').run(id, `ip:${this.actorHash(ip)}`, 'confirm', now);

    return { status: 201, post: this.getPost(id, now) };
  }

  getPost(id, now = Date.now()) {
    const row = this.db.prepare(`
      SELECT p.*, u.nickname AS author, u.trust_score AS author_trust
      FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.id = ?
    `).get(id);
    if (!row || row.status === 'hidden') return null;
    if (row.expires_at && row.expires_at <= now) return null;
    return this.formatPost(row);
  }

  formatPost(row) {
    return {
      id: row.id,
      category: row.category,
      isSafety: SAFETY_CATEGORIES.has(row.category),
      anchorKey: row.anchor_key,
      anchorLabel: row.anchor_label,
      lat: row.lat,
      lon: row.lon,
      text: row.text,
      photoUrl: row.photo_id ? `/api/community/photos/${row.photo_id}.${row.photo_ext}` : null,
      onSite: row.on_site === 1,
      cameraFresh: row.camera_fresh === 1,
      status: row.status,
      confirms: row.confirms,
      clears: row.clears,
      helpful: row.helpful,
      author: row.author,
      authorTrusted: row.author_trust >= TRUSTED_SCORE,
      createdAt: row.created_at,
      expiresAt: row.expires_at
    };
  }

  listPosts({ category, anchorKey, limit = 60, hours = null } = {}, now = Date.now()) {
    const conds = ["p.status='confirmed'", 'p.expires_at > ?' ];
    const params = [now];
    if (category && CATEGORIES.has(category)) { conds.push('p.category = ?'); params.push(category); }
    if (anchorKey) { conds.push('p.anchor_key = ?'); params.push(String(anchorKey)); }
    if (Number.isFinite(hours) && hours > 0) { conds.push('p.created_at >= ?'); params.push(now - hours * 3600 * 1000); }
    const lim = Math.min(120, Math.max(1, Number(limit) || 60));
    params.push(lim);
    const rows = this.db.prepare(`
      SELECT p.*, u.nickname AS author, u.trust_score AS author_trust,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.hidden = 0) AS comment_count
      FROM posts p JOIN users u ON u.id = p.user_id
      WHERE ${conds.join(' AND ')}
      ORDER BY p.created_at DESC
      LIMIT ?
    `).all(...params);
    return rows.map(r => ({ ...this.formatPost(r), commentCount: r.comment_count }));
  }

  // Only a summary survives in the public archive. A clear vote is recorded
  // for both session and network, so take its timestamp, not a count.
  reportHistory(now=Date.now()) {
    const since=now-7*86400000;
    return this.db.prepare(`
      WITH ended AS (
        SELECT category, confirms, created_at AS createdAt,
          CASE WHEN status='cleared' THEN 'cleared' ELSE 'expired' END AS reason,
          CASE WHEN status='cleared' THEN
            (SELECT MAX(created_at) FROM interactions WHERE post_id=p.id AND kind='clear')
          ELSE expires_at END AS endedAt
        FROM posts p WHERE confirms>=2 AND
          (status='cleared' OR (status='confirmed' AND expires_at<=?))
      )
      SELECT * FROM ended WHERE endedAt>? AND endedAt<=? ORDER BY endedAt DESC
    `).all(now,since,now);
  }

  isPublic(id,now=Date.now()) {
    return !!this.db.prepare("SELECT 1 FROM posts WHERE id=? AND status='confirmed' AND expires_at>?").get(id,now);
  }

  listComments(postId) {
    if (!this.isPublic(postId)) return [];
    const rows = this.db.prepare(`
      SELECT c.id, c.post_id, c.text, c.created_at, u.nickname AS author, u.trust_score AS author_trust
      FROM comments c JOIN users u ON u.id = c.user_id
      WHERE c.post_id = ? AND c.hidden = 0
      ORDER BY c.created_at ASC
      LIMIT 100
    `).all(postId);
    return rows.map(r => ({
      id: r.id,
      postId: r.post_id,
      text: r.text,
      author: r.author,
      authorTrusted: r.author_trust >= TRUSTED_SCORE,
      createdAt: r.created_at
    }));
  }

  addComment(postId, body, user, ip, now = Date.now()) {
    if (!user) return { status: 401, error: 'missing author' };
    const post = this.isPublic(postId,now);
    if (!post) return { status: 404, error: 'post not found' };
    const text = String(body?.text || '').replace(/\s+/g, ' ').trim();
    if (text.length < 2 || text.length > 240) return { status: 400, error: 'comment must be 2–240 characters' };
    if (!this.rateLimit('comment:ip:' + this.actorHash(ip), 40, 900000, now) || !this.rateLimit('comment:' + user.id, 15, 900000, now)) return { status: 429, error: 'too many comments' };
    const id = randomUUID();
    this.db.prepare('INSERT INTO comments (id, post_id, user_id, text, created_at) VALUES (?, ?, ?, ?, ?)').run(id, postId, user.id, text, now);
    return {
      status: 201,
      comment: { id, postId, text, author: user.nickname, authorTrusted: user.trust_score >= TRUSTED_SCORE, createdAt: now }
    };
  }

  // --- Interactions (free without login, deduplicated by user or IP hash) ---
  interact(postId, kind, user, ip, now = Date.now()) {
    if (!INTERACTION_KINDS.has(kind)) return { status: 400, error: 'invalid interaction' };
    const post = this.db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
    if (!post || !['pending','confirmed'].includes(post.status) || post.expires_at<=now) return { status: 404, error: 'post not found' };

    const actorKey = user ? `u:${user.id}` : `ip:${this.actorHash(ip)}`;
    const ipKey = `ip:${this.actorHash(ip)}`;
    const already = this.db.prepare('SELECT 1 FROM interactions WHERE post_id = ? AND kind = ? AND actor_key IN (?, ?)').get(postId, kind, actorKey, ipKey);
    if (already) return { status: 200, already: true, post: this.getPost(postId, now) };

    this.db.prepare('INSERT INTO interactions (post_id, actor_key, kind, created_at) VALUES (?, ?, ?, ?)').run(postId, actorKey, kind, now);
    if (user) {
      this.db.prepare('INSERT OR IGNORE INTO interactions (post_id, actor_key, kind, created_at) VALUES (?, ?, ?, ?)').run(postId, ipKey, kind, now);
    }

    let confirms = post.confirms, clears = post.clears, helpful = post.helpful, flags = post.flags;
    let status = post.status;
    let expiresAt = post.expires_at;

    if (kind === 'confirm') {
      confirms += 1;
      const authorRow = this.db.prepare('SELECT trust_score FROM users WHERE id = ?').get(post.user_id);
      const needed = (authorRow?.trust_score ?? 10) <= THROTTLED_SCORE ? 3 : 2;
      if (status === 'pending' && confirms >= needed) {
        status = 'confirmed';
        this.db.prepare('UPDATE users SET trust_score = MIN(100, trust_score + 5) WHERE id = ?').run(post.user_id);
      }
    } else if (kind === 'clear') {
      clears += 1;
      if (clears >= 2 && clears >= confirms) status = 'cleared';
    } else if (kind === 'helpful') {
      helpful += 1;
      if (helpful === 3) this.db.prepare('UPDATE users SET trust_score = MIN(100, trust_score + 2) WHERE id = ?').run(post.user_id);
    } else if (kind === 'flag') {
      flags += 1;
      if (flags >= 3) {
        status = 'hidden';
        this.db.prepare('UPDATE users SET trust_score = MAX(0, trust_score - 15) WHERE id = ?').run(post.user_id);
      }
    }

    this.db.prepare('UPDATE posts SET confirms = ?, clears = ?, helpful = ?, flags = ?, status = ?, expires_at = ? WHERE id = ?')
      .run(confirms, clears, helpful, flags, status, expiresAt, postId);

    return { status: 200, post: this.getPost(postId, now), hidden: status === 'hidden', cleared: status === 'cleared' };
  }

  // --- Aggregated Urban Safety Heatmap (~250 m cells, last 24 hours) ---
  // Never singles out an individual building/address; requires consensus before highlighting a zone.
  safetyGeoJSON(now = Date.now()) {
    const since = now - 86400 * 1000;
    const rows = this.db.prepare(`
      SELECT p.category, p.lat, p.lon, p.status, p.on_site, p.confirms, p.created_at, u.trust_score
      FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.category IN ('theft','bike_theft','harassment','unsafe_area')
        AND p.status='confirmed' AND p.expires_at>?
        AND p.created_at >= ?
    `).all(now,since);

    const cells = new Map();
    const dLat = 0.00225, dLon = 0.0031; // ~250 m x 250 m in Florence
    for (const r of rows) {
      const gx = Math.floor(r.lon / dLon), gy = Math.floor(r.lat / dLat);
      const key = `${gx}:${gy}`;
      if (!cells.has(key)) {
        cells.set(key, {
          lon: (gx + 0.5) * dLon,
          lat: (gy + 0.5) * dLat,
          confirmed: 0,
          pending: 0,
          score: 0,
          latest: 0,
          counts: { theft: 0, bike_theft: 0, harassment: 0, unsafe_area: 0 }
        });
      }
      const c = cells.get(key);
      const w = r.status === 'confirmed' ? (r.on_site ? 1.0 : 0.75) : (r.trust_score <= THROTTLED_SCORE ? 0 : 0.25);
      if (r.status === 'confirmed') c.confirmed++;
      else c.pending++;
      c.score += w;
      c.counts[r.category]++;
      if (r.created_at > c.latest) c.latest = r.created_at;
    }

    const features = [];
    for (const c of cells.values()) {
      // Anti-fake guard: an isolated single unconfirmed report does not create a safety hotspot on its own
      if (c.confirmed === 0 && c.pending < 2) continue;
      if (c.score <= 0) continue;
      const level = c.score >= 3 ? 'high' : c.score >= 1.5 ? 'medium' : 'low';
      features.push({
        type: 'Feature',
        properties: {
          confirmed: c.confirmed,
          pending: c.pending,
          score: Number(c.score.toFixed(2)),
          level,
          latest: c.latest,
          ...c.counts
        },
        geometry: { type: 'Point', coordinates: [Number(c.lon.toFixed(5)), Number(c.lat.toFixed(5))] }
      });
    }
    return {
      type: 'FeatureCollection',
      generatedAt: now,
      zones: features.length,
      totalConfirmed: features.reduce((s, f) => s + f.properties.confirmed, 0),
      features
    };
  }

  readPhoto(filename) {
    if (!/^[0-9a-f-]{36}\.(webp|jpg|png)$/.test(filename)) return null;
    if (!this.db.prepare("SELECT 1 FROM posts WHERE photo_id=? AND photo_ext=? AND status='confirmed' AND expires_at>?").get(...filename.split('.'),Date.now())) return null;
    const p = join(this.photosDir, filename);
    if (!existsSync(p)) return null;
    const ext = filename.split('.').at(-1);
    const mime = ext === 'webp' ? 'image/webp' : ext === 'jpg' ? 'image/jpeg' : 'image/png';
    return { buffer: readFileSync(p), mime };
  }
}

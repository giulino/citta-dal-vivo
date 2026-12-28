import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Community, stripJpegMetadata, stripWebpMetadata, sanitizePhoto } from '../community.js';
import { communityText, COMMUNITY_CATEGORIES } from '../public/community.js';
import { createApp } from '../server.js';
import { Reports } from '../reports.js';
import { config as baseConfig } from '../fixture-config.js';
import { Feeds } from '../feeds.js';

const BBOX = [11.05, 43.68, 11.5, 43.9];

function makeTinyJpegWithExif() {
  // Minimal valid JPEG: SOI + APP1(EXIF secret) + SOS + 2 bytes + EOI
  const secret = Buffer.from('Exif\0\0GPS_SECRET_EXIF_DATA', 'ascii');
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(secret.length + 2, 0);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xe1]), app1Len, secret,
    Buffer.from([0xff, 0xda, 0x00, 0x04, 0x01, 0x02, 0x11, 0x22, 0xff, 0xd9])
  ]);
}

function makeTinyWebpWithExif() {
  const vp8Data = Buffer.from([0x10, 0x20, 0x30, 0x40]);
  const vp8 = Buffer.alloc(8 + vp8Data.length);
  vp8.write('VP8 ', 0, 'ascii');
  vp8.writeUInt32LE(vp8Data.length, 4);
  vp8Data.copy(vp8, 8);

  const exifData = Buffer.from('SECRET_WEBP_EXIF', 'ascii');
  const exif = Buffer.alloc(8 + exifData.length);
  exif.write('EXIF', 0, 'ascii');
  exif.writeUInt32LE(exifData.length, 4);
  exifData.copy(exif, 8);

  const body = Buffer.concat([vp8, exif]);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

test('photo sanitizer strips JPEG/WebP EXIF metadata and refuses corrupt or oversized input', () => {
  const jpg = makeTinyJpegWithExif();
  assert.ok(jpg.includes(Buffer.from('GPS_SECRET_EXIF_DATA')));
  const strippedJpg = stripJpegMetadata(jpg);
  assert.ok(strippedJpg && strippedJpg[0] === 0xff && strippedJpg[1] === 0xd8);
  assert.equal(strippedJpg.includes(Buffer.from('GPS_SECRET_EXIF_DATA')), false);

  const webp = makeTinyWebpWithExif();
  assert.ok(webp.includes(Buffer.from('SECRET_WEBP_EXIF')));
  const strippedWebp = stripWebpMetadata(webp);
  assert.ok(strippedWebp && strippedWebp.subarray(8, 12).toString('ascii') === 'WEBP');
  assert.equal(strippedWebp.includes(Buffer.from('SECRET_WEBP_EXIF')), false);
  assert.equal(strippedWebp.readUInt32LE(4), strippedWebp.length - 8);

  const ok = sanitizePhoto(`data:image/jpeg;base64,${jpg.toString('base64')}`);
  assert.equal(ok.error, undefined);
  assert.equal(ok.ext, 'jpg');
  assert.equal(ok.buffer.includes(Buffer.from('GPS_SECRET_EXIF_DATA')), false);

  assert.ok(sanitizePhoto('data:image/svg+xml;base64,PHN2Zz4=').error);
  assert.ok(sanitizePhoto('data:image/jpeg;base64,bm90YWpwZWc=').error);
  assert.ok(sanitizePhoto('not-a-data-url').error);
});

test('guest sessions, anti-fake consensus, trust score, auto-hide and safety heatmap rules', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fl-comm-'));
  const comm = new Community({ dbPath: join(dir, 'comm.sqlite'), photosDir: join(dir, 'photos'), bbox: BBOX });
  try {
    const ver = comm.guestWrite(null, '1.1.1.1', () => ({status:201}));
    const user = comm.getUserFromToken(ver.token);
    assert.equal(user.nickname, 'Ospite');
    assert.equal(user.trust_score, 10);
    assert.equal(comm.getUserFromToken(ver.token, Date.now()+31*86400000), null);
    assert.equal(comm.getUserFromToken('invalid'), null);

    // 2. Unauthenticated publish is refused
    assert.equal(comm.createPost({ category: 'theft', lat: 43.776, lon: 11.248, text: 'Pickpocket near SMN tram stop' }, null, '1.1.1.1').status, 401);

    // 3. Single safety report starts pending and does NOT create a hotspot alone
    const p1 = comm.createPost({
      category: 'theft', lat: 43.776, lon: 11.248,
      text: 'Pickpocket spotted at Santa Maria Novella tram platform',
      userLat: 43.7762, userLon: 11.2481 // ~25m away -> on-site
    }, user, '1.1.1.1');
    assert.equal(p1.status, 201);
    assert.equal(p1.post.status, 'pending');
    assert.equal(p1.post.onSite, true);
    assert.equal(comm.safetyGeoJSON().zones, 0, 'isolated unconfirmed report must not trigger a safety zone');

    // Author cannot double-confirm their own post
    const selfConfirm = comm.interact(p1.post.id, 'confirm', user, '1.1.1.1');
    assert.equal(selfConfirm.already, true);
    assert.equal(selfConfirm.post.status, 'pending');

    // Independent anonymous visitor confirms -> becomes confirmed, trust score rises, safety zone appears
    const c2 = comm.interact(p1.post.id, 'confirm', null, '2.2.2.2');
    assert.equal(c2.status, 200);
    assert.equal(c2.post.status, 'confirmed');
    assert.equal(c2.post.confirms, 2);
    assert.equal(comm.getUserFromToken(ver.token).trust_score, 15);
    const safety = comm.safetyGeoJSON();
    assert.equal(safety.zones, 1);
    assert.equal(safety.features[0].properties.theft, 1);
    assert.equal(safety.features[0].properties.confirmed, 1);

    // 4. Duplicate photo hash is rejected within 24h
    const jpgDataUrl = `data:image/jpeg;base64,${makeTinyJpegWithExif().toString('base64')}`;
    const photoPost = comm.createPost({
      category: 'roadwork', lat: 43.782, lon: 11.258,
      text: 'Tram 3.2.1 works blocking right lane near Piazza Libertà',
      photo: jpgDataUrl, userLat: 43.782, userLon: 11.258
    }, user, '1.1.1.1');
    assert.equal(photoPost.status, 201);
    assert.ok(photoPost.post.photoUrl);
    const dupPost = comm.createPost({
      category: 'roadwork', lat: 43.782, lon: 11.258,
      text: 'Duplicate recycled photo attempt',
      photo: jpgDataUrl
    }, user, '1.1.1.1');
    assert.equal(dupPost.status, 409);

    // 5. Three independent flags auto-hide post and reduce author trust score
    assert.equal(comm.interact(p1.post.id, 'flag', null, '3.3.3.3').hidden, false);
    assert.equal(comm.interact(p1.post.id, 'flag', null, '4.4.4.4').hidden, false);
    const f3 = comm.interact(p1.post.id, 'flag', null, '5.5.5.5');
    assert.equal(f3.hidden, true);
    assert.equal(comm.getPost(p1.post.id), null);
    assert.equal(comm.getUserFromToken(ver.token).trust_score, 0);
    assert.equal(comm.safetyGeoJSON().zones, 0);
  } finally {
    comm.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('community HTTP endpoints work end-to-end with session cookie, photo serving and comments', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fl-comm-http-'));
  const cfg = { ...baseConfig, cacheDir: dir, reports: { ...baseConfig.reports, file: join(dir, 'reports.json') } };
  const feeds = new Feeds(cfg);
  const reports = new Reports(cfg.reports, cfg.bbox);
  const community=new Community({dbPath:join(dir,'community.sqlite'),photosDir:join(dir,'photos'),bbox:BBOX});
  const server = createApp(feeds, reports,community);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const action of ['request','verify']) {
      const retired = await fetch(base + '/api/auth/' + action, {method:'POST'});
      assert.equal(retired.status,404);
    }
    const bad = await fetch(base + '/api/community/posts', {method:'POST',body:'{}'});
    assert.equal(bad.status,400);
    assert.equal(bad.headers.get('set-cookie'),null);

    const retiredPhoto = await fetch(base + '/api/community/posts', {
      method:'POST', body:JSON.stringify({category:'photo',lat:43.77,lon:11.25,text:'old category'})
    });
    assert.equal(retiredPhoto.status,400);
    assert.equal(retiredPhoto.headers.get('set-cookie'),null);

    const blank=await fetch(base+'/api/community/posts',{method:'POST',body:JSON.stringify({
      category:'roadwork',lat:43.77,lon:11.25
    })});
    assert.equal(blank.status,201);
    assert.equal((await blank.json()).post.text,'');
    assert.deepEqual(await fetch(base+'/api/community/history').then(r=>r.json()),{posts:[]});

    // Create post with photo
    const jpgDataUrl = `data:image/jpeg;base64,${makeTinyJpegWithExif().toString('base64')}`;
    const pRes = await fetch(`${base}/api/community/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'tip', lat: 43.79289, lon: 11.23076,
        anchorKey: 'campus:unifi-novoli', anchorLabel: 'UniFi · Polo di Novoli',
        text:'  ',
        photo: jpgDataUrl
      })
    });
    assert.equal(pRes.status, 201);
    const cookie = pRes.headers.get('set-cookie').split(';')[0];
    assert.match(cookie,/^fl_guest=.+/);
    const { post } = await pRes.json();
    assert.equal(post.author,'Ospite');
    assert.ok(post.photoUrl);

    const feed=async()=> (await fetch(base+'/api/community/posts').then(r=>r.json())).posts;
    assert.deepEqual(await feed(),[]);
    assert.equal((await fetch(base+post.photoUrl)).status,404);
    assert.equal((await fetch(base+'/api/community/posts/'+post.id+'/interact',{method:'POST',body:'{"kind":"confirm"}'})).status,404);
    const other=community.guestWrite(null,'test-second',u=>community.createPost({
      category:'tip',lat:post.lat,lon:post.lon,text:'Confermo qui'
    },u,'test-second'));
    assert.equal(other.result.merged,true);
    assert.deepEqual((await feed()).map(p=>p.id),[post.id]);

    // Fetch served photo and confirm EXIF secret was stripped
    const imgRes = await fetch(`${base}${post.photoUrl}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/jpeg');
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    assert.equal(imgBuf.includes(Buffer.from('GPS_SECRET_EXIF_DATA')), false);

    // Add comment and read back
    const cRes = await fetch(`${base}/api/community/posts/${post.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ text: 'There are free racks behind D4!' })
    });
    assert.equal(cRes.status, 201);
    assert.equal(cRes.headers.get('set-cookie'), null);
    const { comments } = await fetch(`${base}/api/community/posts/${post.id}/comments`).then(r => r.json());
    assert.equal(comments.length, 1);
    assert.equal(comments[0].author, 'Ospite');
    const guestComment = await fetch(`${base}/api/community/posts/${post.id}/comments`, {
      method:'POST', body:JSON.stringify({text:'Anche qui'})
    });
    assert.equal(guestComment.status,201);
    assert.ok(guestComment.headers.get('set-cookie').startsWith('fl_guest='));
    assert.notEqual(guestComment.headers.get('set-cookie').split(';')[0],cookie);
  } finally {
    await new Promise(r => server.close(r));
    community.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('communityText keeps EN and IT copy in complete parity for all categories', () => {
  const enKeys = Object.keys(communityText.en).sort();
  const itKeys = Object.keys(communityText.it).sort();
  assert.deepEqual(enKeys, itKeys);
  for (const c of COMMUNITY_CATEGORIES) {
    assert.ok(communityText.en.categories[c.id], `missing EN category ${c.id}`);
    assert.ok(communityText.it.categories[c.id], `missing IT category ${c.id}`);
  }
});

test('independent reports merge by category and distance, without extending their lifetime',()=>{
  const dir=mkdtempSync(join(tmpdir(),'fl-merge-'));
  const cfg={dbPath:join(dir,'comm.sqlite'),photosDir:join(dir,'photos'),bbox:BBOX};
  let comm=new Community(cfg);
  const now=Date.now();
  const send=(ip,meters,token=null,category='checkpoint',time=now)=>{
    const body={category,lat:43.776+meters/111320,lon:11.248,text:'Evento segnalato '+ip};
    return comm.guestWrite(token,ip,u=>comm.createPost(body,u,ip,time),time);
  };
  try {
    const first=send('a',0);
    assert.equal(first.result.post.status,'pending');
    comm.close();comm=new Community(cfg);
    assert.equal(send('a',5).result.status,409);
    assert.equal(send('b',5,first.token).result.status,409);
    assert.equal(send('c',501).result.merged,undefined);
    assert.equal(send('d',5,null,'roadwork').result.post.status,'pending');
    assert.deepEqual(comm.listPosts(),[]);
    const second=send('e',-499,null,'checkpoint',now+60000);
    assert.equal(second.result.post.id,first.result.post.id);
    assert.equal(second.result.post.confirms,2);
    const end=now+1800000;
    assert.equal(second.result.post.expiresAt,end);
    assert.equal(comm.listPosts({},end-1).length,1);
    assert.equal(comm.listPosts({},end).length,0);
    assert.equal(comm.interact(second.result.post.id,'confirm',null,'f',end).status,404);
    assert.equal(send('g',0,null,'checkpoint',end).result.post.status,'pending');
  } finally { comm.close();rmSync(dir,{recursive:true,force:true}); }
});

test('reject link spam, repeated symbols and copied text while accepting accented descriptions',()=>{
  const dir=mkdtempSync(join(tmpdir(),'fl-spam-'));
  const c=new Community({dbPath:join(dir,'comm.sqlite'),photosDir:join(dir,'photos'),bbox:BBOX});
  const send=(text,token,lat=43.77)=>c.guestWrite(token,'a',u=>c.createPost({category:'roadwork',lat,lon:11.25,text},u,'a'));
  try {
    for (const text of ['👀👀👀','aaaaaaaaaa','www.example.com','Visita HTTPS://example.com']) assert.equal(send(text).result.status,400);
    const valid=send('È chiusa via Roma');
    assert.equal(valid.result.status,201);
    assert.equal(send('è  CHIUSA VIA ROMA',valid.token,43.79).result.status,409);
  } finally {c.close();rmSync(dir,{recursive:true,force:true});}
});

test('upgrading the old category constraint preserves existing confirmations and references',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {readFileSync}=await import('node:fs');
  const dir=mkdtempSync(join(tmpdir(),'fl-upgrade-'));
  const cfg={dbPath:join(dir,'comm.sqlite'),photosDir:join(dir,'photos'),bbox:BBOX};
  const old=new DatabaseSync(cfg.dbPath),now=Date.now();
  old.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8').replace("'checkpoint',",''));
  old.prepare("INSERT INTO users VALUES ('u','guest:u','Ospite',10,?)").run(now);
  old.prepare("INSERT INTO posts(id,user_id,category,lat,lon,text,created_at) VALUES ('x','u','tip',43.77,11.25,'Vecchio consiglio',?)").run(now);
  old.prepare("INSERT INTO interactions VALUES ('x','u:u','confirm',?)").run(now);
  old.close();
  const c=new Community(cfg);
  try {
    assert.equal(c.getPost('x').expiresAt,now+7*86400000);
    assert.equal(c.interact('x','confirm',{id:'u'},'a').already,true);
    assert.equal(c.db.prepare('PRAGMA foreign_key_check').get(),undefined);
    assert.equal(c.createPost({category:'checkpoint',lat:43.77,lon:11.25,text:'Controllo in corso'},{id:'u',trust_score:10},'a').status,201);
  } finally {c.close();rmSync(dir,{recursive:true,force:true});}
});

test('blank descriptions skip only the text check, history includes only closed public summaries for seven days',()=>{
  const dir=mkdtempSync(join(tmpdir(),'fl-history-'));
  const c=new Community({dbPath:join(dir,'comm.sqlite'),photosDir:join(dir,'photos'),bbox:BBOX});
  const now=Date.now();
  const send=(ip,category,token=null,text='')=>c.guestWrite(token,ip,u=>c.createPost({
    category,lat:43.77,lon:11.25,text
  },u,ip,now),now);
  try {
    assert.equal(send('a','roadwork',null,{}).result.status,400);
    const first=send('a','checkpoint');
    assert.equal(send('a','checkpoint',first.token).result.status,409);
    const second=send('a','tip',first.token,'   ');
    assert.equal(second.result.status,201);
    assert.equal(send('a','roadwork',first.token).result.status,201);
    assert.equal(send('b','checkpoint').result.post.status,'confirmed');
    assert.equal(send('b','tip').result.post.status,'confirmed');
    assert.deepEqual(c.reportHistory(now),[]);
    const id=second.result.post.id;
    c.interact(id,'clear',null,'c',now+1000);
    c.interact(id,'clear',null,'d',now+2000);
    const expires=now+1800000;
    assert.deepEqual(c.reportHistory(expires).map(row=>({...row})),[
      {category:'checkpoint',createdAt:now,endedAt:expires,reason:'expired',confirms:2},
      {category:'tip',createdAt:now,endedAt:now+2000,reason:'cleared',confirms:2}
    ]);
    assert.deepEqual(c.reportHistory(expires+7*86400000),[]);
  } finally {c.close();rmSync(dir,{recursive:true,force:true});}
});

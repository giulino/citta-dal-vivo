import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parkingSnapshot, PredictionChecks } from '../observations.js';
import { cameras, cameraUrl, satelliteLayer } from '../public/city-layers.js';

const now = Date.parse('2026-12-23T23:05:00Z')/1000;
const bbox = [11,43,12,44];
function lot(id, free=0, stamp='23-12-2026 23:59') {
  return {geometry:{type:'Point',coordinates:[11.25,43.77]},
    properties:{id,nome:'Garage',posti_liberi:free,posti_disponibili:100,aggiornamento:stamp}};
}
test('parking respects Rome midnight, true zero, freshness, and capacity conflicts',()=>{
  const {lots,rejected} = parkingSnapshot({features:[
    lot(1), lot(2,100), lot(3,101), lot(4,-1), lot(5,null),
    lot(6,20,'23-12-2026 23:49'),lot(7,20,'24-12-2026 00:06'),lot(1),{},lot(9,'4')
  ]},bbox,now);
  assert.equal(rejected,2);
  assert.deepEqual(lots.map(x=>x.free),[0,100,null,null,null,null,null,null]);
  assert.equal(lots[0].at,now-360);
  assert.equal(lots[2].issue,'inconsistent');
  assert.equal(lots[5].issue,'stale');
  assert.throws(()=>parkingSnapshot({features:[]},bbox,now));
  assert.throws(()=>parkingSnapshot({features:[{}]},bbox,now));
});
test('summer parking timestamps use Rome daylight saving time',()=>{
  const stamp=Date.parse('2026-07-01T12:30:00Z')/1000;
  const d=parkingSnapshot({features:[lot(1,4,'01-07-2026 14:30')]},bbox,stamp);
  assert.equal(d.lots[0].at,stamp);
});

const temp = () => mkdtemp(join(tmpdir(),'florence-accuracy-'));
const gps = (at,trip='private-trip') => new Map([['a',{id:'a',trip,date:'20261223',lon:11.25,lat:43.77,at}]]);
const prediction = {id:'bus:a',source:'predicted',at:now-150,lon:11.253,lat:43.77};
test('late arriving fixes score only earlier estimates and persist no identifiers or coordinates',async()=>{
  const dir=await temp(), tracker=new PredictionChecks(dir);
  await tracker.load();
  const old = gps(prediction.at);
  await tracker.observe([prediction],old,now);
  await tracker.observe([{...prediction,lon:11.27}],old,now+15);
  const fresh = gps(now+10);
  fresh.get('a').rawLon=prediction.lon;
  await tracker.observe([],fresh,now+45);
  await tracker.observe([],fresh,now+60);
  const rows=JSON.parse(await readFile(tracker.file,'utf8'));
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].slice(3),["",0,null]);
  assert.equal(rows[0][1],0);
  assert.ok(rows[0][2]>230 && rows[0][2]<250);
  const restored=new PredictionChecks(dir);
  await restored.load();
  assert.deepEqual(restored.summary(now+70),{count:1});
  assert.deepEqual(restored.summary(now+8*86400),{count:0});
  await writeFile(tracker.file,'[[1,-1,3]]');
  await assert.rejects(restored.load(),/Invalid/);
});
test('unmatched, late, and rider-calibrated forecasts cannot contribute scores',async()=>{
  for (const [source,gap,trip] of [['crowd',10],['predicted',21],['predicted',10,'other'],['gps',5]]) {
    const tracker=new PredictionChecks(await temp());
    await tracker.observe([{...prediction,source}],gps(prediction.at),now);
    await tracker.observe([],gps(now+gap,trip),now+30);
    assert.equal(tracker.errors.length,0);
  }
});
test('camera destinations are limited to known landmarks',()=>{
  for (const label of cameras.keys()) for (const lang of ['en','it']) {
    const url=new URL(cameraUrl(label,lang));
    assert.equal(url.origin,'https://www.skylinewebcams.com');
    assert.ok(url.pathname.startsWith('/'+lang+'/webcam/italia/toscana/firenze/'));
  }
  assert.equal(cameraUrl('unknown','it'),undefined);
});
test('satellite is opt-in and restores the street map on provider errors',()=>{
  let onError, failures=0;
  const sources = new Map(), visible = new Map();
  const map={on:(_,handler)=>onError=handler,getSource:id=>sources.get(id),addSource:(id,s)=>sources.set(id,s),
    addLayer:()=>{},getLayer:()=>true,setLayoutProperty:(id,k,v)=>visible.set(id,v),getZoom:()=>14,easeTo:()=>{}};
  const layer=satelliteLayer(map,()=>failures++);
  assert.equal(sources.size,0);
  layer.set(true);
  assert.equal(visible.get('buildings'),'none');
  onError({sourceId:'other'});
  assert.equal(layer.active(),true);
  onError({sourceId:'sentinel-2025'});
  assert.equal(layer.active(),false);
  assert.equal(visible.get('buildings'),'visible');
  assert.equal(failures,1);
});

test('accuracy display waits for 100 recent matches and pairs medians over the same records',async()=>{
  const tracker = new PredictionChecks(await temp());
  tracker.errors = Array.from({length:99},()=>[now,100,600]);
  tracker.errors.push([now-8*86400,1,1]);
  assert.deepEqual(tracker.summary(now),{count:99});
  tracker.errors.push([now,200,500]);
  assert.deepEqual(tracker.summary(now),{count:100,median:100,baseline:600,last:now});
});

test('line and Rome time refer to prediction, not arrival, with an independent paired fallback',async()=>{
  const dir=await temp(), c=new PredictionChecks(dir);
  const before=Date.parse('2026-06-19T21:59:55Z')/1000;
  const v={...prediction,line:'14',at:before-100};
  await c.observe([v],gps(v.at),before,new Map([[v.id,[11.251,43.77]]]));
  const update=gps(before+12);
  update.get('a').rawLon=v.lon;
  await c.observe([],update,before+80);
  const loaded=new PredictionChecks(dir);
  await loaded.load();
  const row=loaded.errors[0];
  assert.equal(row[1],0);
  assert.equal(row[3],'14');
  assert.equal(row[4],7);
  assert.ok(row[5]>150 && row[5]<170);
  assert.ok(row[5]<row[2]);
  assert.ok(!(await readFile(c.file,'utf8')).includes('private-trip'));
  assert.equal(loaded.breakdown(before+80).groups.find(g=>g.line==='14' && g.slot===7).kalman.count,1);
});

test('accuracy groups exclude legacy and stale rows and compare identical pairs only',async()=>{
  const c=new PredictionChecks(await temp());
  c.errors=[[now,2,3],[now-604800,10,4,'14',0,5],[now+1,10,4,'14',0,5]];
  for(let i=0;i<30;i++) c.errors.push([now-i%3,i,100,'14',0,14]);
  c.errors.push([now,500,800,'14',0,null],[now,3,1,'14',1,null],[now,3,1,'17',0,0]);
  const d=c.breakdown(now), group=d.groups.find(g=>g.line==='14' && g.slot===0);
  assert.equal(d.legacy,1);
  assert.equal(group.model.count,31);
  assert.deepEqual(group.kalman,{count:30,batches:3,median:14.5,baseline:14,p90:26,better:14,tied:1,worse:15});
  assert.equal(d.groups.find(g=>g.line==='17').model.median,undefined);
  c.errors=Array.from({length:100},()=>[now,1,2,'1',1,0]);
  assert.deepEqual(c.breakdown(now).groups[0].model,{count:100,batches:1});
});

import {accuracyText} from '../public/accuracy.js';
test('accuracy translations agree and invalid breakdown fields cannot load',async()=>{
  assert.deepEqual(Object.keys(accuracyText.it).sort(),Object.keys(accuracyText.en).sort());
  const c=new PredictionChecks(await temp());
  for(const tail of [['14',8,null],['14',0,-2],[{},0,1],['14',1]]) {
    await writeFile(c.file,JSON.stringify([[now,10,10,...tail]]));
    await assert.rejects(c.load(),/Invalid prediction history/);
  }
});

test('motion selection is line and slot specific and expires or rolls back on regression',async()=>{
  const checks=new PredictionChecks(await temp());
  const rows=Array.from({length:30},(_,i)=>[now-300+i*10,100,120,'14',0,null,100,75,false]);
  checks.errors=rows;
  assert.equal(checks.useMotion('14',now),true);
  assert.equal(checks.useMotion('15',now),false);
  assert.equal(checks.useMotion('14',now+3*3600),false);
  assert.equal(checks.useMotion('14',now+7*86400),false);
  assert.equal(checks.useMotion('14',now-60),false);
  for (const changed of [
    rows.slice(1), rows.map(r=>[now-1,...r.slice(1)]),
    rows.map(r=>[...r.slice(0,7),95,false]),
    rows.map((r,i)=>i<4?[...r.slice(0,7),300,false]:r),
    rows.map((r,i)=>i>=28?[...r.slice(0,7),200,false]:r)
  ]) {
    checks.errors=changed;
    assert.equal(checks.useMotion('14',now),false);
  }
});

test('paired trial errors keep the same columns after activation and survive restart',async()=>{
  const dir=await temp(), c=new PredictionChecks(dir);
  const base={...prediction,line:'14'};
  for (const used of [false,true]) {
    const start=now+(used?120:0), first=gps(start-80);
    const other=used?[11.25,43.77]:[11.253,43.77];
    const v={...base,at:start-80,lon:used?11.253:11.25};
    await c.observe([v],first,start,new Map(),new Map([[v.id,{used,other}]]));
    const fresh=gps(start+10);
    fresh.get('a').rawLon=11.253;
    await c.observe([],fresh,start+20);
  }
  const saved=new PredictionChecks(dir);
  await saved.load();
  assert.equal(saved.errors.length,2);
  for (const row of saved.errors) {
    assert.ok(row[6]>230);
    assert.equal(row[7],0);
    assert.equal(row[1],row[row[8]?7:6]);
  }
  assert.equal(saved.breakdown(now+200).groups[0].motion.count,2);
  await writeFile(saved.file,JSON.stringify([[now,0,50,'14',0,null,80,0,false]]));
  await assert.rejects(saved.load(),/Invalid/);
});

test('distance counters use the displayed estimate and include boundaries correctly',async()=>{
  const c=new PredictionChecks(await temp());
  c.errors=[[now,100,200,'14',0,null,999,100,true],[now,101,0,'14',0,null],
    [now,1000,0,'14',0,null],[now,1001,0,'14',0,null],[now,3000,0,'15',1,null],
    [now,5000,0],[now-700000,3000,0,'14',0,null]];
  const group=c.breakdown(now).groups.find(g=>g.line==='14' && g.slot===0);
  assert.equal(group.model.count,4);
  assert.equal(group.within100,1);
  assert.equal(group.over1000,1);
});

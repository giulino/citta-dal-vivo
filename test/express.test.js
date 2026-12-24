import test from 'node:test';
import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import {config} from '../fixture-config.js';
import {Feeds,originDeparture} from '../feeds.js';
import {loadBusTimetable,openBusTimetable,serviceDay,predictDetail} from '../gtfs.js';
import {PredictionChecks} from '../observations.js';

async function timetable(times) {
  const z=new AdmZip();
  for(const [name,text] of Object.entries({
    routes:'route_id,route_short_name\nR,R1',
    trips:'trip_id,route_id,shape_id,trip_headsign\nT,R,P,Prato',
    stops:'stop_id,stop_name,stop_lon,stop_lat\nA,Origin,11.21,43.8\nB,Next,11.06,43.8',
    shapes:'shape_id,shape_pt_sequence,shape_pt_lon,shape_pt_lat\nP,0,11.21,43.8\nP,1,11.06,43.8',
    stop_times:'trip_id,stop_sequence,stop_id,departure_time,arrival_time,shape_dist_traveled\n'+times
  })) z.addFile(name+'.txt',Buffer.from(text+'\n'));
  return openBusTimetable(await loadBusTimetable(z.toBuffer(),config.bbox));
}
const start=Date.parse('2026-12-23T23:25:00+01:00')/1000;
const day=serviceDay(start*1000);
const v={id:'sample',trip:'T',route:'R',date:day.date,lon:11.21,lat:43.8,at:start-180,d:0,shape:'P'};

test('origin uses the earliest sequence including overnight services and rejects invalid first calls',async()=>{
  const data=await timetable('T,5,B,25:02:00\nT,2,A,24:12:00');
  const trip=data.trips.get('T');
  const at=day.start+24*3600+720;
  assert.deepEqual(originDeparture({...v,at:at-120},trip,data,null,[day]),{time:at,live:false});
  for(const bad of ['T,1,A,23:65:00','T,1,A,','T,1,A,12:25:00extra','T,1,A,23:25:00\nT,1,B,23:25:00','T,,A,23:25:00']){
    const d=await timetable(bad+'\nT,2,B,23:45:00');
    assert.equal(d.trips.get('T').origin,null);
  }
});

test('origin requires matching route, day, GPS and stop, and respects live departures',async()=>{
  const d=await timetable('T,1,A,23:25:00');
  const origin=(changes,call)=>originDeparture({...v,...changes},d.trips.get('T'),d,call?{stops:[call]}:null,[day]);
  for(const changes of [{date:'20261222'},{d:120},{route:'different'},{rawLon:11.212},{at:start+1}])
    assert.equal(origin(changes),null);
  assert.equal(origin({},{stop:'A',seq:1,skipped:true}),null);
  assert.deepEqual(origin({},{stop:'A',seq:1,depTime:start+120}),{time:start+120,live:true});
  assert.deepEqual(origin({},{stop:'A',seq:9,depTime:start+120}),{time:start,live:false});
});

test('a stale origin fix cannot send a bus onto a 12 km leg before departure',async()=>{
  const f=new Feeds(config,()=>{});
  f.bus.data=await timetable('T,1,A,23:25:00\nT,2,B,23:43:00');
  f.bus.list.set(v.id,v);
  f.bus.delays={at:start-150,map:new Map([['T|'+day.date,{stops:[{stop:'B',arrTime:start+1080}]}]])};
  const held=f.vehicles(start-10)[0];
  assert.equal(held.d,0);
  assert.equal(held.originAt,start);
  assert.equal(held.originLive,false);
  const moving=f.vehicles(start+60)[0];
  assert.equal(moving.longLeg,true);
  assert.ok(moving.d>0 && moving.d<=35*60);
  assert.equal(moving.at,v.at);
  assert.equal(moving.within,undefined);
});

test('long legs constrain both ends and zero-time jumps are refused',()=>{
  const path={cum:[0,12000],points:[[11.21,43.8],[11.06,43.8]]};
  const calls=[{arr:1100,at:path.points[1]}];
  const predict=(now,d)=>predictDetail(path,0,100,calls,now,{profile:()=>({atTimeFrac:()=>d})});
  assert.equal(predict(110,10000).d,350);
  assert.equal(predict(1090,0).d,11650);
  assert.equal(predictDetail(path,0,100,[{arr:150,at:path.points[0]},{arr:150,at:path.points[1]}],180).d,0);
});

test('tagged GPS matches survive restart without assigning old errors to long legs',async()=>{
  const c=new PredictionChecks(config.cacheDir);
  c.errors=[[start-50,5000,60,'R1',7,null]];
  const fix=at=>new Map([[v.id,{...v,at}]]);
  for (const i of [0,1]) {
    const now=start+i*300;
    const bus={id:'bus:sample',source:'predicted',line:'R1',at:now-90,lon:i?11.19:11.21,lat:43.8,
      originAt:i?undefined:start+50,longLeg:Boolean(i)};
    await c.observe([bus],fix(bus.at),now,new Map(),i?new Map([[bus.id,{other:[11.2,43.8],used:false}]]):new Map());
    await c.observe([],fix(now+10),now+15);
  }
  const copy=new PredictionChecks(config.cacheDir);
  await copy.load();
  const g=copy.breakdown(start+350).groups[0];
  assert.deepEqual(g.origins,{count:1,over1000:0});
  assert.deepEqual(g.longLegs,{count:1,over1000:1});
  assert.equal(g.motion.count,1);
  assert.equal(g.over1000,2);
});

const longTimes='T,2,B,23:43:00,23:43:00,12000\nT,1,A,23:25:00,23:25:00,0';
test('long legs validate geometry, times and sequence even after midnight',async()=>{
  const legs=async times=>(await timetable(times)).trips.get('T').express;
  assert.deepEqual(await legs(longTimes.replaceAll('23:', '24:')),[[0,12000,87900,88980]]);
  for (const times of [longTimes.replace('12000','9000'),longTimes.replace('12000',''),
    longTimes.replaceAll('23:43','23:26'),longTimes.replace('T,2','T,1'),longTimes.replace('12000','12')])
    assert.ok(!(await legs(times))?.length);
});

test('long leg trial compares the same GPS, caps advancement and defers to live calls',async()=>{
  const f=new Feeds(config,()=>{});
  f.bus.data=await timetable(longTimes);
  const fix={...v,at:start};
  f.bus.list.set(v.id,fix);
  const trial=new Map();
  const now=start+300;
  const bus=f.vehicles(now,new Map(),trial)[0];
  assert.equal(bus.expressUsed,undefined);
  assert.equal(trial.get(bus.id).used,false);
  assert.ok(trial.get(bus.id).other[0]<11.18);
  await f.checks.observe([bus],f.bus.list,now,new Map(),trial);
  await f.checks.observe([],new Map([[v.id,{...fix,at:now+5,lon:11.17}]]),now+15);
  const copy=new PredictionChecks(config.cacheDir);
  await copy.load();
  const g=copy.breakdown(now+20).groups[0];
  assert.equal(g.express.count,1);
  assert.equal(g.motion.count,0);
  assert.equal(g.longLegs.count,1);
  f.checks.useExpress=()=>true;
  const enabled=f.vehicles(now)[0];
  assert.ok(Math.abs(enabled.d-3333)<1);
  assert.equal(enabled.expressUsed,true);
  for(const change of [{date:''},{route:'other'},{offRoute:true}]) {
    f.bus.list.set(v.id,{...fix,...change});
    assert.equal(f.vehicles(now)[0].expressUsed,undefined);
  }
  f.bus.list.set(v.id,{...fix,d:11000,at:start+990});
  assert.equal(f.vehicles(start+1300)[0].d,12000);
  f.bus.list.set(v.id,fix);
  f.bus.delays={at:now,map:new Map([['T|'+day.date,{stops:[{stop:'B',arrTime:start+1080}]}]])};
  assert.equal(f.vehicles(now)[0].source,'predicted');
  assert.equal(f.vehicles(now)[0].expressUsed,undefined);
});

test('express policy is independent per line and rejects additional kilometre errors',()=>{
  const checks=new PredictionChecks(config.cacheDir);
  checks.errors=Array.from({length:30},(_,i)=>[start-i-1,900,900,'R1',7,null,900,100,false,'express']);
  assert.equal(checks.useExpress('R1',start),true);
  assert.equal(checks.useExpress('R2',start),false);
  assert.equal(checks.useMotion('R1',start),false);
  checks.errors=checks.errors.map((row,i)=>i===10?row.with(7,1200):row);
  assert.equal(checks.useExpress('R1',start),false);
});

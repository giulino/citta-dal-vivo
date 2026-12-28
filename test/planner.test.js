import test from 'node:test';
import assert from 'node:assert/strict';
import { Feeds, pollDelayMs } from '../feeds.js';
import { config } from '../fixture-config.js';
import { CityContext } from '../city.js';
import { matches, suggestions, reserve, fold } from '../public/planner.js';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('retry intervals are milliseconds and slow down after failures', () => {
  assert.equal(pollDelayMs(15,0),15000);
  assert.equal(pollDelayMs(15,1),30000);
  assert.equal(pollDelayMs(7200,1),120000);
  assert.equal(pollDelayMs(604800,10),900000);
  assert.equal(pollDelayMs(604800,0),604800000);
});

test('numeric line match, accent folding, ranking, no matches', () => {
  assert.ok(matches({line:'14'},'14'));
  assert.ok(!matches({line:'314',dest:'14 Novembre'},'14'));
  assert.ok(matches({line:'T2',dest:'Libertà'},'liberta'));
  assert.equal(fold('  LIBERTÀ '),'liberta');
  const a = [{label:'314'},{label:'14'},{label:'14A'},{label:'Santa Maria Novella',alias:'smn'}];
  assert.equal(suggestions(a,'14')[0],a[1]);
  assert.equal(suggestions(a,'smn')[0],a[3]);
  assert.deepEqual(suggestions(a,'zzz999'),[]);
});

test('labels cannot overlap a reserved higher priority label at street zoom', () => {
  const boxes = [];
  assert.ok(reserve(boxes,10,10,25,23,5));
  assert.ok(!reserve(boxes,34,16,25,23,5));
  assert.ok(reserve(boxes,40,16,25,23,5));
});

test('bus boards link active vehicles and reject stale, cancelled, skipped and out of window calls', () => {
  const f = new Feeds(config), now = 100000;
  const stop = {name:'Firenze',at:[11.25,43.77]};
  f.bus.data = {stops:new Map([['A',stop],['B',{name:'Outside',at:[0,0]}]]),
    trips:new Map([['a',{route:'r',headsign:'North'}],['b',{route:'r'}]]),routes:new Map([['r','14']])};
  f.bus.list.set('x',{id:'x',trip:'a',date:'20261223',at:now});
  f.bus.delays = {at:now,map:new Map([
    ['a|20261223',{stops:[{stop:'A',depTime:now+500},{stop:'A',arrTime:now+150},
      {stop:'A',arrTime:now-1},{stop:'A',arrTime:now+3601},{stop:'A',skipped:true,arrTime:now+20}]}],
    ['b|',{cancelled:true,stops:[{stop:'A',arrTime:now+100}]}]
  ])};
  assert.deepEqual(f.stops().map(x=>x.id),['bus:A']);
  assert.equal(f.stopBoard('bus:X',now),null);
  const board = f.stopBoard('bus:A',now);
  assert.deepEqual(board.arrivals.map(x=>x.expected),[now+150,now+500]);
  assert.equal(board.arrivals[0].vehicleId,'bus:x');
  assert.equal(board.arrivals[0].line,'14');
  const stale = f.stopBoard('bus:A',now+config.bus.maxAgeSec);
  assert.equal(stale.live,false);
  assert.deepEqual(stale.arrivals,[]);
});

test('municipal polygons convert to Florence and unknown coordinates fail explicitly',async()=>{
  const city = new CityContext({...config,cacheDir:await mkdtemp(join(tmpdir(),'works-'))});
  const load = name=>city.loadRoadworks(async()=>({ok:true,json:async()=>({
    crs:{properties:{name}}, features:[{geometry:{type:'MultiPolygon',coordinates:[[[[1684025,4847702],[1684024,4847701],[1684026,4847700],[1684025,4847702]]]]}}]
  })}));
  await assert.rejects(load('EPSG:9999'),/unsupported/);
  await load('urn:ogc:def:crs:EPSG::3003');
  assert.equal(city.roadworks.length,1);
  assert.ok(city.nearbyRoadwork(11.28541,43.75961));
});

test('tram expiry warning begins three days before the last Florence service date', () => {
  const f = new Feeds(config);
  f.sched.get('tram').data = {lastDay:'20261230'};
  const problem = iso => f.problems(Date.parse(iso)/1000).find(p=>p.feed==='tram')?.problem;
  assert.equal(problem('2026-12-26T22:59:00Z'),undefined);
  assert.equal(problem('2026-12-26T23:00:00Z'),'expiring');
  assert.equal(problem('2026-12-30T23:00:00Z'),'expired');
});

import {routeSections} from '../public/planner.js';
test('selection splits exactly at moving tram and preserves clipped path distances and endpoints',()=>{
  const line={points:[[0,0],[1,0],[1,1]],cum:[100,200,300]};
  const [done,ahead]=routeSections(line,250);
  assert.deepEqual(done,{kind:'done',coordinates:[[0,0],[1,0],[1,.5]]});
  assert.deepEqual(ahead,{kind:'route',coordinates:[[1,.5],[1,1]]});
  assert.deepEqual(routeSections(line,200)[1].coordinates,[[1,0],[1,1]]);
  assert.deepEqual(routeSections(line,100).map(x=>x.kind),['route']);
  assert.deepEqual(routeSections(line,301).map(x=>x.kind),['done']);
  assert.deepEqual(routeSections({points:[]},0),[]);
});

test('stop board uses departure while a bus waits and keeps unknown delays separate',()=>{
  const f=new Feeds(config), now=100000;
  f.bus.data={stops:new Map([['A',{name:'Test'}]]),routes:new Map(),trips:new Map([['a',{route:'r'}]])};
  f.bus.delays={at:now-30,map:new Map([['a|',{stops:[
    {stop:'A',arrTime:now-30,depTime:now+10,arrDelay:90,depDelay:0},
    {stop:'A',arrTime:now+200},
    {stop:'A',arrTime:now+300,arrDelay:-60,depDelay:90}
  ]}]])};
  const board=f.stopBoard('bus:A',now);
  assert.equal(board.updatedAt,now-30);
  assert.deepEqual(board.arrivals.map(x=>[x.expected,x.delay]),[[now+10,0],[now+200,null],[now+300,-60]]);
  assert.equal(f.stopBoard('bus:A',now+config.bus.maxAgeSec).updatedAt,null);
});

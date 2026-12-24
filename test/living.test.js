import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Replay} from '../replay.js';
import {TravelMemory,slot,markPairs} from '../learning.js';
import {gestResources,validateTram} from '../tram-calendar.js';
import {PredictionChecks} from '../observations.js';
import {CityContext} from '../city.js';
import {config} from '../fixture-config.js';
const dir=()=>mkdtemp(join(tmpdir(),'living-city-'));
const now=Date.parse('2026-12-23T14:15Z')/1000;

test('tram catalogue accepts official resources only, newest first',()=>{
  const resource={url:'https://dati.toscana.it/dataset/a/resource/b/download/gest.gtfs',name:'GEST.gtfs',last_modified:'2026-01'};
  const newer={...resource,last_modified:'2026-12',url:resource.url.replace('/b/','/c/')};
  assert.deepEqual(gestResources({success:true,result:{resources:[resource,newer,{...resource,name:'gestione.zip'},
    {...resource,url:'https://example.org/file'},{...resource,url:'invalid'}]}}),[newer.url,resource.url]);
  assert.throws(()=>gestResources({success:false}));
});
test('tram refresh protects the active schedule against gaps, regressions and future-only replacements',()=>{
  const make=(dates,lastDay='20261230')=>({lastDay,trips:new Map([['t',{service:'x'}]]),
    services:new Map([['x',{add:new Set(dates),del:new Set()}]])});
  const dates=['20261223','20261224'],previous=make(dates);
  const check=x=>validateTram(x,previous,now*1000);
  assert.throws(()=>check(make(dates,'20261222')));
  assert.throws(()=>check(make(dates,'20261229')));
  assert.throws(()=>check(make(['20261224'],'20270101')));
  assert.throws(()=>check(make(['20261223'],'20270101')));
  check(make([...dates,'20270101'],'20270101'));
});
test('compressed replay survives restart, omits reports and sightings and expires after 7 days',async()=>{
  const folder=await dir(), a=new Replay(folder), b=new Replay(folder);
  const minute=Math.floor(now/60);
  const v={mode:'bus',operator:'AT',line:'1',lon:11.255,lat:43.77,source:'gps',id:'private',report:'private'};
  await a.load(minute);
  await Promise.all([a.record([v,{...v,source:'crowd'}],minute),a.record([v],minute)]);
  await b.load(minute+1);
  assert.deepEqual(b.times(minute+1),[minute]);
  assert.deepEqual(JSON.parse(await b.read(minute,minute+1)),[['bus','1','AT',11.255,43.77,0,null]]);
  await assert.rejects(b.save(minute+1,[[1,2]]));
  await b.prune(minute+10080);
  assert.deepEqual(b.times(minute+10080),[]);
  await assert.rejects(readFile(b.file(minute)),{code:'ENOENT'});
});
test('route segments learn only from bounded observations, split by period and retained after restart',async()=>{
  const folder=await dir(), mem=new TravelMemory(folder);
  for (let i=0;i<4;i++) mem.segment('A',10,310,now-60-i,now-i);
  mem.segment('A',400,600,now-60,now);
  assert.equal(mem.speed('A',50,slot(now),now),null);
  mem.segment('A',10,310,now-60,now);
  await mem.save(now);
  const next=new TravelMemory(folder);await next.load();
  assert.equal(next.speed('A',50,slot(now),now),5);
  assert.equal(next.speed('B',50,slot(now),now),null);
  assert.equal(next.speed('A',50,slot(now+86400*3),now),null);
  assert.equal(next.speed('A',50,slot(now),now+86400*61),null);
});
test('only confirmed dwell times are learned once per update',async()=>{
  const memory=new TravelMemory(await dir());
  const trip={stops:[{stop:'A',arrSeen:true,depSeen:true,arrTime:now-30,depTime:now},
    {stop:'B',arrSeen:false,depSeen:true,arrTime:now-25,depTime:now}]};
  const update={at:now,map:new Map(Array.from({length:5},(_,i)=>[i,trip]))};
  memory.observeStops(update,now);memory.observeStops(update,now);
  assert.equal(memory.dwell('A',now,now),30);
  assert.equal(memory.dwell('B',now,now),null);
  assert.equal([...memory.values.values()][0].n,5);
});
test('possible bunching requires matching direction, stop, route, time and distance',()=>{
  const v={id:'bus:1',path:'a',line:'14',dest:'North',d:100,nextAt:now,nextStopId:'abc'};
  const rows=[v,{...v,id:'bus:2',d:350,nextAt:now+60},{...v,id:'bus:3',dest:'South'},
    {...v,id:'bus:4',nextStopId:'other'},{...v,id:'bus:5',d:900},{...v,id:'bus:6',nextAt:now+150}];
  markPairs(rows);assert.deepEqual(rows.filter(x=>x.closePair).map(x=>x.id),['bus:1','bus:2']);
});
test('P90 and batches use only recent matches',async()=>{
  const c=new PredictionChecks(await dir());
  c.errors=Array.from({length:100},(_,i)=>[now-i%2,i+1,300]);
  c.errors.push([now-900000,900,900]);
  assert.equal(c.trend(now).p90,90);
  assert.equal(c.trend(now).batches,2);
});
test('weather distinguishes snow, rain and stale data',async()=>{
  const c=new CityContext(config);
  const load=(weather_code,time)=>c.loadWeather(async()=>({ok:true,json:async()=>({current:{precipitation:1,weather_code,time}})}),now);
  await load(71,now);assert.equal(c.weather.label,'snow');
  await load(61,now);assert.equal(c.weather.label,'rain');
  await assert.rejects(load(61,now-3601));
});
test('Peretola readout checks station, units, lower bounds and stale observations',async()=>{
  const city=new CityContext(config);
  const load=x=>city.loadAirport(async()=>({ok:true,json:async()=>[x]}),now);
  const r={icaoId:'LIRQ',obsTime:now-1800,wspd:3,visib:'6+'};
  await load(r);
  assert.deepEqual(city.summary(now).airport,{at:r.obsTime,wind:6,visibility:9.6,lowerBound:true});
  assert.equal(city.summary(now+5000).airport,null);
  await assert.rejects(load({...r,icaoId:'LIRF'}));
  await assert.rejects(load({...r,obsTime:now-5401}));
  await assert.rejects(load({...r,visib:'',wspd:null}));
  await load({...r,wspd:0,visib:'0'});
  assert.equal(city.summary(now).airport.wind,0);
});

import {gestNotice} from '../public/planner.js';
test('holiday tram notice expires after the last overnight service in Rome',()=>{
  for (const lang of ['it','en']) {
    const special=gestNotice(lang,Date.parse('2027-01-02T01:59:59Z'));
    const normal=gestNotice(lang,Date.parse('2027-01-02T02:00:00Z'));
    assert.notEqual(special.url,normal.url);
    assert.equal(new URL(special.url).hostname,'www.gestramvia.it');
    assert.equal(new URL(normal.url).pathname,lang==='it'?'/orari/':'/timetables/');
  }
});

import { atmosphere } from '../public/weather.js';
test('weather rendering respects reduced motion while keeping static fog',()=>{
  let strokes=0,fills=0;
  const ctx={save(){},restore(){},createLinearGradient:()=>({addColorStop(){}}),
    fillRect(){fills++;},beginPath(){},moveTo(){},lineTo(){},stroke(){strokes++;}};
  const draw=(label,quiet)=>atmosphere(ctx,390,620,{label,wind:10,direction:100,rainMm:2},0,500,quiet);
  draw('rain',true);draw('fog',false);
  assert.equal(strokes,0);assert.equal(fills,2);
  draw('rain',false);draw('snow',false);assert.equal(strokes,2);
});

import { roads, distanceTo, nearCamera } from '../public/traffic.js';
test('traffic cells forecast bus speeds only with sufficient probes and hourly priors',()=>{
  const c = new CityContext(config);
  // Seed next-hour prior from yesterday (same weekday) and current slow probes now
  for (let i = 0; i < 4; i++) c.recordProbe('14', 43.772, 11.255, 90, 6.0, now - 86400 + 3600 - i * 10);
  for (let i = 0; i < 4; i++) c.recordProbe('14', 43.772, 11.255, 90, 2.0, now - 60 - i * 10);
  const f1 = c.trafficGeoJSON(now).features.find(f => !f.properties.roadwork);
  assert.ok(f1);
  assert.equal(f1.properties.jam, 1);
  assert.ok(Number.isFinite(f1.properties.kmh15));
  assert.ok(Number.isFinite(f1.properties.kmh60));
  assert.ok(f1.properties.kmh60 > f1.properties.kmh15); // blends toward faster next-hour typical speed
  // Cell with only 1 probe gets no forecast
  const c2 = new CityContext(config);
  c2.recordProbe('14', 43.772, 11.255, 90, 2.0, now - 30);
  const f2 = c2.trafficGeoJSON(now).features[0];
  assert.equal(f2.properties.kmh15, undefined);
});
test('traffic camera helpers filter slow areas within 800 m and keep EN/IT copy in sync',()=>{
  const view = { lon: 11.256, lat: 43.773 };
  const close = { properties: { jam: 1 }, geometry: { coordinates: [11.257, 43.773] } };
  const work = { properties: { roadwork: 1 }, geometry: { coordinates: [11.2565, 43.773] } };
  const far = { properties: { jam: 1 }, geometry: { coordinates: [11.280, 43.773] } };
  assert.ok(distanceTo(view, close.geometry.coordinates) < 150);
  assert.deepEqual(nearCamera(view, [close, work, far]), [close]);
  assert.deepEqual(Object.keys(roads.en).sort(), Object.keys(roads.it).sort());
});

import { checkFavoriteAlerts, smartText } from '../public/smart-alerts.js';
test('smart favorite alerts trigger on severe delay, disruption and bunching with cooldown',()=>{
  const favs = [{ kind: 'line', line: '14' }, { kind: 'stop', id: 'S1' }];
  const vehicles = [
    { line: '14', delay: 420, factors: ['diversion'], closePair: true },
    { line: '23', delay: 900, factors: ['strike'], closePair: true } // not favorited
  ];
  const cd = new Map();
  const a1 = checkFavoriteAlerts(favs, vehicles, cd, 1000, 'it');
  assert.deepEqual(a1.map(x => x.kind), ['delay', 'diversion', 'bunching']);
  // Cooldown prevents repeat spam 5 minutes later
  assert.deepEqual(checkFavoriteAlerts(favs, vehicles, cd, 1000 + 5 * 60000, 'it'), []);
  // Fires again after 15-minute cooldown expires
  assert.equal(checkFavoriteAlerts(favs, vehicles, cd, 1000 + 16 * 60000, 'en').length, 3);
  assert.deepEqual(Object.keys(smartText.en).sort(), Object.keys(smartText.it).sort());
});

import { satelliteLayer, satelliteYears } from '../public/city-layers.js';
test('satellite layer switches cleanly between dated Sentinel-2 years and falls back on error',()=>{
  const sources = new Map(), layers = new Map(), vis = new Map(), handlers = {};
  const map = {
    getSource: id => sources.get(id),
    addSource: (id, s) => sources.set(id, s),
    getLayer: id => layers.get(id),
    addLayer: l => layers.set(l.id, l),
    setLayoutProperty: (id, k, v) => { if (k === 'visibility') vis.set(id, v); },
    getZoom: () => 14, easeTo: () => {},
    on: (ev, fn) => { handlers[ev] = fn; }
  };
  let failed = 0;
  const sat = satelliteLayer(map, () => { failed++; });
  assert.ok(satelliteYears.includes(2025) && satelliteYears.includes(2021));
  sat.set(true, 2025);
  assert.equal(sat.active(), true); assert.equal(sat.year(), 2025); assert.equal(vis.get('sentinel-2025'), 'visible');
  sat.set(true, 2021);
  assert.equal(sat.year(), 2021); assert.equal(vis.get('sentinel-2021'), 'visible'); assert.equal(vis.get('sentinel-2025'), 'none');
  handlers.error({ sourceId: 'sentinel-2021' });
  assert.equal(sat.active(), false); assert.equal(failed, 1);
});

test('citywide mobility outlook aggregates active cells and forecasts city speeds',()=>{
  const c = new CityContext(config);
  for (let i = 0; i < 4; i++) c.recordProbe('14', 43.772, 11.255, 90, 6.0, now - 86400 + 3600 - i * 10);
  for (let i = 0; i < 3; i++) c.recordProbe('14', 43.772, 11.255, 90, 1.8, now - 30 - i * 10);
  const out = c.mobilityOutlook(now);
  assert.equal(out.activeCells, 1);
  assert.equal(out.jams, 1);
  assert.equal(out.level, 'heavy');
  assert.ok(Number.isFinite(out.forecast.kmh60));
});

import { RouteKalman } from '../kalman.js';
import { realTimes } from '../gtfs.js';
import { Feeds } from '../feeds.js';
import rt from 'gtfs-realtime-bindings';
const { FeedMessage } = rt.transit_realtime;

test('1D route Kalman filter tracks velocity, rejects teleports and decays safely',()=>{
  const kf = new RouteKalman();
  kf.observe('b1', 'S1', 100, 1000);
  kf.observe('b1', 'S1', 250, 1030); // 5 m/s
  const st = kf.observe('b1', 'S1', 400, 1060); // 5 m/s
  assert.ok(st.v > 3.5 && st.v < 6.5, `expected ~5 m/s, got ${st.v}`);
  const p = kf.predict('b1', 'S1', 1090, null, 2000);
  assert.ok(p.d > 480 && p.d < 620);
  assert.ok(p.sigma >= 18);
  // Impossible teleport resets cleanly without corrupting speed
  const reset = kf.observe('b1', 'S1', 5000, 1070);
  assert.equal(reset.d, 5000); assert.equal(reset.v, 0);
  kf.prune(3000);
  assert.equal(kf.predict('b1', 'S1', 3000), null);
});

test('upstream traffic shockwave slows approaching buses 200 m before a jam',()=>{
  const c = new CityContext(config);
  c.recordShapeSpeed('S1', 520, 1.4, now - 20);
  c.recordShapeSpeed('S1', 540, 1.6, now - 10);
  const up = c.upstreamTraffic('S1', 320, now); // 200 m upstream of the jam
  assert.ok(up);
  assert.equal(up.jamAhead, true);
  assert.ok(up.speed < 2.0);
});

test('train realTimes carries a damped delay trend from consecutive observed stops',()=>{
  const trip = {
    stops: [
      { id: 'A', seq: 1, arr: 36000, dep: 36000 },
      { id: 'B', seq: 2, arr: 37200, dep: 37260 }, // +20 min
      { id: 'C', seq: 3, arr: 38460, dep: 38460 }  // +20 min
    ]
  };
  // Observed: +0 s at A, +240 s at B -> losing time; C has no explicit forecast
  const times = realTimes(trip, 0, {
    delay: 0,
    stops: [
      { seq: 1, depDelay: 0, depSeen: true },
      { seq: 2, arrDelay: 240, arrSeen: true, depDelay: 240, depSeen: true }
    ]
  });
  assert.ok(times[2].delay > 240 && times[2].delay <= 360, `expected damped trend > 240, got ${times[2].delay}`);
});

test('FlixBus live GPS feed adds intercity coaches inside Florence bbox only',async()=>{
  const f = new Feeds(config, () => {});
  const t = Math.floor(Date.now() / 1000) - 20;
  const buf = FeedMessage.encode(FeedMessage.create({
    header: { gtfsRealtimeVersion: '2.0', timestamp: t },
    entity: [
      { id: '1', vehicle: { vehicle: { id: 'fb1' }, trip: { routeId: '485' }, timestamp: t, position: { latitude: 43.776, longitude: 11.248, bearing: 120 } } },
      { id: '2', vehicle: { vehicle: { id: 'fb2' }, trip: { routeId: '999' }, timestamp: t, position: { latitude: 45.464, longitude: 9.190 } } } // Milan: outside bbox
    ]
  })).finish();
  f.get = async () => buf;
  await f.loadFlixbus();
  const vs = f.vehicles(t + 20).filter(v => v.operator === 'FlixBus');
  assert.equal(vs.length, 1);
  assert.equal(vs[0].line, '485');
  assert.equal(vs[0].source, 'gps');
});

test('street-hugging traffic ribbons slice route polylines and classify flow tiers',()=>{
  const c = new CityContext(config);
  const path = {
    points: [[11.250, 43.770], [11.252, 43.770], [11.254, 43.770]],
    cum: [0, 160, 320]
  };
  const paths = new Map([['S1', path]]);
  c.recordShapeSpeed('S1', 50, 1.8, now - 20,'a');
  c.recordShapeSpeed('S1', 55, 1.7, now - 10,'b');  // corroborated slowdown
  c.recordShapeSpeed('S1', 250, 9.0, now - 15); // bin 2: smooth
  const ribbons = c.trafficRibbons(paths, now);
  assert.equal(ribbons.length, 2);
  assert.equal(ribbons.find(r => r.properties.tier === 'jam').geometry.type, 'LineString');
  assert.equal(ribbons.find(r => r.properties.tier === 'smooth').geometry.type, 'LineString');
  // nearCamera ignores LineString ribbons and only counts Point slowdowns
  const view = { lon: 11.251, lat: 43.770 };
  assert.deepEqual(nearCamera(view, ribbons), []);
});

test('aggregate speed uses both middle cells and excludes partial hourly coverage',()=>{
  const c=new CityContext(config);
  c.probes.set('A',[{at:now,spd:2,routeId:'a'},{at:now,spd:2,routeId:'b'}]);
  c.probes.set('B',[{at:now,spd:6,routeId:'a'},{at:now,spd:6,routeId:'a'}]);
  c.historicalSpeed=id=>id==='a'?5:null;
  const {outlook,features}=c.trafficGeoJSON(now);
  assert.equal(outlook.medianKmh,14);
  assert.equal(outlook.coverage.kmh15,1);
  assert.equal(features[0].properties.kmh15,undefined);
});

test('saved lines respect mode, destination and train number before cooldown',()=>{
  const fav=[{kind:'line',line:'R',mode:'train',alias:'Pisa',number:'123'}];
  const v={line:'R',mode:'train',dest:'Pisa',number:123,delay:600};
  const cd=new Map();
  assert.deepEqual(checkFavoriteAlerts(fav,[{...v,number:321},{...v,mode:'bus'},{...v,dest:'Prato'}],cd),[]);
  const alerts=checkFavoriteAlerts(fav,[v],cd);
  assert.equal(alerts.length,1);
  assert.match(alerts[0].text,/Pisa/);
});

import {trafficStatus} from '../public/traffic.js';
test('traffic distinguishes empty coverage from observed free flow in both languages',()=>{
  for (const lang of ['it','en']) {
    assert.ok(roads[lang].waiting);
    assert.equal(trafficStatus({activeCells:0,slowCells:0},lang),roads[lang].waiting);
    assert.equal(trafficStatus({activeCells:3,slowCells:0},lang),roads[lang].missing);
    assert.equal(trafficStatus({activeCells:3,slowCells:1},lang),null);
  }
});

test('street traffic uses independent trips, skips stale and distant intervals, and merges duplicate routes',()=>{
  const c=new CityContext(config);
  const path={points:[[11.25,43.77],[11.254,43.77]],cum:[0,320]};
  const paths=new Map([['A',path],['B',path]]);
  assert.equal(c.recordStreetInterval('A',0,900,now-100,now,'a','14'),false);
  assert.equal(c.recordStreetInterval('A',0,150,now-250,now,'a','14'),false);
  assert.equal(c.recordStreetInterval('A',0,15,now-20,now,'a','14'),false);
  assert.ok(c.recordStreetInterval('A',0,203,now-120,now,'a','14'));
  c.recordShapeSpeed('B',40,1.7,now-20,'a','14');
  c.recordShapeSpeed('B',50,1,now+30,'future','14');
  c.recordShapeSpeed('A',55,1,now-900,'stale','14');
  const one=c.trafficRibbons(paths,now);
  assert.equal(one.length,2);
  assert.ok(one.every(x=>x.properties.samples===1 && x.properties.tier==='slow'));
  c.recordShapeSpeed('B',60,1,now-10,'second-trip','14');
  const both=c.trafficRibbons(paths,now);
  assert.equal(both.length,2);
  assert.equal(both[0].properties.tier,'jam');
  assert.equal(both[0].properties.samples,2);
  assert.ok(!JSON.stringify(both).includes('second-trip'));
  assert.equal(c.trafficRibbons(paths,now+999).length,0);
});

import {workSites} from '../public/traffic.js';
test('only municipal construction points receive barrier markers',()=>{
  const site={geometry:{type:'Point',coordinates:[11.28,43.76]},properties:{roadwork:1,title:'Viale'}};
  const speed={...site,properties:{jam:1,speed:1.2}};
  const items=[site,speed,{...site,properties:{roadwork:'0'}},{...site,geometry:{type:'LineString',coordinates:[]}},
    {...site,geometry:{type:'Point',coordinates:[null,43.76]}},null];
  assert.deepEqual(workSites(items),[site]);
  assert.deepEqual(nearCamera({lon:11.28,lat:43.76},[site,speed]),[speed]);
});

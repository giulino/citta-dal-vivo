import {test} from 'node:test';
import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import {Feeds} from '../feeds.js';
import {config} from '../fixture-config.js';
import {loadBusTimetable,openBusTimetable,loadSchedule} from '../gtfs.js';
import {stopRoutes,calendarDate} from '../stop-routes.js';
import {onward} from '../public/stop-routes.js';

const at=s=>Date.parse('2026-12-'+s+':00+01:00')/1000;
function schedule() {
  const zip=new AdmZip();
  for (const [name,text] of Object.entries({
    routes:'route_id,route_short_name\nR,T1.3',
    trips:'trip_id,route_id,service_id,shape_id,trip_headsign\na,R,first,P,North\nb,R,first,P,North\nc,R,second,Q,South\nd,R,first,Q,South',
    stops:'stop_id,stop_name,stop_lon,stop_lat\nA,Square,11.25,43.77\nB,Square,11.2501,43.77\nC,North,11.25,43.8\nD,South,11.25,43.74',
    shapes:'shape_id,shape_pt_sequence,shape_pt_lon,shape_pt_lat\nP,1,11.25,43.77\nP,2,11.25,43.8\nQ,1,11.2501,43.77\nQ,2,11.25,43.74',
    calendar:'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nfirst,1,1,1,1,1,1,1,20261220,20261231',
    calendar_dates:'service_id,date,exception_type\nfirst,20261229,2\nsecond,20261229,1',
    stop_times:'trip_id,stop_sequence,stop_id,departure_time,arrival_time,pickup_type\na,1,A,25:20:00,25:20:00,0\na,2,C,25:30:00,25:30:00,1\nb,1,A,07:45:00,07:45:00,0\nb,2,C,08:00:00,08:00:00,1\nc,1,B,08:10:00,08:10:00,0\nc,2,D,08:30:00,08:30:00,1\nd,1,B,14:00:00,14:00:00,0\nd,2,D,14:20:00,14:20:00,1'
  })) zip.addFile(name+'.txt',Buffer.from(text+'\n'));
  return zip.toBuffer();
}

test('both tram platforms remain available after service, with exceptions and after-midnight times',()=>{
  const f=new Feeds(config), data=loadSchedule(schedule(),config.bbox);
  f.sched.set('tram',{data});
  const {routes}=stopRoutes(f,'A',at('28T23:00'));
  assert.deepEqual(routes.map(r=>r.dest),['North','South']);
  assert.deepEqual(routes[0].days,[[],[at('29T01:20')]]);
  assert.deepEqual(routes[1].days,[[],[at('29T08:10')]]);
  assert.ok(routes.every(r=>r.paths[0].id.startsWith('tram:')));
  assert.deepEqual(stopRoutes(f,'C',at('28T23:00')).routes,[]);
});

test('bus calendar survives cache serialization and keeps the correct street side',async()=>{
  const f=new Feeds(config);
  const raw=await loadBusTimetable(schedule(),config.bbox);
  f.bus.data=openBusTimetable(JSON.parse(JSON.stringify(raw)));
  const {routes}=stopRoutes(f,'bus:A',at('28T00:15'));
  assert.equal(routes.length,1);
  assert.deepEqual(routes[0].days,[[at('28T01:20'),at('28T07:45')],[at('29T01:20')]]);
  assert.equal(routes[0].paths[0].id,'bus:P');
  assert.deepEqual(stopRoutes(f,'bus:C',at('28T00:15')).routes,[]);
  f.bus.delays={at:at('28T00:15'),map:new Map([['a|20261228',{cancelled:true}]])};
  assert.deepEqual(stopRoutes(f,'bus:A',at('28T00:15')).routes[0].days[1],[]);
});

test('selected lines begin on the route at the stop, without changing the cached path',()=>{
  const path={points:[[1,1],[2,3],[4,5]],cum:[0,100,200]};
  assert.deepEqual(onward(path,50),[[1.5,2],[2,3],[4,5]]);
  assert.deepEqual(onward(path,100),[[2,3],[4,5]]);
  assert.deepEqual(onward(path,201),[]);
  assert.deepEqual(path.points[0],[1,1]);
});

test('explicit date respects exceptions and previous service after midnight',()=>{
  const f=new Feeds(config);
  f.sched.set('tram',{data:loadSchedule(schedule(),config.bbox)});
  const north=date=>stopRoutes(f,'A',at('27T23:00'),calendarDate(date)).routes[0].days[0];
  assert.deepEqual(north('2026-12-30'),[at('30T07:45')]);
  assert.deepEqual(north('2026-12-31'),[at('31T01:20'),at('31T07:45')]);
  for (const bad of ['2026-02-30','2026-13-01','27/12/2026','']) assert.equal(calendarDate(bad),null);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historyStats} from '../history-stats.js';
import {linePeaks,punctuality} from '../public/delay-summary.js';

test('missing delays stay separate from arrivals within a minute',()=>{
  assert.deepEqual([null,0,-59,59,-60,60].map(punctuality),
    ['unknown','onTime','onTime','onTime','early','late']);
});

test('rank peaks by service and Rome date, refresh only changed hours',async()=>{
  const start=Date.parse('2026-12-27T22:59Z')/60000;
  const row=(line,delay)=>['bus',line,'AT',11,43,0,delay];
  const data=new Map([
    [start,JSON.stringify([row('23A',90),row('23A',180),row('23B',120)])],
    [start+1,JSON.stringify([[...row('23A',-150),'Centro','7'],row('23A',61),row('8',null)])],
    [start+2,'bad']
  ]);
  let reads=0;
  const stats=historyStats({times:()=>[...data.keys()],read:m=>{reads++;return Buffer.from(data.get(m));}});
  const hours=await stats();
  assert.deepEqual(hours.map(h=>[h.date,h.failed]),[['2026-12-27',0],['2026-12-28',1]]);
  assert.deepEqual(linePeaks(hours,'bus','late').map(p=>[p.line,p.seconds]),[['23A',180],['23B',120]]);
  assert.equal(linePeaks(hours,null,'early')[0].minute,start+1);
  assert.deepEqual(linePeaks(hours,'tram','late'),[]);
  await stats();
  assert.equal(reads,3);
  data.set(start+3,JSON.stringify([row('23B',600)]));
  assert.equal(linePeaks(await stats(),null,'late')[0].seconds,600);
  assert.equal(reads,6);
});

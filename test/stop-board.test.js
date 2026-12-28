import {test} from 'node:test';
import assert from 'node:assert/strict';
import {busTiming,nearestStop} from '../public/stop-board.js';

test('missing delay is not punctuality, and both sides of a one-minute deviation are reported',()=>{
  const timing=delay=>busTiming({expected:1120,delay},1000);
  assert.deepEqual(timing(0),{wait:'Tra 2 min',status:'In orario'});
  for(const delay of [null,undefined,NaN]) assert.equal(timing(delay).status,'Solo previsione');
  assert.equal(timing(59).status,'In orario');
  assert.equal(timing(60).status,'1 min di ritardo');
  assert.equal(timing(-121).status,'2 min in anticipo');
  assert.equal(busTiming({expected:1059},1000).wait,'In arrivo');
});

test('resolve crowded stops by projected distance and ignore taps outside the circle',()=>{
  const f=x=>({geometry:{coordinates:[x,2]},properties:{id:x}});
  const project=([x,y])=>({x:x*2,y});
  const p={x:10,y:2};
  assert.equal(nearestStop([f(9),f(6)],p,project,10).id,6);
  assert.equal(nearestStop([f(11)],p,project,10),undefined);
});

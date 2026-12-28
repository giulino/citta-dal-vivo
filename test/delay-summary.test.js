import test from 'node:test';
import assert from 'node:assert/strict';
import {delaySummary} from '../public/delay-summary.js';

test('recorded delay totals use the active mode and include the five-minute boundary',()=>{
  const records = [0,299,300,610,null,undefined,'360',NaN].map(delay=>({mode:'bus',v:{delay}}));
  records.push({mode:'tram',v:{delay:null}});
  assert.deepEqual(delaySummary(records),{late:2,known:4,total:9});
  assert.deepEqual(delaySummary(records,'bus'),{late:2,known:4,total:8});
  assert.deepEqual(delaySummary(records,'tram'),{late:0,known:0,total:1});
  assert.deepEqual(delaySummary(records,'train'),{late:0,known:0,total:0});
});

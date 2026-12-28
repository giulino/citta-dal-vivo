import test from 'node:test';
import assert from 'node:assert/strict';
import {packTrees} from '../make-trees.js';
import {buildDistrict,projectTrees} from '../public/district-geometry.js';

const point=(lon,cm)=>({geometry:{type:'Point',coordinates:[lon,43.77]},
  properties:{SPECIE:'Cupressus sempervirens',CIRCONF_CM:cm}});
const survey=(...features)=>({type:'FeatureCollection',features});

test('survey rejects bad coordinates and counts co-located and unmeasured trees',()=>{
  assert.throws(()=>packTrees(survey(point(null))),/Invalid tree/);
  assert.throws(()=>packTrees(survey(point(43.77))),/Invalid tree/);
  assert.deepEqual(packTrees(survey(point(11.25),point(11.250001,50))),
    {trees:[25000,77000,23],duplicates:1,defaultSizes:1});
});

test('tree geometry is finite and restricted to close views and nearby points',()=>{
  const trees=projectTrees(packTrees(survey(point(11.25),point(11.3,90))).trees,
    {ox:191.25/360,oy:.36,s:3.46e-8});
  const view={center:[trees[0].x,trees[0].y],zoom:16};
  const {vertices,stats}=buildDistrict([],view,trees);
  assert.equal(stats.trees,1);
  assert.ok(vertices.length && vertices.every(Number.isFinite));
  assert.equal(buildDistrict([],{...view,zoom:15},trees).vertices.length,0);
});

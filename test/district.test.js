import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDistrict,collectBuildings,mergeTiles,roofPlan} from '../public/district-geometry.js';

const outer=[[0,0],[24,0],[24,10],[19,10],[19,17],[0,17]];
const hole=[[5,4],[5,9],[10,9],[10,4]];
const building={x:12,y:8,h:15,rings:[outer,hole],seed:3,size:348};
const area=points=>points.reduce((sum,[x,y],i)=>{
  const [u,v]=points[(i+1)%points.length];
  return sum+(x*v-y*u)/2;
},0);

test('rotated roofs follow a concave plan and retain the interior court',()=>{
  for(const a of [0,.34,1.79,-.3]) {
    const rotate=([x,y])=>[x*Math.cos(a)-y*Math.sin(a),y*Math.cos(a)+x*Math.sin(a)];
    const plan=roofPlan({...building,rings:building.rings.map(r=>r.map(rotate))});
    assert.ok(plan.spans.length>1);
    assert.ok(Math.abs(plan.spans.reduce((sum,p)=>sum+area(p),0)-348)<.00001);
    for(const patch of plan.spans) {
      const points=patch.map(([x,y])=>[x*Math.cos(a)+y*Math.sin(a),y*Math.cos(a)-x*Math.sin(a)]);
      // The longest wall is the X axis. No strip can span the hole.
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      assert.ok(Math.max(...xs)<=5.00001 || Math.min(...xs)>=9.99999 ||
        Math.max(...ys)<=4.00001 || Math.min(...ys)>=8.99999);
    }
  }
});

test('facade details and lighting change with distance and time, not with redraws',()=>{
  const draw=(zoom,night=false)=>buildDistrict([building],{center:[0,0],zoom,night});
  const far=draw(15),near=draw(19),night=draw(19,true);
  assert.equal(near.stats.drawn,1);
  assert.equal(near.stats.courtyards,1);
  assert.equal(far.stats.detailed,0);
  assert.equal(near.stats.detailed,1);
  assert.ok(far.vertices.length<near.vertices.length);
  assert.deepEqual(near.vertices,draw(19).vertices);
  assert.ok(near.vertices.every(Number.isFinite));
  assert.ok(night.vertices.every(Number.isFinite));
  let glass=0,lights=0;
  for(let i=0;i<near.vertices.length;i+=9) {
    const [, ,z,nx,ny,nz,r,g]=near.vertices.subarray(i,i+9);
    assert.ok(Math.abs(Math.hypot(nx,ny,nz)-1)<.0001);
    if(z>0 && !nz && Math.abs(r-.185)<.001 && Math.abs(g-.253)<.001)glass++;
    if(night.vertices[i+6]>1)lights++;
  }
  assert.ok(glass>0 && lights>0);
});

test('grouped footprints retain valid parts and reject malformed rings and dedicated landmarks',()=>{
  const properties={render_height:12,render_min_height:0};
  const ring=(lon,lat)=>[[lon,lat],[lon+.0002,lat],[lon+.0002,lat+.0001],[lon,lat+.0001],[lon,lat]];
  const r=ring(11.254,43.772);
  const geometry={type:'MultiPolygon',coordinates:[[r],[r,r.slice(1)],[ring(11.25305,43.768)],[ring(11.255,43.771)]]};
  const input=[{properties,geometry},null,{properties,geometry:{type:'Polygon',coordinates:[r]},id:437682602}];
  const {buildings,stats}=collectBuildings(input,{ox:.53,oy:.36,s:3.46e-8});
  assert.deepEqual(stats,{seen:6,invalid:2,excluded:2,accepted:2});
  assert.equal(buildings.length,2);
  assert.ok(buildings.every(b=>area(b.rings[0])>0));
});

test('tile buffers keep full roofs, neighbours, separate heights and courtyard buildings',()=>{
  const rectangle=(x,y,w,h,height=15)=>({x:x+w/2,y:y+h/2,h:height,size:w*h,
    rings:[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]]});
  const partial=rectangle(0,0,19,4),neighbour=rectangle(-10,0,10,12);
  const upper=rectangle(0,0,10,10,21),court=rectangle(6,5,3,3);
  const rows=[['north',{buildings:[building]}],['south',{buildings:[partial,neighbour,upper,court]}]];
  for(const input of [rows,rows.slice().reverse()]) {
    const result=mergeTiles(new Map(input));
    assert.equal(result.duplicates,1);
    assert.deepEqual(new Set(result.buildings),new Set([building,neighbour,upper,court]));
  }
});

test('the same roof finish follows the camera across Florence, excluding the stadium',()=>{
  const sites=[[11.254,43.772],[11.225,43.7896],[11.2901,43.7541],[11.28274,43.78078]];
  const features=sites.map(([x,y],i)=>({properties:{render_height:6+i*3},
    geometry:{type:'Polygon',coordinates:[[[x,y],[x+.00015,y],[x+.00015,y+.0001],[x,y+.0001],[x,y]]]}}));
  const {buildings,stats}=collectBuildings(features,{ox:.53,oy:.36,s:3.46e-8});
  assert.equal(stats.accepted,3);
  assert.equal(stats.excluded,1);
  for(const night of [true,false]) {
    const finishes=new Set();
    for(const b of buildings) {
      const {vertices,stats}=buildDistrict(buildings,{center:[b.x,b.y],zoom:17,night});
      assert.equal(stats.drawn,1);
      let faces=0;
      for(let i=0;i<vertices.length;i+=27) {
        if(vertices[i+5]>.88 && vertices[i+5]<.999 && vertices[i+2]>=b.h) {
          finishes.add(vertices.slice(i+6,i+9).join(','));
          faces++;
        }
      }
      assert.ok(faces>=2);
    }
    assert.equal(finishes.size,1);
  }
});

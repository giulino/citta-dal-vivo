import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {splitBridge} from '../public/bridge-footprints.js';

test('bridge substitution preserves other polygons, holes and properties or declines the whole change',()=>{
  const ring=x=>[[x,43.768],[x+.00001,43.768],[x,43.76801],[x,43.768]];
  const neighbour=[ring(11.26),ring(11.260002)];
  const group=(id,n)=>({id,properties:{render_height:id},geometry:{type:'MultiPolygon',
    coordinates:[neighbour,...Array.from({length:n},(_,i)=>[ring(11.2531+i*.00002)])]}});
  const a=group(1,4),b=group(2,1);
  const output=splitBridge([a,b]);
  assert.deepEqual(output.ids,[1,2]);
  assert.deepEqual(output.data.features.map(f=>f.geometry.coordinates),[[neighbour],[neighbour]]);
  assert.deepEqual(output.data.features.map(f=>f.properties.render_height),[1,2]);
  for(const invalid of [[a],[a,b,b],[a,group(2,2)],[a,group(2,0)]]) assert.equal(splitBridge(invalid),null);
});

test('day and night monument buffers have finite triangles, unit normals and distinct levels of detail',()=>{
  const window={};
  const MercatorCoordinate={fromLngLat:([lon,lat])=>({x:lon*80300,y:-lat*111200,z:0,meterInMercatorCoordinateUnits:()=>1})};
  runInNewContext(readFileSync(new URL('../public/scene3d.js',import.meta.url),'utf8'),
    {window,matchMedia:()=>({matches:false}),maplibregl:{MercatorCoordinate}});
  for(const dark of [true,false]) {
    let data,zoom=14,count,cutaway=false;
    const draws=[];
    const gl=new Proxy({
      bufferData:(_,vertices)=>{data=vertices;},
      drawArrays:(_,start,n)=>{count=n;draws.push([start,start+n]);}
    },{get:(obj,key)=>obj[key]??(()=>true)});
    const layer=window.Florence3D.createMonumentsLayer(dark,()=>cutaway);
    layer.onAdd({getZoom:()=>zoom},gl);
    assert.ok(data.length>0 && data.length%27===0 && data.every(Number.isFinite));
    let top=0,tower=0,maratona=false,field=false;
    const stadiumX=(11.28274-11.2555)*80300,stadiumY=(43.78078-43.7715)*111200;
    for(let i=0;i<data.length;i+=9) {
      const [x,y,z,a,b,c]=data.subarray(i,i+6);
      assert.ok(Math.abs(Math.hypot(a,b,c)-1)<.0001);
      top=Math.max(top,z);
      const distance=Math.hypot(x-stadiumX,y-stadiumY);
      if(distance<80 && distance>60 && z===55)maratona=true;
      if(distance<40 && z>0 && z<1 && c>.99)field=true;
      if(Math.hypot(x-15.66,y-150.12)<13) tower=Math.max(tower,z);
    }
    assert.ok(maratona && field);
    // Project the actual roof triangles into the stadium's local axes.
    const angle=-37.4*Math.PI/180;
    const panels=[];
    for(let i=0;i<data.length;i+=27) {
      if(data[i+2]<32 || data[i+2]>33 || data[i+5]<.99)continue;
      const vertices=[0,9,18].map(offset=>{
        const x=data[i+offset]-stadiumX,y=data[i+offset+1]-stadiumY;
        return [x*Math.cos(angle)+y*Math.sin(angle),y*Math.cos(angle)-x*Math.sin(angle)];
      });
      if(vertices.every(([x,y])=>Math.abs(x)<90 && Math.abs(y)<155))panels.push(vertices);
    }
    const covered=(x,y)=>panels.some(points=>points.every(([a,b],j)=>{
      const [c,d]=points[(j+1)%3];
      return (c-a)*(y-b)-(d-b)*(x-a)>=-.001;
    }));
    assert.ok(covered(0,101) && covered(57,44));
    assert.ok(covered(50,10) && !covered(55,10)); // girder and gap
    assert.ok(!covered(0,0) && !covered(0,-101) && !covered(58,-45) && !covered(69,0));
    assert.equal(top,116.5);
    assert.ok(Math.abs(tower-84.7)<.01);
    layer.render(gl,new Float32Array(16));
    assert.ok(count>0 && count<data.length/9);
    zoom=18;
    layer.render(gl,new Float32Array(16));
    assert.equal(count,data.length/9);
    draws.length=0;
    cutaway=true;
    layer.render(gl,new Float32Array(16));
    const rows=new Set();
    let hidden=0;
    for(let i=0;i<data.length;i+=9) {
      const x=data[i]-stadiumX,y=data[i+1]-stadiumY,z=data[i+2];
      const u=x*Math.cos(angle)+y*Math.sin(angle),v=y*Math.cos(angle)-x*Math.sin(angle);
      if(Math.abs(u)>85 || Math.abs(v)>150)continue;
      const visible=draws.some(([a,b])=>a<=i/9 && i/9<b);
      if(v>60 && v<113 && z<24 && data[i+5]>.99 && Math.abs(u)>34 && Math.abs(u)<45 && visible)
        rows.add(z);
      if(z>31 && z<33 && v>70) {
        assert.equal(visible,false);
        hidden++;
      }
      if(z===55)assert.ok(visible);
    }
    assert.ok(hidden>0 && rows.size>=48);
    assert.ok(rows.has(1.25) && rows.has(Math.fround(23.575)));
  }
});

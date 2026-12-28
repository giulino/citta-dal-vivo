// Coordinates are projected into the same east/north metre frame as the monuments.
const rad=Math.PI/180;
export function projectPoint([lon,lat],origin) {
  return [((lon+180)/360-origin.ox)/origin.s,
    (origin.oy-(.5-Math.asinh(Math.tan(lat*rad))/(2*Math.PI)))/origin.s];
}
const dedicated=new Set([437682602,2521135562,7775630492,7775630382,14617123]);
// Exclude ancillary parts of the landmark models even in grouped OMT features.
const landmarks=[
  [11.28274,43.78078,-37.4,72,135],
  [11.25625,43.77313,-2,55,22],[11.256956,43.77312,-2,28,47],
  [11.255055,43.773145,-2,18,18],[11.255695,43.77285,-2,8,8],
  [11.256245,43.7693,-12,24,23],[11.2568,43.76922,-12,24,27],
  [11.25314,43.768015,-27.5,18,55],[11.24937,43.77462,2,17,48],
  [11.26276,43.76839,-29,51,21],[11.24986,43.76513,32,114,14]
].map(([lon,lat,a,w,d])=>({lon,lat,c:Math.cos(a*rad),s:Math.sin(a*rad),w,d}));
function protectedSite(lon,lat) {
  return landmarks.some(l=>{
    const x=(lon-l.lon)*80300,y=(lat-l.lat)*111200;
    return Math.abs(l.c*x+l.s*y)<l.w && Math.abs(l.c*y-l.s*x)<l.d;
  });
}
const area=ring=>ring.reduce((sum,[x,y],i)=>{
  const [u,v]=ring[(i+1)%ring.length];
  return sum+x*v-y*u;
},0)/2;

export function collectBuildings(features,origin) {
  const stats={seen:0,invalid:0,excluded:0,accepted:0},buildings=[];
  for(const feature of features) {
    const {geometry,id,properties}=feature??{};
    const polygons=geometry?.type==='MultiPolygon'?geometry.coordinates:
      geometry?.type==='Polygon'?[geometry.coordinates]:null;
    if(!Array.isArray(polygons) || !polygons.length) {stats.seen++;stats.invalid++;continue;}
    const h=properties?.render_height;
    for(const poly of polygons) {
      stats.seen++;
      if(!Array.isArray(poly)||!poly.length||!Number.isFinite(h)||poly.some(r=>
          !Array.isArray(r)||r.length<4||r.length>260||
          !r.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<85)||
          r[0][0]!==r.at(-1)[0]||r[0][1]!==r.at(-1)[1])) {stats.invalid++;continue;}
      if(dedicated.has(id)||h<4||h>=45||properties.render_min_height>0) {
        stats.excluded++;continue;
      }
      const outer=poly[0], axes=[0,1].map(i=>outer.map(p=>p[i]));
      const [lon,lat]=axes.map(v=>(Math.min(...v)+Math.max(...v))/2);
      if(protectedSite(lon,lat)) {stats.excluded++;continue;}
      // A neighbourhood footprint cannot span kilometres. Bound the spatial
      // index before projecting malformed or disconnected geometry.
      if(poly.some(r=>r.some(([u,v])=>Math.abs(u-lon)>.004 || Math.abs(v-lat)>.003))) {
        stats.invalid++;continue;
      }
      const [x,y]=projectPoint([lon,lat],origin);
      const rings=poly.map((r,j)=>{
        const points=r.slice(0,-1).map(p=>projectPoint(p,origin));
        if((area(points)>0)!==(j===0)) points.reverse();
        return points;
      });
      const size=rings.reduce((n,r)=>n+area(r),0);
      if(!(size>=30 && size<=3400) || rings.some(r=>Math.abs(area(r))<.1)) {stats.excluded++;continue;}
      const seed=Math.abs((Math.round(x*10)*73856093 ^ Math.round(y*10)*19349663)>>>0);
      buildings.push({rings,x,y,h,size,seed});
      stats.accepted++;
    }
  }
  return {buildings,stats};
}

// Slice along the longest wall. Changes of slope, wall vertices and courtyard
// boundaries are all breakpoints, so each emitted roof patch is planar.
export function roofPlan(building) {
  const {rings,x,y}=building;
  let length=0,c=1,s=0;
  const edges=[];
  rings.forEach((r,j)=>r.forEach((a,i)=>{
    const b=r[(i+1)%r.length],dx=b[0]-a[0],dy=b[1]-a[1],w=Math.hypot(dx,dy);
    if(w<.001)return;
    if(!j && w>length) {c=dx/w;s=dy/w;length=w;}
    edges.push({a,b,w,inner:j>0});
  }));
  const depth=p=>c*(p[1]-y)-s*(p[0]-x);
  const levels=new Set();
  for(const e of edges) {
    e.lo=depth(e.a);e.hi=depth(e.b);
    levels.add(e.lo);
  }
  const low=Math.min(...levels),high=Math.max(...levels);
  if(high-low<2)return null;
  const pitch=(high-low)/(2*Math.ceil((high-low)/23));
  const rise=Math.min(2.9,pitch*.345);
  const height=d=>rise*(1-Math.abs(1-((d-low)/pitch)%2));
  const ridges=[];
  for(let j=1;j*pitch<high-low-.00001;j++) {
    const d=low+j*pitch;
    levels.add(d);ridges.push(d);
  }
  const spans=[],cuts=[...levels].sort((a,b)=>a-b);
  const at=(e,d)=>{
    const t=(d-e.lo)/(e.hi-e.lo);
    return [e.a[0]+(e.b[0]-e.a[0])*t,e.a[1]+(e.b[1]-e.a[1])*t];
  };
  for(let i=1;i<cuts.length;i++) {
    const a=cuts[i-1],b=cuts[i],mid=(a+b)/2;
    if(b-a<.00001)continue;
    const crossing=edges.filter(e=>Math.min(e.lo,e.hi)<mid && Math.max(e.lo,e.hi)>mid)
      .map(e=>{const [u,v]=at(e,mid);return {e,key:u*c+v*s};}).sort((l,r)=>l.key-r.key);
    if(crossing.length%2)return null;
    for(let j=0;j<crossing.length;j+=2) {
      const l=crossing[j].e,r=crossing[j+1].e;
      spans.push([at(l,a),at(r,a),at(r,b),at(l,b)]);
    }
  }
  return {spans,edges,ridges,at,z:p=>building.h+.22+height(depth(p))};
}

// The existing extrusion supplies the walls. Use a single finish for the
// gables and roofs, independent of the footprint, height and map tile.
const plaster=[.91,.73,.62];
const roof=[.84,.68,.59],eveningRoof=[.295,.269,.309];
const sage=[[.255,.435,.353],[.33,.483,.367],[.253,.41,.413],[.457,.347,.247]];
const stone=[.69,.575,.455],trim=[.958,.866,.698],pane=[.185,.253,.273],lit=[1.14,.745,.361];
const shade=(col,k)=>col.map(v=>v*k);

class Batch {
  constructor(){this.data=new Float32Array(131072);this.length=0;}
  tri(a,b,c,color) {
    const u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2],i=c[0]-a[0],j=c[1]-a[1],k=c[2]-a[2];
    const x=v*k-w*j,y=w*i-u*k,z=u*j-v*i,n=Math.hypot(x,y,z);
    if(n<.00001)return;
    if(this.length+27>this.data.length) {
      const next=new Float32Array(this.data.length*2);next.set(this.data);this.data=next;
    }
    const d=this.data;
    let t=this.length;
    for(const p of [a,b,c]) {
      d[t++]=p[0];d[t++]=p[1];d[t++]=p[2];
      d[t++]=x/n;d[t++]=y/n;d[t++]=z/n;
      d[t++]=color[0];d[t++]=color[1];d[t++]=color[2];
    }
    this.length=t;
  }
  quad(a,b,c,d,color){this.tri(a,b,c,color);this.tri(a,c,d,color);}
}

function facade(mesh,edge,building,detail,night) {
  const {a,b,w,inner}=edge,{h,seed}=building;
  const dx=(b[0]-a[0])/w,dy=(b[1]-a[1])/w;
  const point=(u,z,d)=>[a[0]+dx*u+dy*d,a[1]+dy*u-dx*d,z];
  const panel=(u,z,width,height,d,col)=>mesh.quad(point(u,z,d),point(u+width,z,d),
    point(u+width,z+height,d),point(u,z+height,d),col);
  if(w<2)return;
  panel(0,h-.32,w,.46,.14,stone);
  if(!detail || w<3.2)return;
  panel(0,.08,w,.58,.11,stone);
  const floors=Math.max(1,Math.round(h/3.85)),step=h/floors;
  const bays=Math.min(16,Math.max(1,Math.floor(w/3.48))),spacing=w/bays;
  const shutters=sage[seed%sage.length];
  const offset=seed%Math.max(1,bays);
  for(let level=0;level<floors;level++) {
    if(level===1)panel(0,step-.18,w,.2,.12,trim);
    for(let i=0;i<bays;i++) {
      const u=(i+.5)*spacing;
      if(!level && !inner && i===offset) {
        panel(u-1.04,0,2.08,step*.8,.16,stone);
        panel(u-.81,0,1.62,step*.745,.19,[.286,.205,.155]);
        continue;
      }
      const z=level*step+step*.245,win=step*.49;
      const glowing=night && (seed+level*13+i*5)%11===0;
      panel(u-.58,z,1.16,win,.15,glowing?lit:pane);
      if(detail===2) {
        panel(u-.047,z,.094,win,.2,stone);
        panel(u-.71,z+win,1.42,.14,.18,trim);
      }
      panel(u-.78,z-.13,1.56,.15,.19,trim);
      if(!inner) {
        panel(u-1.08,z,.43,win,.175,shutters);
        panel(u+.65,z,.43,win,.175,shutters);
      }
    }
  }
}
// Place the chimney only inside a convex roof patch with enough clearance
// on every side. Even small interior courtyards must stay unobstructed.
function chimney(mesh,spans,z,wall) {
  for(const patch of spans) {
    const x=patch.reduce((n,p)=>n+p[0],0)/4,y=patch.reduce((n,p)=>n+p[1],0)/4;
    if(!patch.every(([u,v],i)=>{
      const [a,b]=patch[(i+1)%4],dx=a-u,dy=b-v;
      return dx*(y-v)-dy*(x-u)>.86*Math.hypot(dx,dy);
    }))continue;
    const base=z([x,y]);
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
    const box=(r,lo,hi,col)=>{
      const ring=h=>corners.map(([a,b])=>[x+a*r,y+b*r,base+h]);
      const lower=ring(lo),upper=ring(hi);
      for(let i=0;i<4;i++) {
        const j=(i+1)%4;
        mesh.quad(lower[i],lower[j],upper[j],upper[i],col);
      }
      mesh.quad(...upper,col);
    };
    box(.44,-.38,1.48,wall);
    box(.51,1.48,1.69,pane);
    box(.58,1.69,1.88,plaster);
    return;
  }
}

// Keep the opening roofless. A low stone floor and a perimeter band make
// mapped interior courts visible in plan view, even in the evening palette.
function court(mesh,building,ring) {
  const floor=roofPlan({rings:[ring],x:building.x,y:building.y});
  if(!floor)return;
  for(const patch of floor.spans)mesh.quad(...patch.map(([x,y])=>[x,y,.085]),[.73,.658,.54]);
  for(const {a,b,w} of floor.edges) {
    const u=.32*(b[1]-a[1])/w,v=.32*(a[0]-b[0])/w;
    mesh.quad([...a,.1],[a[0]+u,a[1]+v,.1],[b[0]+u,b[1]+v,.1],[...b,.1],stone);
  }
}

function drawBuilding(mesh,building,plan,detail,night,close) {
  const {seed,h}=building;
  const wall=plaster;
  const {spans,edges,ridges,z,at}=plan;
  if(close)for(const hole of building.rings.slice(1))court(mesh,building,hole);
  if(close && building.size>100 && seed%3===0)chimney(mesh,spans,z,wall);
  const top=p=>[p[0],p[1],z(p)];
  for(const [a,b,c,d] of spans) mesh.quad(top(a),top(b),top(c),top(d),night?eveningRoof:roof);
  for(const e of edges) {
    const {a,b,w,lo,hi,inner}=e;
    const color=inner?shade(wall,.82):wall;
    const breaks=ridges.filter(d=>d>Math.min(lo,hi)&&d<Math.max(lo,hi));
    if(hi<lo)breaks.reverse();
    const points=[a,...breaks.map(d=>at(e,d)),b];
    // Offset the plaster slightly to avoid flickering against the base extrusion.
    const lift=p=>[p[0]+.065*(b[1]-a[1])/w,p[1]-.065*(b[0]-a[0])/w,z(p)];
    for(let i=1;i<points.length;i++) {
      const l=lift(points[i-1]),r=lift(points[i]);
      mesh.quad([l[0],l[1],h-.04],[r[0],r[1],h-.04],r,l,color);
      if(close)mesh.quad([l[0],l[1],l[2]-.19],[r[0],r[1],r[2]-.19],top(points[i]),top(points[i-1]),shade(roof,.7));
    }
    if(close)facade(mesh,e,building,detail,night);
  }
}

export function buildDistrict(buildings,{center,zoom,night},trees=[]) {
  const mesh=new Batch(),radius=Math.max(270,Math.min(1100,650*2**(16-zoom)));
  const stats={nearby:0,drawn:0,detailed:0,courtyards:0,skipped:0,limited:0};
  const near=[];
  for(const b of buildings) {
    const d=Math.hypot(b.x-center[0],b.y-center[1]);
    if(d<=radius)near.push({b,d});
  }
  near.sort((a,b)=>a.d-b.d);
  stats.nearby=near.length;
  for(const {b,d} of near) {
    if(mesh.length>2800000)break;
    const plan=roofPlan(b);
    if(!plan){stats.skipped++;continue;}
    const detail=zoom>=16.75 && d<195 && stats.detailed<185 ? (zoom>=18 && d<95?2:1) : 0;
    drawBuilding(mesh,b,plan,detail,night,zoom>=16.4 && d<255);
    stats.drawn++;
    stats.courtyards+=b.rings.length-1;
    if(detail)stats.detailed++;
  }
  stats.limited=near.length-stats.drawn-stats.skipped;
  stats.radius=stats.limited ? near[stats.drawn+stats.skipped].d : radius;
  stats.trees=zoom>=15.5?grove(mesh,trees,center,stats.radius):0;
  return {vertices:mesh.data.slice(0,mesh.length),stats};
}


// Neighbouring vector tiles include a buffer. A clipped copy may have
// different bounds and even a different longest wall from the complete one.
function contains(ring,[x,y]) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>y)!==(d>y) && x<a+(c-a)*(y-b)/(d-b))inside=!inside;
  }
  return inside;
}
function interiorPoint(b) {
  const plan=roofPlan(b);
  if(!plan?.spans.length)return null;
  const patch=plan.spans.reduce((best,p)=>area(p)>area(best)?p:best);
  return patch.reduce(([x,y],[u,v])=>[x+u/4,y+v/4],[0,0]);
}
export function mergeTiles(tiles) {
  const candidates=[],buildings=[],index=new Map();
  for(const [key,tile] of tiles)for(const b of tile.buildings)candidates.push({key,b});
  candidates.sort((a,b)=>b.b.size-a.b.size || a.key.localeCompare(b.key));
  for(const {key,b} of candidates) {
    const col=Math.floor(b.x/64),row=Math.floor(b.y/64);
    const bucket=(x,y)=>x+','+y+','+b.h;
    let sample,duplicate=false;
    for(const other of index.get(bucket(col,row))??[]) {
      if(key===other.key)continue;
      sample??=interiorPoint(b);
      if(sample && contains(other.b.rings[0],sample) &&
          !other.b.rings.slice(1).some(hole=>contains(hole,sample))) {
        duplicate=true;
        break;
      }
    }
    if(duplicate)continue;
    buildings.push(b);
    const xs=b.rings[0].map(p=>p[0]),ys=b.rings[0].map(p=>p[1]);
    const right=Math.floor(Math.max(...xs)/64),top=Math.floor(Math.max(...ys)/64);
    for(let x=Math.floor(Math.min(...xs)/64);x<=right;x++)
      for(let y=Math.floor(Math.min(...ys)/64);y<=top;y++) {
        const id=bucket(x,y);
        if(!index.has(id))index.set(id,[]);
        index.get(id).push({key,b});
      }
  }
  return {buildings,duplicates:candidates.length-buildings.length};
}

// Positions are surveyed. Heights and evergreen silhouettes are illustrative.
export function projectTrees(packed,origin){
  const result=[];
  for(let i=0;i<packed.length;i+=3){
    const [x,y]=projectPoint([11+packed[i]/1e5,43+packed[i+1]/1e5],origin);
    result.push({x,y,form:packed[i+2]>>4,h:packed[i+2]%16});
  }
  return result;
}

function grove(mesh,trees,center,radius){
  const nearby=[];
  for(const tree of trees){
    const dx=tree.x-center[0],dy=tree.y-center[1],d=dx*dx+dy*dy;
    if(d<radius*radius)nearby.push({tree,d});
  }
  nearby.sort((a,b)=>a.d-b.d);
  for(const {tree:{x,y,h,form}} of nearby.slice(0,420)){
    const r=h*[.31,.105,.37][form],base=h*[.28,.13,.61][form];
    const leaf=form===1?[.17,.36,.24]:form===2?[.26,.44,.28]:
      Math.sin(x+y)>0?[.39,.57,.29]:[.32,.51,.28];
    const trunk=[.44,.34,.25];
    const point=(i,n,w,z)=>[x+w*Math.cos(i*2*Math.PI/n),y+w*Math.sin(i*2*Math.PI/n),z];
    for(let i=0;i<3;i++)
      mesh.quad(point(i,3,.19,0),point(i+1,3,.19,0),point(i+1,3,.13,base),point(i,3,.13,base),trunk);
    const middle=base+(h-base)*(form===1?.28:.47);
    for(let i=0;i<6;i++){
      const a=point(i,6,r,middle),b=point(i+1,6,r,middle);
      mesh.tri([x,y,base],b,a,leaf);
      mesh.tri(a,b,[x,y,h],leaf);
    }
  }
  return Math.min(nearby.length,420);
}

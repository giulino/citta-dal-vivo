// OMT sometimes packs the bridge shops and hundreds of unrelated buildings into
// one MultiPolygon. Preserve the other polygons and all of their interior rings.
export function splitBridge(features) {
  const ids=new Set(), replacements=[];
  let removed=0;
  for (const {id,properties,geometry} of features) {
    if (!Number.isSafeInteger(id) || ids.has(id) || geometry.type!=='MultiPolygon') return null;
    const keep=[];
    for (const polygon of geometry.coordinates) {
      const ring=polygon[0];
      if (!ring || ring.length<4) return null;
      const onBridge=ring.every(([lon,lat])=>{
        const x=(lon-11.25314)*80300, y=(lat-43.768015)*111200;
        return Math.abs(.887*x-.462*y)<18 && Math.abs(.462*x+.887*y)<56;
      });
      if (onBridge) removed++;
      else keep.push(polygon);
    }
    if (keep.length===geometry.coordinates.length || !keep.length) return null;
    ids.add(id);
    replacements.push({type:'Feature',properties,geometry:{type:'MultiPolygon',coordinates:keep}});
  }
  if (removed!==5 || ids.size!==2) return null;
  return {ids:[...ids],data:{type:'FeatureCollection',features:replacements}};
}

export function prepareBridge(map,water) {
  // Cover the flat road markings beneath the 3D arches, stopping at the abutments.
  const outline=[[-15,-41],[15,-41],[15,41],[-15,41],[-15,-41]].map(([x,y])=>
    [11.25314+(.887*x+.462*y)/80300,43.768015+(-.462*x+.887*y)/111200]);
  map.addSource('bridge-water',{type:'geojson',data:{type:'Feature',properties:{},
    geometry:{type:'Polygon',coordinates:[outline]}}});
  map.addLayer({id:'bridge-water',type:'fill',source:'bridge-water',minzoom:13,
    paint:{'fill-color':water}},'buildings');
  const filter=['in',['id'],['literal',[15936240,23028110]]];
  function prepare() {
    if (map.getZoom()<14 || !map.getBounds().contains([11.25314,43.768015])) return;
    const parts=splitBridge(map.querySourceFeatures('omt',{sourceLayer:'building',filter}));
    if (!parts) return;
    map.off('sourcedata',loaded);
    map.off('idle',prepare);
    map.off('moveend',prepare);
    const base=map.getStyle().layers.find(layer=>layer.id==='buildings');
    map.addSource('bridge-neighbours',{type:'geojson',data:parts.data,tolerance:0});
    map.addLayer({id:'bridge-neighbours',type:'fill-extrusion',source:'bridge-neighbours',
      minzoom:14,layout:{visibility:base.layout?.visibility??'visible'},paint:base.paint},'buildings');
    map.setFilter('buildings',['all',base.filter,['any',['<',['zoom'],14],['!',filter]]]);
  }
  function loaded(e) {
    if (e.sourceId==='omt' && e.isSourceLoaded) prepare();
  }
  map.on('sourcedata',loaded);
  map.on('idle',prepare);
  map.on('moveend',prepare);
  prepare();
}

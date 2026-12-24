import {collectBuildings,buildDistrict,mergeTiles} from './district-geometry.js';

const tiles=new Map();
let combined;
self.onmessage=({data})=>{
  const {added,keys,origin,view,version}=data;
  for(const [key,features] of added)tiles.set(key,collectBuildings(features,origin));
  for(const key of tiles.keys())if(!keys.includes(key)){
    tiles.delete(key);
    combined=null;
  }
  if(added.length || !combined)combined=mergeTiles(tiles);
  const sources={};
  for(const [key,tile] of tiles)sources[key]=tile.stats;
  const {vertices,stats}=buildDistrict(combined.buildings,view);
  stats.duplicates=combined.duplicates;
  self.postMessage({vertices,stats,sources,version,center:view.center},[vertices.buffer]);
};

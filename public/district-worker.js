import {projectTrees,collectBuildings,buildDistrict,mergeTiles} from './district-geometry.js';

const tiles=new Map();
let combined,grove;
let survey;

self.onmessage=async ({data})=>{
  const {added,keys,origin,view,version}=data;
  for(const [key,features] of added)tiles.set(key,collectBuildings(features,origin));
  for(const key of tiles.keys())if(!keys.includes(key)){
    tiles.delete(key);
    combined=null;
  }
  if(added.length || !combined)combined=mergeTiles(tiles);
  const sources={};
  for(const [key,tile] of tiles)sources[key]=tile.stats;
  if(view.zoom>=15.5 && !grove){
    survey??=import('./trees.js').then(({trees})=>projectTrees(trees,origin))
      .catch(error=>{console.warn('Tree survey unavailable',error);return [];});
    grove=await survey;
  }
  const {vertices,stats}=buildDistrict(combined.buildings,view,grove);
  stats.duplicates=combined.duplicates;
  self.postMessage({vertices,stats,sources,version,center:view.center},[vertices.buffer]);
};

import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function packTrees(data) {
  if(data.type!=='FeatureCollection'||!data.features?.length)throw Error('Empty or invalid tree survey');
  const points=new Map();
  let duplicates=0,defaultSizes=0;
  for(const {geometry,properties,id} of data.features){
    const [lon,lat]=geometry?.coordinates??[];
    if(geometry?.type!=='Point'||![lon,lat].every(Number.isFinite)||lon<11||lon>11.5||lat<43.6||lat>43.95)
      throw Error('Invalid tree position '+id);
    const x=Math.round((lon-11)*1e5),y=Math.round((lat-43)*1e5);
    const key=x+','+y;
    if(points.has(key)){duplicates++;continue;}
    const species=properties?.SPECIE||'';
    const form=/^Cupressus/i.test(species)?1:/^Pinus/i.test(species)?2:0;
    const cm=properties?.CIRCONF_CM;
    const measured=Number.isFinite(cm)&&cm>0;
    if(!measured)defaultSizes++;
    const size=measured?Math.max(4,Math.min(14,Math.round(2+Math.sqrt(cm)*.7))):7;
    points.set(key,[x,y,form*16+size]);
  }
  return {trees:[...points.values()].flat(),duplicates,defaultSizes};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {trees,...stats}=packTrees(JSON.parse(readFileSync(process.argv[2],'utf8')));
  console.log({positions:trees.length/3,...stats});
  writeFileSync(new URL('./public/trees.js',import.meta.url),
    '// Alberi © Comune di Firenze, CC BY 4.0. Derived with make-trees.js, see README.md.\nexport const trees=['+trees.join(',')+'];\n');
}

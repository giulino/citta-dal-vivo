import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { romeSlot } from './city.js';

export function slot(at) {
  const {hour,dayType}=romeSlot(at);
  return dayType+'|'+Math.floor(hour/3);
}
const segmentKey=(shape,d,period)=>JSON.stringify(['speed',shape,Math.floor(d/500),period]);
const stopKey=(stop,period)=>JSON.stringify(['dwell',stop,period]);
export class TravelMemory {
  constructor(dir) {
    this.dir=dir;
    this.file=join(dir,'travel-memory.json');
    this.values=new Map();
    this.lastUpdate=0;
    this.dirty=false;
  }
  async load() {
    try {
      const saved=JSON.parse(await readFile(this.file,'utf8'));
      if (!Array.isArray(saved.values) || !Number.isSafeInteger(saved.lastUpdate)) throw new Error('Invalid travel memory');
      const values=new Map(saved.values);
      for (const [key,x] of values) {
        if (typeof key!=='string' || !Number.isFinite(x?.mean) || x.mean<0 || x.mean>120 ||
          !Number.isInteger(x.n) || x.n<=0 || !Number.isFinite(x.at)) throw new Error('Invalid travel sample');
      }
      this.values=values;
      this.lastUpdate=saved.lastUpdate;
    } catch (err) { if (err.code!=='ENOENT') throw err; }
    return this.values.size+' travel profiles';
  }
  async save(now) {
    if (!this.dirty) return;
    for (const [key,x] of this.values) if (now-x.at>60*86400) this.values.delete(key);
    const data=JSON.stringify({values:[...this.values],lastUpdate:this.lastUpdate});
    this.dirty=false;
    try {
      await mkdir(this.dir,{recursive:true});
      await writeFile(this.file+'.part',data);
      await rename(this.file+'.part',this.file);
    } catch (err) { this.dirty=true; throw err; }
  }
  add(key,value,at) {
    const prev=this.values.get(key);
    const n=prev ? Math.min(prev.n+1,20) : 1;
    const mean=prev ? prev.mean+(value-prev.mean)/n : value;
    this.values.set(key,{mean,n,at});
    this.dirty=true;
  }
  segment(shape,start,end,from,to) {
    const dt=to-from, distance=end-start, speed=distance/dt;
    // Sparse fixes may span several blocks. Never attribute a long journey to its final block.
    if (!shape || ![start,end,from,to].every(Number.isFinite) || dt<15 || dt>600 ||
        distance<75 || speed<0.5 || speed>18 || Math.floor(start/500)!==Math.floor(end/500)) return;
    this.add(segmentKey(shape,start,slot(to)),speed,to);
  }
  observeStops(updates,now) {
    if (!Number.isSafeInteger(updates.at) || updates.at<=this.lastUpdate || updates.at>now+60 || now-updates.at>600) return;
    for (const trip of updates.map.values()) {
      if (trip.cancelled) continue;
      for (const x of trip.stops) {
        if (x.skipped || !x.stop || !x.arrSeen || !x.depSeen || !Number.isFinite(x.arrTime) || !Number.isFinite(x.depTime) ||
          x.depTime<=Math.max(this.lastUpdate,updates.at-600) || x.depTime>updates.at || x.depTime>now) continue;
        const dwell=x.depTime-x.arrTime;
        if (dwell>=0 && dwell<=120) this.add(stopKey(x.stop,slot(x.arrTime)),dwell,x.depTime);
      }
    }
    this.lastUpdate=updates.at;
  }
  estimate(key,now) {
    const x=this.values.get(key);
    return x?.n>=5 && now>=x.at && now-x.at<=60*86400 ? x.mean : null;
  }
  speed(shape,d,period,now) { return this.estimate(segmentKey(shape,d,period),now); }
  dwell(stop,arr,now) { return this.estimate(stopKey(stop,slot(arr)),now); }
}

// Flag proximity only when both vehicles serve the same direction and stop.
export function markPairs(vehicles) {
  const groups=new Map();
  for (const v of vehicles) {
    if (!v.id.startsWith('bus:') || !v.line || !v.dest || !v.path || !v.nextStopId ||
        !Number.isFinite(v.nextAt) || !Number.isFinite(v.d)) continue;
    const key=JSON.stringify([v.path,v.line,v.dest,v.nextStopId]);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(v);
  }
  for (const group of groups.values()) {
    group.sort((a,b)=>a.nextAt-b.nextAt);
    for (let i=0;i<group.length;i++) for (let j=i+1;j<group.length;j++) {
      const a=group[i],b=group[j];
      if (b.nextAt-a.nextAt>60) break;
      if (Math.abs(a.d-b.d)<=250) a.closePair=b.closePair=true;
    }
  }
}

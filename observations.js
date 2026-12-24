import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dist } from './gtfs.js';

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Europe/Rome', day:'2-digit', month:'2-digit', year:'numeric',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});

// The city publishes Florence wall times without a UTC offset. Match only the
// last 15 minutes, including across midnight and the daylight-saving boundary.
export function parkingSnapshot(data, bbox, now) {
  if (!Array.isArray(data?.features) || !data.features.length) throw new Error('Empty parking feed');
  const recent = new Map(), [w,s,e,n] = bbox;
  for (let minute = Math.floor(now/60); minute*60 >= now-900; minute--) {
    const p = Object.fromEntries(clock.formatToParts(minute*60000).map(x=>[x.type,x.value]));
    recent.set([p.day,p.month,p.year].join('-')+' '+p.hour+':'+p.minute,minute*60);
  }
  const lots = [], seen = new Set();
  let rejected = 0;
  for (const f of data.features) {
    const p = f?.properties, point = f?.geometry;
    const [lon,lat] = Array.isArray(point?.coordinates) ? point.coordinates : [];
    if (point?.type !== 'Point' || !Number.isFinite(lon) || !Number.isFinite(lat) ||
        lon<w || lon>e || lat<s || lat>n || !Number.isSafeInteger(p?.id) ||
        typeof p.nome !== 'string' || !p.nome.trim() || seen.has(p.id)) {
      rejected++; continue;
    }
    seen.add(p.id);
    const at = recent.get(p.aggiornamento), free = p.posti_liberi;
    const valid = Number.isSafeInteger(free) && free >= 0 &&
      Number.isSafeInteger(p.posti_disponibili) && free <= p.posti_disponibili;
    lots.push({ id:p.id, name:p.nome.trim(), lon, lat, at:at ?? null,
      free:valid && at != null ? free : null, issue:at == null ? 'stale' : !valid ? 'inconsistent' : null });
  }
  if (!lots.length) throw new Error('No valid parking locations');
  return {lots,rejected};
}

// Old rows have only [checkedAt,error,heldError]. New rows also include
// public line name, local three-hour slot and the paired no-filter error, if applicable.
const limit=100000;
const validDistance=x=>Number.isSafeInteger(x) && x>=0;
const validBase=row=>Array.isArray(row) && row.slice(0,3).every(validDistance) &&
  (row.length===3 || ([6,9].includes(row.length) && typeof row[3]==='string' && row[3].length<=100 &&
    Number.isInteger(row[4]) && row[4]>=0 && row[4]<8 && (row[5]===null || validDistance(row[5])) &&
    (row.length===6 || (row[5]===null && validDistance(row[6]) && validDistance(row[7]) &&
      typeof row[8]==='boolean' && row[1]===row[row[8]?7:6]))));
// Optional final tag keeps sparse-route and terminal observations separate
// from historical rows, for which the leg type is unknown.
const tagged=row=>row.length===7 || row.length===10;
const validRow=row=>Array.isArray(row) && (tagged(row)
  ? (['long','origin'].includes(row.at(-1)) || (row.length===10 && row[9]==='express')) && validBase(row.slice(0,-1))
  : validBase(row));
const romeHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',hourCycle:'h23',hour:'2-digit'});
const median=values=>{
  values.sort((a,b)=>a-b);
  return (values[(values.length-1)>>1]+values[values.length>>1])/2;
};
function scoreGroup(rows,reference,estimate=1) {
  const count=rows.length, batches=new Set(rows.map(row=>row[0])).size;
  if (count<30 || batches<3) return {count,batches};
  const errors=rows.map(row=>row[estimate]);
  const result={count,batches,median:median(errors),baseline:median(rows.map(row=>row[reference])),
    p90:errors[Math.ceil(count*.9)-1],better:0,tied:0,worse:0};
  for (const row of rows) {
    const delta=row[estimate]-row[reference];
    result[delta<0?'better':delta>0?'worse':'tied']++;
  }
  return result;
}
const timeSlot=now=>Math.floor(Number(romeHour.format(now*1000))/3);
const calibrationKey=(line,slot)=>JSON.stringify([line,slot]);

// Decide using only matched GPS fixes already known at prediction time.
// Evaluate the same two alternatives even after switching the displayed one.
export function preferMotion(rows) {
  if (rows.length<30 || new Set(rows.map(row=>row[0])).size<5) return false;
  const stats=scoreGroup(rows,6,7);
  const standard=rows.map(row=>row[6]).sort((a,b)=>a-b);
  if (stats.baseline-stats.median<Math.max(5,stats.baseline*.1) ||
      stats.p90>standard[Math.ceil(rows.length*.9)-1] || stats.better<=stats.worse) return false;
  // Check the latest two refreshes separately to avoid relying on old gains.
  const times=[...new Set(rows.map(row=>row[0]))].sort((a,b)=>b-a);
  const recent=rows.filter(row=>row[0]>=times[1]);
  return median(recent.map(row=>row[7]-row[6]))<=0;
}

export class PredictionChecks {
  constructor(dir) {
    this.file = join(dir,'prediction-errors.json');
    this.dir = dir;
    this.samples = [];
    this.errors = [];
  }
  async load() {
    try {
      const data = JSON.parse(await readFile(this.file,'utf8'));
      if (!Array.isArray(data) || !data.every(validRow)) throw new Error('Invalid prediction history');
      this.errors = data.slice(-limit);
    } catch (err) { if (err.code !== 'ENOENT') throw err; }
  }
  calibration(now) {
    const minute=Math.floor(now/60);
    if (this.policy?.rows===this.errors && this.policy.minute===minute && this.policy.at<=now) return this.policy;
    const byKey=new Map(), active=new Set(), express=new Set();
    for (const row of this.errors) {
      if (row.length<9 || !row[3] || row[0]>=now || now-row[0]>=604800) continue;
      const key=calibrationKey(row[3],row[9]==='express'?'express':row[4]);
      if (!byKey.has(key)) byKey.set(key,[]);
      byKey.get(key).push(row);
    }
    for (const [key,rows] of byKey) {
      if (!preferMotion(rows)) continue;
      if (rows[0][9]==='express') {
        const outliers=i=>rows.filter(row=>row[i]>1000).length;
        if (outliers(7)<=outliers(6)) express.add(rows[0][3]);
      } else active.add(key);
    }
    this.policy={rows:this.errors,minute,at:now,slot:timeSlot(now),active,express};
    return this.policy;
  }
  useExpress(line,now) {
    return this.calibration(now).express.has(line.trim());
  }
  useMotion(line,now) {
    const {slot,active}=this.calibration(now);
    return active.has(calibrationKey(line.trim(),slot));
  }
  async observe(vehicles, fixes, now, withoutFilter=new Map(), motion=new Map()) {
    const points = new Map();
    for (const v of vehicles) {
      if (!v.id.startsWith('bus:') || (!['kinematic','corridor','predicted'].includes(v.source) &&
          !(v.source==='gps' && motion.get(v.id)?.express))) continue;
      const fix = fixes.get(v.id.slice(4));
      if (!fix?.trip || now-fix.at < 60 || fix.at !== v.at) continue;
      points.set(fix.id,{trip:fix.trip,date:fix.date,at:fix.at,xy:[v.lon,v.lat],base:[fix.lon,fix.lat],
        line:typeof v.line==="string" ? v.line.trim().slice(0,100) : "",alt:withoutFilter.get(v.id),motion:motion.get(v.id),tag:motion.get(v.id)?.express ? "express" : v.originAt ? "origin" : v.longLeg ? "long" : null});
    }
    this.samples = this.samples.filter(x=>now-x.time <= 630);
    const latest = this.samples.at(-1);
    const added = [], slots=new Map();
    if (latest) for (const fix of fixes.values()) {
      const prior = latest.fixes.get(fix.id);
      if (!prior || prior.at >= fix.at || fix.at > now) continue;
      const sample = this.samples.findLast(x=>x.time < fix.at);
      if (!sample || fix.at-sample.time > 20) continue;
      const point = sample.points.get(fix.id);
      if (!point || point.trip !== fix.trip || point.date !== fix.date || point.at !== prior.at) continue;
      const xy = [fix.rawLon ?? fix.lon,fix.rawLat ?? fix.lat];
      const error = Math.round(dist(point.xy,xy)), baseline = Math.round(dist(point.base,xy));
      if (!slots.has(sample.time)) slots.set(sample.time,timeSlot(sample.time));
      const alt=point.alt ? Math.round(dist(point.alt,xy)) : null;
      const row=[Math.floor(now),error,baseline,point.line,slots.get(sample.time),alt];
      if (point.motion) {
        const {other,used}=point.motion;
        const paired=Math.round(dist(other,xy));
        row.push(used?paired:error,used?error:paired,used);
      }
      if (point.tag) row.push(point.tag);
      if (!validRow(row)) throw new Error('Invalid comparison');
      added.push(row);
    }
    this.samples.push({time:now,points,fixes:new Map([...fixes].map(([id,v])=>[id,{at:v.at}]))});
    if (!added.length) return;
    this.errors = this.errors.concat(added).slice(-limit).filter(row=>now-row[0]<7*86400);
    await mkdir(this.dir,{recursive:true});
    await writeFile(this.file+'.part',JSON.stringify(this.errors));
    await rename(this.file+'.part',this.file);
  }
  breakdown(now) {
    const groups=new Map();
    const add=(line,slot,row)=>{
      const key=JSON.stringify([line,slot]);
      if (!groups.has(key)) groups.set(key,{line,slot,rows:[]});
      groups.get(key).rows.push(row);
    };
    groups.set(JSON.stringify(['',-1]),{line:'',slot:-1,rows:[]});
    let legacy=0,unlabelled=0;
    for (const row of this.errors) {
      if (row[0]>now || now-row[0]>=7*86400) continue;
      if (row.length===3) { legacy++; continue; }
      const line=row[3],slot=row[4];
      add('',-1,row); add('',slot,row);
      if (line) { add(line,-1,row); add(line,slot,row); }
      else unlabelled++;
    }
    const {active,express}=this.calibration(now);
    return {legacy,unlabelled,active:active.size,groups:[...groups.values()].map(({line,slot,rows})=>{
      const paired=rows.filter(row=>row.length>=9 && row[9]!=='express');
      const legStats=tag=>{
        const group=rows.filter(row=>tagged(row) && (row.at(-1)===tag || (tag==='long' && row[9]==='express')));
        return {count:group.length,over1000:group.filter(row=>row[1]>1000).length};
      };
      return {line,slot,longLegs:legStats('long'),origins:legStats('origin'),model:scoreGroup(rows,2),kalman:scoreGroup(rows.filter(row=>row[5]!==null),5),
        express:scoreGroup(rows.filter(row=>row[9]==='express'),6,7),expressEnabled:express.has(line),
        motion:scoreGroup(paired,6,7),enabled:active.has(calibrationKey(line,slot)),
        within100:rows.filter(row=>row[1]<=100).length,over1000:rows.filter(row=>row[1]>1000).length};
    })};
  }
  trend(now) {
    const rows=this.errors.slice(-5000).filter(([at])=>at<=now && now-at<7*86400);
    const batches=new Map();
    for (const [at,error] of rows) {
      if (!batches.has(at)) batches.set(at,[]);
      batches.get(at).push(error);
    }
    const percentile=(values,p)=>values.sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];
    const recent=[...batches].slice(-12).map(([at,errors])=>({at,count:errors.length,median:median(errors)}));
    return {batches:batches.size,recent,p90:rows.length>=100?percentile(rows.map(row=>row[1]),.9):null};
  }
  summary(now) {
    const rows = this.errors.slice(-5000).filter(([at])=>at<=now && now-at<7*86400);
    const middle = i => median(rows.map(row=>row[i]));
    return rows.length < 100 ? {count:rows.length} :
      {count:rows.length,median:middle(1),baseline:middle(2),last:rows.at(-1)[0]};
  }
}

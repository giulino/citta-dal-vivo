import { dist, project, runs, serviceDay } from './gtfs.js';

// A named tram stop can have separate IDs for the two platforms.
const tramIndexes = new WeakMap();
export function tramPlatforms(data,id) {
  let index=tramIndexes.get(data);
  if (!index) {
    index=new Map();
    for (const trip of data.trips.values()) for (const s of trip.stops) index.set(s.id,s);
    tramIndexes.set(data,index);
  }
  const stop=index.get(id), ids=new Set([id]);
  if (stop?.name) for (const s of index.values()) {
    if (s.name===stop.name && dist([s.lon,s.lat],[stop.lon,stop.lat])<=120) ids.add(s.id);
  }
  return ids;
}

// GTFS service days start at noon minus twelve hours, which can differ from
// civil midnight on the clock-change dates. Find the actual date boundary.
function midnight(day) {
  let t=day.start;
  if (serviceDay(t*1000).date!==day.date) t+=3600;
  if (serviceDay((t-3600)*1000).date===day.date) t-=3600;
  return t;
}
export function calendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const stamp=Date.parse(value+'T12:00:00Z');
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10)!==value) return null;
  return stamp;
}
function bounds(services) {
  let firstDay=null,lastDay=null;
  function include(d) {
    if (!/^\d{8}$/.test(d)) return;
    if (!firstDay || d<firstDay) firstDay=d;
    if (!lastDay || d>lastDay) lastDay=d;
  }
  for (const s of services.values()) {
    if (s.week?.some(Boolean)) {include(s.start);include(s.end);}
    for (const d of s.add) include(d);
  }
  return {firstDay,lastDay};
}
export function stopRoutes(feeds, stopId, now=Date.now()/1000, date=null) {
  const bus=stopId.startsWith('bus:'), id=bus?stopId.slice(4):stopId;
  const data=bus?feeds.bus.data:feeds.sched.get('tram')?.data;
  if (!data?.services) return null;
  const anchor=date??now*1000;
  const days=[1,0,-1].map(back=>serviceDay(anchor,back));
  const start=date==null?now:midnight(days[1]);
  const tomorrow=midnight(days[2]), end=midnight(serviceDay(anchor,-2));
  const groups=new Map();
  const updates=bus?feeds.bus.delays:feeds.sched.get('tram').updates;
  const live=feeds.fresh(updates,now,bus?feeds.c.bus.maxAgeSec:undefined);
  function add(trip,tripId,seconds,path,from,platform) {
    const line=(bus?data.routes.get(trip.route):trip.line) || trip.route;
    const dest=trip.headsign || 'Direzione non indicata';
    const key=JSON.stringify([line,dest]);
    if (!groups.has(key)) groups.set(key,{line,dest,days:[new Set(),new Set()],paths:new Map()});
    const group=groups.get(key);
    if (path && !group.paths.has(path)) group.paths.set(path,{id:path,from,days:[false,false]});
    if (!Number.isFinite(seconds)) return;
    for (const day of days) {
      const time=day.start+seconds;
      if (time<start || time>=end || !runs(data.services,trip.service,day)) continue;
      const update=live && updates.map.get(tripId+'|'+day.date);
      if (update && (update.cancelled || update.stops.some(s=>s.stop===platform && s.skipped))) continue;
      const i=time>=tomorrow?1:0;
      group.days[i].add(time);
      if (path) group.paths.get(path).days[i]=true;
    }
  }
  if (bus) {
    const stop=data.stops.get(id);
    if (!stop) return null;
    const calls=data.calls?.[id] || [], offsets=new Map();
    for (let i=0;i<calls.length;i+=2) {
      const tripId=data.tripIds[calls[i]], trip=data.trips.get(tripId);
      const shape=data.paths.get(trip.shape);
      if (shape && !offsets.has(shape)) offsets.set(shape,project(shape,stop.at,0,Infinity).at);
      add(trip,tripId,calls[i+1],shape?'bus:'+trip.shape:null,offsets.get(shape),id);
    }
  } else {
    const ids=tramPlatforms(data,id);
    for (const t of data.trips.values()) for (const st of t.stops) {
      if (!ids.has(st.id) || st===t.stops.at(-1)) continue;
      const path=data.paths.indexOf(t.path);
      add(t,t.id,st.dep??st.arr,path<0?null:'tram:'+data.version+'-'+path,st.at,st.id);
    }
  }
  const routes=[...groups.values()].map(g=>({
    line:g.line,dest:g.dest,days:g.days.map(set=>[...set].sort((a,b)=>a-b)),paths:[...g.paths.values()]
  }));
  routes.sort((a,b)=>a.line.localeCompare(b.line,'it',{numeric:true}) || a.dest.localeCompare(b.dest,'it'));
  return {routes,dates:days.slice(1).map(d=>d.date),...bounds(data.services),today:serviceDay(now*1000).date,now};
}

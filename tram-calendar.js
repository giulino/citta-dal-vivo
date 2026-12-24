import { runs, serviceDay } from './gtfs.js';

export function gestResources(catalog) {
  if (catalog?.success !== true || !Array.isArray(catalog.result?.resources)) throw new Error('Invalid regional catalogue');
  return catalog.result.resources.filter(r=>{
    if (!/^gest(?:[ ._-]+\d{4})?[ ._-]+(?:gtfs|zip)$/i.test(r?.name)) return false;
    try {
      const u = new URL(r.url);
      return u.origin==='https://dati.toscana.it' && !u.username && !u.password &&
        /^\/dataset\/[\w-]+\/resource\/[\w-]+\/download\/[\w.-]+$/i.test(u.pathname);
    } catch { return false; }
  }).sort((a,b)=>String(b.last_modified).localeCompare(String(a.last_modified))).map(r=>r.url);
}

export function available(data,day) {
  if (!data?.services || !data.trips) return false;
  for (const trip of data.trips.values()) if (runs(data.services,trip.service,day)) return true;
  return false;
}

export function validateTram(next,previous,now=Date.now()) {
  const today = serviceDay(now);
  if (!next.trips.size || !/^\d{8}$/.test(next.lastDay) || next.lastDay<today.date)
    throw new Error('Expired or incomplete tram feed');
  if (previous && previous.lastDay>next.lastDay) throw new Error('Shorter tram calendar');
  if (!available(next,today)) throw new Error('No active tram trips today');
  // Guard the handover to a new calendar without generating any extra trips.
  for (let i=1;previous && i<=7;i++) {
    const day=serviceDay(now,-i);
    if (available(previous,day) && !available(next,day)) throw new Error('Missing tram service on '+day.date);
  }
}

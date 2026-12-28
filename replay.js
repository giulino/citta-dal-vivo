import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gzip, gunzip } from 'node:zlib';

const pack = promisify(gzip), unpack = promisify(gunzip);
const minuteNow = () => Math.floor(Date.now()/60000);
const retention = 7*1440;
export class Replay {
  constructor(dir) {
    this.dir = dir;
    this.index = new Set();
    this.pending = new Map();
  }
  file(minute) { return join(this.dir, minute+'.json.gz'); }
  async load(now = minuteNow()) {
    await mkdir(this.dir,{recursive:true});
    for (const name of await readdir(this.dir)) {
      if (/^[1-9]\d{0,10}\.json\.gz$/.test(name)) this.index.add(Number(name.split('.')[0]));
    }
    await this.prune(now);
  }
  async prune(now) {
    for (const minute of this.index) if (minute <= now-retention) {
      await unlink(this.file(minute)).catch(err=>{if (err.code !== 'ENOENT') throw err;});
      this.index.delete(minute);
    }
  }
  times(now=minuteNow()) {
    return [...this.index].filter(m=>m<=now && m>now-retention).sort((a,b)=>a-b);
  }
  async read(minute,now=minuteNow()) {
    if (!this.index.has(minute) || minute>now || minute<=now-retention) return null;
    return unpack(await readFile(this.file(minute)));
  }
  async record(vehicles,minute=minuteNow()) {
    const rows=vehicles.filter(v=>v.source!=='crowd').map(v=>
      [v.mode,v.line,v.operator,+v.lon.toFixed(5),+v.lat.toFixed(5),Math.round(v.bearing||0),v.delay,...(v.dest || v.number ? [v.dest || '',String(v.number || '')] : [])]);
    if (rows.length) await this.save(minute,rows);
    await this.prune(minute);
  }
  async save(minute,rows) {
    if (this.index.has(minute)) return;
    if (this.pending.has(minute)) return this.pending.get(minute);
    if (!Number.isSafeInteger(minute) || minute<=0 || !Array.isArray(rows) || !rows.length ||
        rows.some(r=>!Array.isArray(r) || ![7,9].includes(r.length) || !r.slice(7).every(x=>typeof x==='string') || !['bus','tram','train'].includes(r[0]) ||
          ![r[1],r[2]].every(x=>x==null||typeof x==='string') || !r.slice(3,6).every(Number.isFinite) ||
          (r[6]!=null && !Number.isFinite(r[6])))) throw new Error('Invalid replay frame');
    const file=this.file(minute);
    const job = (async()=>{
      await writeFile(file+'.part',await pack(JSON.stringify(rows)));
      await rename(file+'.part',file);
      this.index.add(minute);
    })();
    this.pending.set(minute,job);
    try { await job; } finally { this.pending.delete(minute); }
  }
}

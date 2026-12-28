import {punctuality} from './public/delay-summary.js';

const dateFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'});
export function addFrame(lines,rows,minute) {
  for (const [mode,line,operator,,,,seconds] of rows) {
    const kind=punctuality(seconds);
    if (!line || (kind!=='late' && kind!=='early')) continue;
    const key=JSON.stringify([mode,operator,line]);
    if (!lines.has(key)) lines.set(key,{mode,line,operator});
    const entry=lines.get(key);
    if (!entry[kind] || Math.abs(seconds)>Math.abs(entry[kind].seconds)) entry[kind]={seconds,minute};
  }
}

// Cache completed hours. Only an hour whose available minutes changed needs rereading.
export function historyStats(replay) {
  const hours=new Map();
  async function read(minutes) {
    const lines=new Map();
    let failed=0;
    for (const minute of minutes) {
      try {
        const frame=await replay.read(minute);
        if (!frame) throw Error('Missing frame');
        addFrame(lines,JSON.parse(frame),minute);
      } catch { failed++; }
    }
    return {lines:[...lines.values()],failed};
  }
  return async ()=>{
    const groups=new Map();
    for (const minute of replay.times()) {
      const hour=Math.floor(minute/60);
      if (!groups.has(hour)) groups.set(hour,[]);
      groups.get(hour).push(minute);
    }
    for (const h of hours.keys()) if (!groups.has(h)) hours.delete(h);
    const result=[];
    for (const [hour,minutes] of groups) {
      const signature=minutes.join(',');
      if (hours.get(hour)?.signature!==signature) hours.set(hour,{signature,job:read(minutes)});
      const record=await hours.get(hour).job;
      result.push({...record,date:dateFmt.format(minutes[0]*60000),frames:minutes.length});
    }
    return result;
  };
}

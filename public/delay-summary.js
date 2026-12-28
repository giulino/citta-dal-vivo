// Feed delays are seconds. Missing observations are not evidence of punctuality.
export const isLate = seconds => Number.isFinite(seconds) && seconds >= 300;

export function delaySummary(records, mode = null) {
  let total = 0, known = 0, late = 0;
  for (const {mode: kind, v} of records) {
    if (mode && mode !== kind) continue;
    total++;
    if (Number.isFinite(v.delay)) known++;
    if (isLate(v.delay)) late++;
  }
  return {late, known, total};
}

// Use the stop board's one-minute tolerance. Five minutes marks a major delay.
export function punctuality(seconds) {
  if (!Number.isFinite(seconds)) return 'unknown';
  return seconds>=60?'late':seconds<=-60?'early':'onTime';
}
export const statusColor={late:'#d5092c',early:'#087e8c',onTime:'#30343c',unknown:'#818791'};
export function deviation(seconds) {
  const state=punctuality(seconds);
  if (state==='unknown') return 'N.d.';
  if (state==='onTime') return 'In orario';
  return (seconds>0?'+':'−')+Math.round(Math.abs(seconds)/60)+' min';
}

export function linePeaks(days,mode,kind) {
  const best=new Map();
  for (const day of days) for (const line of day.lines) {
    if (mode && mode!==line.mode || !line[kind]) continue;
    const key=JSON.stringify([line.mode,line.operator,line.line]);
    const peak=line[kind];
    if (!best.has(key) || Math.abs(peak.seconds)>Math.abs(best.get(key).seconds))
      best.set(key,{mode:line.mode,line:line.line,operator:line.operator,...peak});
  }
  return [...best.values()].sort((a,b)=>Math.abs(b.seconds)-Math.abs(a.seconds));
}

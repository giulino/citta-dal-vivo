export const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function matches(v, query) {
  if (!query) return true;
  const line = fold(v.line), number = fold(v.number);
  if (/^\d+$/.test(query)) return line === query || number === query;
  return fold([line, number, v.dest].join(' ')).includes(query);
}

export function suggestions(items, query) {
  const ranked = [];
  for (const item of items) {
    const label = fold(item.label);
    const rank = label === query ? 0 : label.startsWith(query) ? 1 :
      label.includes(query) || fold(item.alias).includes(query) ? 2 : -1;
    if (rank !== -1) ranked.push({ item, rank });
  }
  return ranked.sort((a,b) => a.rank - b.rank).slice(0, 8).map(r => r.item);
}

export function reserve(boxes, x, y, width, height, gap) {
  if (boxes.some(([l,t,r,b]) => x < r && x + width > l && y < b && y + height > t)) return false;
  boxes.push([x-gap, y-gap, x+width+gap, y+height+gap]);
  return true;
}

// When a reminder's arrival time moves: five minutes before it, or right away if that moment has passed.
// One set inside the last five minutes keeps firing at the arrival itself.
export function movedDue(alarm, expected, now) {
  const early = expected - 300;
  return early > now ? early : alarm.due < alarm.expected ? now : expected;
}

// The operator notice covers New Year's Eve, including departures past midnight.
export function gestNotice(lang,now=Date.now()) {
  const it=lang==='it';
  if (now>=Date.parse('2026-12-17T00:00:00+01:00') && now<Date.parse('2027-01-02T03:00:00+01:00')) {
    return {
      label:it?'GEST · Tram tutta la notte tra il 31 dicembre e il 1° gennaio':'GEST · All-night trams on New Year’s Eve',
      url:it?'https://www.gestramvia.it/tramvia-gli-orari-del-servizio-durante-le-festivita-natalizie/':'https://www.gestramvia.it/florence-tramway-service-timetables-during-the-christmas-holidays/?lang=en'
    };
  }
  return {label:it?'GEST · Orari ufficiali':'GEST · Official timetables',
    url:it?'https://www.gestramvia.it/orari/':'https://www.gestramvia.it/timetables/?lang=en'};
}

// Distances are absolute along the entire trip even if the API clips the path.
export function routeSections({points,cum},d) {
  if (!points || points.length<2 || cum?.length!==points.length) return [];
  if (!Number.isFinite(d) || d<=cum[0]) return [{kind:'route',coordinates:points}];
  if (d>=cum.at(-1)) return [{kind:'done',coordinates:points}];
  const i=cum.findIndex(x=>x>=d);
  if (i<1) return [];
  const f=(d-cum[i-1])/(cum[i]-cum[i-1]);
  const cut=points[i].map((value,k)=>points[i-1][k]+f*(value-points[i-1][k]));
  return [{kind:'done',coordinates:[...points.slice(0,i),cut]},
    {kind:'route',coordinates:[cut,...points.slice(cum[i]===d?i+1:i)]}];
}

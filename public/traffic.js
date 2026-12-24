export const roads = {
  it:{
    site:'Cantiere tramvia',siteNote:'Area indicativa dei lavori per la linea 3.2.1. Il punto rosso indica il cantiere, anche quando il traffico scorre.',
    title:'Traffico e cantieri', slow:'Tratti lenti', works:'Cantieri Tramvia 3.2.1',
    legend:['Scorrevole','Lento','Molto lento'],
    stopped:'Bus fermo da almeno 30 s secondo gli ultimi dati GPS.', detour:'GPS fuori percorso. Posizione rilevata senza proiezione sulla linea.',
    note:'Velocità dei bus negli ultimi 15 min. Rosso solo con almeno due corse lente e mediana sotto 9,4 km/h. I tratti più tenui hanno un solo riscontro. Senza linea mancano dati sufficienti.',
    nearby:'Zone lente entro 800 m · GPS bus', sample:'corsa osservata', samples:'corse osservate', missing:'Nessun rallentamento rilevato. Copertura variabile.',
    forecast:'Velocità bus stimata', detail:'Stima sperimentale basata sulla velocità locale e sul profilo orario delle linee. — indica dati insufficienti.',
    official:'Viabilità · Comune di Firenze', near:'Vicino a', gone:'Rilevazione scaduta o zona non più segnalata.', all:'Tutte le zone', heavy:'Bus molto lenti', light:'Bus rallentati',
    outlook:'Velocità bus per zona', smooth:'Scorrevole', moderate:'Rallentamenti locali', congested:'Bus lenti in più zone',
    waiting:'In attesa di misure GPS recenti. Traffico non valutabile.', areas:'zone', share:'zone lente su quelle osservate', unavailable:'Avvisi del gestore non disponibili per le linee attive.', scope:'Avvisi sulle linee rilevate in zona. La deviazione può essere altrove lungo il percorso.', incidents:'Avvisi e segnalazioni', noIncidents:'Nessun evento attivo segnalato.'
  },
  en:{
    site:'Tram works',siteNote:'Approximate work area for tram line 3.2.1. The red marker indicates construction even when traffic is flowing.',
    title:'Traffic and works', slow:'Slow segments', works:'Tram 3.2.1 works',
    legend:['Flowing','Slow','Very slow'],
    stopped:'Recent GPS fixes indicate a stop of at least 30 s.', detour:'GPS off route. Showing the measured position.',
    note:'Bus speeds over the last 15 min. Red requires two slow trips and a median below 9.4 km/h. Faint lines have only one observation. Gaps indicate insufficient data.',
    nearby:'Slow areas within 800 m · bus GPS', sample:'observed trip', samples:'observed trips', missing:'No slowdowns detected. Coverage varies.',
    forecast:'Estimated bus speed', detail:'Experimental estimate based on local speeds and hourly route profiles. — means insufficient data.',
    official:'Road information · City of Florence', near:'Near', gone:'Reading expired or area no longer flagged.', all:'All areas', heavy:'Very slow buses', light:'Slow buses',
    outlook:'Bus speeds by area', smooth:'Smooth flow', moderate:'Local slowdowns', congested:'Slow buses in multiple areas',
    waiting:'Waiting for recent GPS readings. Traffic cannot be assessed yet.', areas:'areas', share:'slow areas among observed areas', unavailable:'Operator notices unavailable for active routes.', scope:'Notices for routes seen locally. Diversions can occur elsewhere along the route.', incidents:'Notices and reports', noIncidents:'No active disruptions reported.'
  }
};
export function distanceTo(item,[lon,lat]) {
  return Math.hypot((item.lon-lon)*80400,(item.lat-lat)*111320);
}
export function nearCamera(item,features) {
  return features.filter(f=>f.geometry?.type!=='LineString' && !f.properties.roadwork && typeof f.geometry?.coordinates?.[0]==='number' && distanceTo(item,f.geometry.coordinates)<=800);
}


export function trafficStatus(outlook,lang) {
  if (!outlook?.activeCells) return roads[lang].waiting;
  return outlook.slowCells===0 ? roads[lang].missing : null;
}

// The municipal feed represents construction areas by points. Keep these
// distinct from the directional speed samples in the same GeoJSON response.
export function workSites(features) {
  return features.filter(f=>f?.properties?.roadwork===1 && f.geometry?.type==='Point' &&
    Array.isArray(f.geometry.coordinates) && f.geometry.coordinates.length===2 &&
    f.geometry.coordinates.every(Number.isFinite));
}

export function barrierIcon() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=84;
  const g=canvas.getContext('2d');
  g.scale(3,3);
  g.fillStyle='#d32636';
  g.strokeStyle='#fff';
  g.lineWidth=2;
  g.beginPath(); g.arc(14,14,12.5,0,Math.PI*2); g.fill(); g.stroke();
  g.fillStyle='#fff';
  for (const x of [8,18]) {
    g.fillRect(x,14,2,6);
    g.fillRect(x-1,19,4,1.5);
  }
  g.beginPath(); g.roundRect(5.5,8.5,17,7,1); g.fill();
  g.fillStyle='#d32636';
  for (const x of [7,12.5,18]) {
    g.beginPath();g.moveTo(x,14.5);g.lineTo(x+2,9.5);
    g.lineTo(x+4,9.5);g.lineTo(x+2,14.5);g.fill();
  }
  return canvas;
}

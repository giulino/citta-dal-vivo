// Smart favorite-line anomaly detector: alerts riders when a saved line hits
// a severe delay (>= 6 min), service disruption/diversion, or possible bunching.
const COOLDOWN_MS = 15 * 60 * 1000;

export const smartText = {
  en: {
    recent:'Alerts in the last 15 minutes', more:'More in Favorites', toggle: 'Smart alerts for favorite lines',
    toggleNote: 'While the app is open, notify when a saved line has ≥ 6 min delay, disruption, or bunching.',
    delay: (line, min) => `Line ${line}: ${min} min late`,
    disruption: (line, kind) => `Line ${line}: ${kind === 'strike' ? 'service disruption' : kind === 'diversion' ? 'route diversion' : 'roadworks slowdown'}`,
    bunching: line => `Line ${line}: possible bus bunching`
  },
  it: {
    recent:'Avvisi degli ultimi 15 minuti', more:'Altri nei preferiti', toggle: 'Avvisi intelligenti sulle linee preferite',
    toggleNote: 'Con l’app aperta, avvisa se una linea salvata ha ≥ 6 min di ritardo, deviazioni o accodamenti.',
    delay: (line, min) => `Linea ${line}: ${min} min di ritardo`,
    disruption: (line, kind) => `Linea ${line}: ${kind === 'strike' ? 'disagio servizio' : kind === 'diversion' ? 'deviazione percorso' : 'rallentamenti per cantieri'}`,
    bunching: line => `Linea ${line}: possibile accodamento bus`
  }
};

export function checkFavoriteAlerts(favorites, vehicles, cooldowns, nowMs = Date.now(), lang = 'en') {
  const txt = smartText[lang] || smartText.en;
  const savedLines=(favorites || []).filter(f=>f?.kind==='line' && f.line);
  // Prune expired cooldown entries
  for (const [k, at] of cooldowns) if (nowMs - at >= COOLDOWN_MS) cooldowns.delete(k);

  const alerts = [];
  for (const v of vehicles || []) {
    const line = String(v?.line || '').toUpperCase();
    if (!line || !savedLines.some(f=>String(f.line).toUpperCase()===line &&
        (!f.mode || f.mode===v.mode) && (f.alias==null || f.alias===(v.dest||'')) &&
        (f.mode!=='train' || !f.number || String(f.number)===String(v.number)))) continue;
    const emit=(line,kind,text)=>{
      const key=JSON.stringify([v.mode,line,v.number,v.dest,kind]);
      if (cooldowns.has(key)) return;
      cooldowns.set(key,nowMs);
      alerts.push({key,line,kind,text:v.dest?text+' → '+v.dest:text,at:nowMs});
    };
    if (Number.isFinite(v.delay) && v.delay >= 360) {
      emit(line, 'delay', txt.delay(v.line, Math.round(v.delay / 60)));
    }
    const dis = (v.factors || []).find(f => f === 'strike' || f === 'diversion' || f === 'roadworks');
    if (dis) emit(line, dis, txt.disruption(v.line, dis));
    if (v.closePair) emit(line, 'bunching', txt.bunching(v.line));
  }
  return alerts;
}

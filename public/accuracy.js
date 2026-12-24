export const accuracyText={
  it:{
    express:'Tratte lunghe senza previsioni live', expressSource:'Posizione stimata con ultimo GPS e tempi di percorrenza da orario',
    expressNote:'Usiamo il tempo previsto tra fermate distanti almeno 2 km. Valutiamo ogni linea sull’intera giornata con almeno 30 confronti su 5 aggiornamenti. Anche il numero di errori oltre 1 km deve restare stabile o diminuire.',
    sparse:'Tratte con almeno 2 km tra i punti di riferimento. Posizione meno precisa.',
    scheduledStart:'Partenza prevista da orario', liveStart:'Partenza aggiornata dal gestore',
    longLegs:'Tratte da 2 km in su', origins:'Attese al capolinea', context:'Errori oltre 1 km sui confronti classificati',
    outliers:'Errori oltre 1 km', threshold:'Risultati visibili dopo 30 confronti su 3 aggiornamenti. Per attivare la calibrazione ne servono almeno 5.',
    target:'Posizioni entro 100 m', trial:'Soste e movimento', standard:'Modello iniziale',
    trialNote:'Stesse corse, stesso GPS. La nuova stima considera le soste in corso, la frenata, la ripartenza e il tempo disponibile per i semafori.',
    active:'Calibrazione attiva', testing:'In prova · sulla mappa resta il modello iniziale',
    activeCount:'Combinazioni linea e fascia con calibrazione attiva', select:'Scegli linea e fascia oraria per vedere il modello in uso.',
    rule:'Quando cambia la stima?', criteria:'Per ogni linea e fascia servono almeno 30 confronti su 5 aggiornamenti. La mediana deve migliorare almeno del 10% e di 5 m, con più miglioramenti che peggioramenti. Il P90 e la differenza mediana degli ultimi due aggiornamenti non devono peggiorare. Se una condizione viene meno, torna il modello iniziale.',
    title:'Precisione GPS', line:'Linea', time:'Ora di Firenze', all:'Tutte le linee', day:'Intera giornata',
    model:'Stima della mappa', held:'Ultimo GPS sul percorso', filter:'Con Kalman', fallback:'Senza Kalman',
    pair:'confronto', batch:'aggiornamento', pairs:'confronti', batches:'aggiornamenti', median:'Errore mediano', p90:'Errore P90', unit:'Valori più bassi indicano maggiore precisione.',
    better:'Più precisa', tied:'Pari', worse:'Meno precisa', collecting:'Raccolta in corso. Servono almeno 30 confronti su 3 aggiornamenti GPS.',
    summary:'La posizione stimata e l’ultimo punto sul percorso vengono confrontati con lo stesso GPS successivo.',
    note:'Solo quando il filtro interviene. Confrontiamo la stima mostrata con quella che avremmo ottenuto senza il filtro.',
    window:'Ultimi 7 giorni, fino a 100.000 confronti. Fasce di 3 ore. Il punto GPS può seguire la stima fino a 20 secondi dopo.',
    excluded:'Confronti precedenti esclusi dal dettaglio', unnamed:'Senza linea, inclusi solo nel totale e nelle fasce orarie',
    how:'Come funziona Kalman?', explain:'Il filtro stima posizione e velocità lungo il percorso. A ogni nuovo GPS corregge la previsione in base all’incertezza. Se il segnale tarda, rallenta gradualmente e limita l’avanzamento a 1.200 m. Le previsioni delle fermate hanno la precedenza.',
    legend:'P90 indica la distanza entro cui rientra il 90% degli errori della stima. I pareggi sono calcolati al metro.'
  },
  en:{
    express:'Long legs without live predictions', expressSource:'Position estimated from the latest GPS and scheduled travel time',
    expressNote:'We use scheduled travel times between stops at least 2 km apart. Each line needs 30 matches across 5 updates, pooling all hours. Errors over 1 km must also stay level or decrease.',
    sparse:'At least 2 km between reference points. Position is less certain.',
    scheduledStart:'Scheduled departure', liveStart:'Operator departure estimate',
    longLegs:'Legs of at least 2 km', origins:'Waiting at the origin', context:'Errors over 1 km among classified comparisons',
    outliers:'Errors over 1 km', threshold:'Results appear after 30 comparisons across 3 updates. Activation requires at least 5 updates.',
    target:'Positions within 100 m', trial:'Stops and motion', standard:'Original model',
    trialNote:'Same trips, same GPS fixes. The new estimate accounts for ongoing stops, braking, acceleration and time available for traffic lights.',
    active:'Calibration active', testing:'Under evaluation · the map uses the original model',
    activeCount:'Line and time combinations with active calibration', select:'Select a line and time interval to see the model in use.',
    rule:'When does the estimate change?', criteria:'Each line and time interval needs 30 comparisons across 5 updates. Median error must fall by at least 10% and 5 m, with more improvements than regressions. Neither P90 nor the median paired difference over the last two updates may worsen. Otherwise the original model takes over.',
    title:'GPS accuracy', line:'Line', time:'Florence time', all:'All lines', day:'All day',
    model:'Map estimate', held:'Last fixed position', filter:'With Kalman', fallback:'Without Kalman',
    pair:'comparison', batch:'update', pairs:'comparisons', batches:'updates', median:'Median error', p90:'P90 error', unit:'Lower values mean greater accuracy.',
    better:'Closer', tied:'Tied', worse:'Farther', collecting:'Collecting data. At least 30 comparisons across 3 GPS updates are needed.',
    summary:'The map estimate and last position on the route are checked against the same subsequent GPS fix.',
    note:'Only when the filter takes over. We compare the displayed estimate with the one we would have used without the filter.',
    window:'Last 7 days, up to 100,000 comparisons. Three-hour intervals. GPS fixes can follow estimates by up to 20 seconds.',
    excluded:'Older comparisons excluded from breakdown', unnamed:'Missing line, included only in totals and time intervals',
    how:'How does Kalman work?', explain:'The filter estimates position and speed along the route. Each GPS fix corrects the prediction based on uncertainty. As the signal ages, movement slows and is limited to 1,200 m. Stop predictions take priority.',
    legend:'P90 is the distance covering 90% of estimation errors. Ties are measured to the nearest metre.'
  }
};

export function accuracyPanel({lang,el,open,head,json,error}) {
  const c=accuracyText[lang], box=el('div','accuracy'), result=el('div','');
  const filters=el('div','accuracy-grid');
  function select(text) {
    const label=el('label','',text), field=el('select','');
    field.onchange=render;
    label.append(field); filters.append(label);
    return field;
  }
  const line=select(c.line), slot=select(c.time);
  line.add(new Option(c.all,''));
  slot.add(new Option(c.day,'-1'));
  const hour=n=>String(n).padStart(2,'0')+':00';
  for (let i=0;i<8;i++) slot.add(new Option(hour(i*3)+' – '+hour(i*3+3),String(i)));
  const help=el('details','');
  help.append(el('summary','',c.how),el('p','soft',c.explain));
  result.setAttribute('aria-live','polite');
  const rules=el('details','');
  rules.append(el('summary','',c.rule),el('p','soft',c.criteria));
  box.append(filters,result,rules,help,el('p','soft',c.window));
  open({type:'accuracy'},head(c.title),box);
  let data;
  function card(stats,title,base,note) {
    const node=el('section','accuracy-card');
    node.append(el('h3','',title),el('p','soft',note),
      el('p','',stats.count+' '+(stats.count===1?c.pair:c.pairs)+' · '+stats.batches+' '+(stats.batches===1?c.batch:c.batches)));
    if (stats.median==null) {
      node.append(el('p','soft',c.collecting));
      return node;
    }
    const grid=el('div','accuracy-grid');
    for (const [label,value] of [[title,stats.median],[base,stats.baseline]]) {
      const cell=el('div','',label);
      cell.append(el('strong','',value.toLocaleString(lang)+' m'));
      grid.append(cell);
    }
    node.append(el('p','soft',c.median+' · '+c.unit),grid,
      el('p','',c.p90+' · '+stats.p90+' m'),
      el('p','soft',[c.better+' '+stats.better,c.tied+' '+stats.tied,c.worse+' '+stats.worse].join(' · ')));
    return node;
  }
  function render() {
    if (!data) return;
    const group=data.groups.find(g=>g.line===line.value && g.slot===Number(slot.value));
    const empty={count:0,batches:0};
    result.replaceChildren();
    if (group?.model.count && Number.isInteger(group.within100)) {
      const target=el('section','accuracy-target');
      const ratio=group.within100/group.model.count;
      const bar=el('progress','');
      bar.max=group.model.count;
      bar.value=group.within100;
      bar.setAttribute('aria-label',c.target);
      target.append(el('strong','',c.target),el('div','',group.within100+' / '+group.model.count+' · '+
        ratio.toLocaleString(lang,{style:'percent',maximumFractionDigits:1})),bar);
      if (Number.isInteger(group.over1000)) target.append(el('p',group.over1000?'late':'soft',
        c.outliers+' · '+group.over1000+' / '+group.model.count));
      if (group.longLegs?.count || group.origins?.count) {
        target.append(el('p','soft',c.context));
        for (const key of ['longLegs','origins']) {
          const stats=group[key];
          if (stats?.count) target.append(el('p','',c[key]+' · '+stats.over1000+' / '+stats.count));
        }
      }
      result.append(target);
    }
    const trial=card(group?.motion||empty,c.trial,c.standard,c.trialNote);
    if (group?.motion?.median==null) trial.lastChild.textContent=c.threshold;
    if (line.value && slot.value!=='-1') {
      trial.firstChild.after(el('p',group?.enabled?'active-model':'soft',group?.enabled?c.active:c.testing));
    } else {
      const count=data.groups.filter(g=>g.enabled && (!line.value || line.value===g.line) &&
        (slot.value==='-1' || Number(slot.value)===g.slot)).length;
      trial.firstChild.after(el('p','soft',c.activeCount+' · '+count+'. '+c.select));
    }
    const express=card(group?.express||empty,c.express,c.standard,c.expressNote);
    if (line.value) {
      const active=data.groups.some(g=>g.line===line.value && g.expressEnabled);
      express.firstChild.after(el('p',active?'active-model':'soft',active?c.active:c.testing));
    }
    result.append(trial,express,card(group?.model||empty,c.model,c.held,c.summary),
      card(group?.kalman||empty,c.filter,c.fallback,c.note));
    if (group?.model.median!=null) result.append(el('p','soft',c.legend));
    if (data.legacy) result.append(el('p','soft',c.excluded+' · '+data.legacy));
    if (data.unlabelled) result.append(el('p','soft',c.unnamed+' · '+data.unlabelled));
  }
  async function refresh() {
    if (!box.isConnected) return;
    if (!document.hidden) try {
      const next=await json('/api/accuracy');
      if (!Array.isArray(next?.groups) || !next.groups.length) throw new Error('Missing accuracy data');
      const names=next.groups.filter(g=>g.slot===-1 && g.line).map(g=>g.line);
      const previous=line.value;
      if (previous && !names.includes(previous)) names.push(previous);
      names.sort((a,b)=>a.localeCompare(b,lang,{numeric:true}));
      line.replaceChildren(new Option(c.all,''),...names.map(name=>new Option(name,name)));
      line.value=previous;
      data=next;
      render();
    } catch { data=null; result.textContent=error; }
    setTimeout(refresh,30000);
  }
  refresh();
}

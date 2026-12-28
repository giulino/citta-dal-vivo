import {punctuality, deviation, linePeaks, delaySummary} from './delay-summary.js';

const dateFmt = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'});
const dateLabel = new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',weekday:'short',day:'numeric',month:'short'});
const dateOf = minute=>dateFmt.format(minute*60000);
const modes = {bus:'Bus',tram:'Tram',train:'Treno'};
const cleanLine = (mode,line)=>mode==='tram' && line ? line.replace(/^(T\d+)\..*$/,'$1') : (line || '');

export async function historyPanel({state,body,el,btn,json,hhmm,active,getMode,apply,locate}) {
  const frames=await json('/api/history');
  if (!active()) return;
  if (!frames.length) {
    body.replaceChildren(el('p','punct-empty','Nessuna registrazione disponibile al momento.'));
    return;
  }

  const groups=new Map();
  for (const minute of frames) {
    const date=dateOf(minute);
    if (!groups.has(date)) groups.set(date,[]);
    groups.get(date).push(minute);
  }

  // --- Top segmented view switcher: Sulla mappa | Classifica ---
  let activeTab='map', times=[], playing=false, timer, version=0, records=[], stats=null, failed=false;
  let rankDir='late', rankScope='day';

  const navTabs=el('div','punct-tabs');
  navTabs.setAttribute('role','tablist');
  const mapView=el('div','punct-view'), rankView=el('div','punct-view');
  rankView.hidden=true;

  function setTab(tab) {
    activeTab=tab;
    mapView.hidden=tab!=='map';
    rankView.hidden=tab!=='rank';
    for (const b of navTabs.children) b.setAttribute('aria-selected',String(b.dataset.tab===tab));
    if (tab==='rank') renderChart();
  }
  for (const [k,label] of [['map','Sulla mappa'],['rank','Classifica linee']]) {
    const b=btn(label,()=>setTab(k));
    b.setAttribute('role','tab');
    b.dataset.tab=k;
    b.setAttribute('aria-selected',String(k===activeTab));
    navTabs.append(b);
  }

  // --- Time scrubber card (inside Sulla mappa) ---
  const dates=el('select','punct-select');
  dates.setAttribute('aria-label','Giorno registrato');
  for (const [date,minutes] of [...groups].reverse()) {
    const txt=dateLabel.format(minutes[0]*60000);
    dates.add(new Option(txt[0].toUpperCase()+txt.slice(1),date));
  }
  const clock=el('select','punct-clock-select');
  clock.setAttribute('aria-label','Ora registrata');

  const slider=el('input','punct-slider');
  slider.type='range'; slider.min=0; slider.setAttribute('aria-label','Scorri l’orario');
  const startLbl=el('span',''), endLbl=el('span','');
  function stepBy(delta) {
    pause();
    const next=Math.min(times.length-1,Math.max(0,+slider.value+delta));
    if (next===+slider.value) return;
    slider.value=next;
    draw();
  }
  const prevBtn=btn('−5m',()=>stepBy(times.length>10?-5:-1),'punct-step');
  const nextBtn=btn('+5m',()=>stepBy(times.length>10?5:1),'punct-step');
  prevBtn.setAttribute('aria-label','Indietro nel tempo');
  nextBtn.setAttribute('aria-label','Avanti nel tempo');

  const play=btn('▶',()=>{
    if (playing) return pause();
    playing=true; play.textContent='⏸'; play.setAttribute('aria-label','Pausa');
    if (+slider.value===times.length-1) slider.value=0;
    draw();
  },'punct-play');
  play.setAttribute('aria-label','Riproduci');

  function pause() {
    playing=false; clearTimeout(timer);
    play.textContent='▶'; play.setAttribute('aria-label','Riproduci');
  }
  const restore=state.dispose;
  state.dispose=()=>{ version++; pause(); restore?.(); };

  function setDay(minute,peak) {
    times=groups.get(dates.value) || [];
    clock.replaceChildren(...times.map((m,i)=>new Option(hhmm(m*60),i)));
    slider.max=Math.max(0,times.length-1);
    play.disabled=slider.disabled=times.length<2;
    const stepLabel=times.length>10?'5m':'1m';
    prevBtn.textContent='−'+stepLabel;
    nextBtn.textContent='+'+stepLabel;
    slider.value=minute==null?slider.max:Math.max(0,times.indexOf(minute));
    startLbl.textContent=times.length?hhmm(times[0]*60):'';
    endLbl.textContent=times.length?hhmm(times[times.length-1]*60):'';
    draw(peak);
  }
  dates.onchange=()=>{ pause(); setDay(); renderChart(); };
  clock.onchange=()=>{ pause(); slider.value=clock.value; draw(); };
  slider.oninput=()=>{ pause(); draw(); };

  const player=el('div','punct-player');
  const playerTop=el('div','punct-player-top');
  playerTop.append(dates,clock,play);
  const stepRow=el('div','punct-step-row');
  stepRow.append(prevBtn,slider,nextBtn);
  const sliderEnds=el('div','punct-ends');
  sliderEnds.append(startLbl,endLbl);
  player.append(playerTop,stepRow,sliderEnds);

  // --- Hero summary card (% in orario + segmented proportional bar) ---
  const hero=el('div','punct-hero');
  const heroHead=el('div','punct-hero-head');
  const heroPct=el('strong','punct-pct','—');
  const heroMeta=el('div','punct-hero-meta');
  const heroSub=el('span','punct-sub','');
  const heroAlert=el('span','punct-alert','');
  heroAlert.hidden=true;
  heroMeta.append(heroSub,heroAlert);
  heroHead.append(heroPct,heroMeta);
  const barTrack=el('div','punct-bar');
  const barOk=el('i','seg-ok'), barLate=el('i','seg-late'), barEarly=el('i','seg-early');
  barTrack.append(barOk,barLate,barEarly);
  const heroFoot=el('p','punct-foot','');
  hero.append(heroHead,barTrack,heroFoot);

  // --- Filter chips & spacious vehicle list ---
  const filters=el('div','punct-filters');
  const list=el('div','punct-list');
  const titles={all:'Tutti',late:'In ritardo',early:'In anticipo',onTime:'In orario'};
  function filter(kind) {
    state.filter=kind;
    state.focus=null;
    renderFrame();
    apply(records);
  }
  for (const [kind,label] of Object.entries(titles)) {
    const b=btn('',()=>filter(kind));
    b.dataset.kind=kind;
    b.append(el('span','',label),el('b','','0'));
    filters.append(b);
  }

  function focus(item) {
    pause();
    state.focus=item.id;
    locate(item);
    for (const b of list.children) b.setAttribute('aria-pressed',String(b.dataset.id===item.id));
  }
  state.pick=id=>{ const item=records.find(r=>r.id===id); if (item) focus(item); };

  function renderFrame() {
    const mode=getMode();
    const rows=records.filter(r=>!mode || mode===r.mode);
    const {known,total,late:majorLate}=delaySummary(rows);
    const counts={all:total,late:0,early:0,onTime:0,unknown:0};
    for (const r of rows) counts[punctuality(r.v.delay)]++;

    for (const b of filters.children) {
      b.lastChild.textContent=counts[b.dataset.kind];
      b.setAttribute('aria-pressed',String(state.filter===b.dataset.kind));
    }

    if (failed) {
      heroPct.textContent='—';
      heroSub.textContent='Registrazione non disponibile';
      heroAlert.hidden=true;
      heroFoot.textContent='';
      barOk.style.width=barLate.style.width=barEarly.style.width='0%';
    } else if (!total) {
      heroPct.textContent='—';
      heroSub.textContent='Nessun mezzo registrato in questo minuto';
      heroAlert.hidden=true;
      heroFoot.textContent='';
      barOk.style.width=barLate.style.width=barEarly.style.width='0%';
    } else if (!known) {
      heroPct.textContent='N.d.';
      heroSub.textContent=`${total} mezzi senza dato di ritardo`;
      heroAlert.hidden=true;
      heroFoot.textContent='L’assenza di dato non indica puntualità.';
      barOk.style.width=barLate.style.width=barEarly.style.width='0%';
    } else {
      const pct=Math.round((counts.onTime/known)*100);
      heroPct.textContent=`${pct}%`;
      heroSub.textContent=`in orario su ${known} mezzi rilevati`;
      if (majorLate>0) {
        heroAlert.textContent=majorLate===1?'1 ritardo ≥ 5 min':`${majorLate} ritardi ≥ 5 min`;
        heroAlert.hidden=false;
      } else heroAlert.hidden=true;
      barOk.style.width=`${(counts.onTime/known)*100}%`;
      barLate.style.width=`${(counts.late/known)*100}%`;
      barEarly.style.width=`${(counts.early/known)*100}%`;
      heroFoot.textContent=known<total
        ? `Tolleranza ±1 min · ${total-known} senza rilevazione oraria`
        : 'Tolleranza ±1 min rispetto all’orario previsto';
    }

    const visible=rows
      .filter(r=>state.filter==='all'||punctuality(r.v.delay)===state.filter)
      .sort((a,b)=>(Math.abs(b.v.delay??0)-Math.abs(a.v.delay??0)) || Number.isFinite(b.v.delay)-Number.isFinite(a.v.delay));

    list.replaceChildren();
    if (!visible.length && total) {
      list.append(el('p','punct-empty','Nessun mezzo in questa fascia.'));
    }
    for (const r of visible) {
      const v=r.v, st=punctuality(v.delay);
      const b=btn('',()=>focus(r),'punct-card');
      b.dataset.id=r.id; b.dataset.kind=st;
      b.setAttribute('aria-pressed',String(state.focus===r.id));
      const badgeText=cleanLine(r.mode,v.line) || v.number || modes[r.mode];
      const badge=el('span','punct-badge mode-'+r.mode,badgeText);
      const infoBox=el('div','punct-info');
      const title=v.dest ? `Verso ${v.dest}` : [modes[r.mode],v.number].filter(Boolean).join(' ');
      const sub=[modes[r.mode],v.number && v.line ? v.number : null,v.operator].filter(Boolean).join(' · ');
      infoBox.append(el('strong','',title),el('small','',sub));
      const pill=el('span','punct-pill',deviation(v.delay));
      b.append(badge,infoBox,pill);
      list.append(b);
    }
    list.scrollTop=0;
  }

  mapView.append(player,hero,filters,list);

  // --- View 2: Classifica linee (segmented pills, zero ugly selects) ---
  const dirSeg=el('div','punct-seg'), scopeSeg=el('div','punct-seg');
  function buildSeg(box,options,getVal,setVal) {
    for (const [val,label] of options) {
      const b=btn(label,()=>{ setVal(val); syncSegs(); renderChart(); });
      b.dataset.val=val;
      box.append(b);
    }
  }
  function syncSegs() {
    for (const b of dirSeg.children) b.setAttribute('aria-pressed',String(b.dataset.val===rankDir));
    for (const b of scopeSeg.children) b.setAttribute('aria-pressed',String(b.dataset.val===rankScope));
  }
  buildSeg(dirSeg,[['late','Più in ritardo'],['early','In anticipo']],()=>rankDir,v=>{ rankDir=v; });
  buildSeg(scopeSeg,[['day','Giorno scelto'],['week','Ultimi 7 giorni']],()=>rankScope,v=>{ rankScope=v; });
  syncSegs();

  const chart=el('div','peak-chart');
  chart.append(el('p','punct-empty','Caricamento classifica…'));

  function renderChart() {
    if (!stats) return;
    const hours=stats.filter(h=>rankScope==='week'||h.date===dates.value);
    const top=linePeaks(hours,getMode(),rankDir).slice(0,8);
    const skipped=hours.reduce((n,h)=>n+h.failed,0);
    chart.replaceChildren();
    if (!top.length) {
      chart.append(el('p','punct-empty','Nessuno scostamento rilevato per questo periodo.'));
      return;
    }
    const maxSec=Math.max(1,Math.abs(top[0].seconds));
    top.forEach((peak,idx)=>{
      const b=btn('',()=>{
        pause();
        const dKey=dateOf(peak.minute);
        if (!groups.get(dKey)?.includes(peak.minute)) {
          chart.replaceChildren(el('p','punct-empty','Registrazioni aggiornate. Riapri Puntualità per vederle.'));
          return;
        }
        dates.value=dKey;
        state.filter=rankDir;
        setTab('map');
        setDay(peak.minute,peak);
        body.closest('#sheet').scrollTop=0;
      },'peak-card');
      b.dataset.kind=rankDir;

      const rowTop=el('div','peak-top');
      const rank=el('span','peak-rank',String(idx+1));
      const badge=el('span','punct-badge mode-'+peak.mode,cleanLine(peak.mode,peak.line) || modes[peak.mode]);
      const meta=el('div','punct-info');
      const dayPart=rankScope==='week'?dateOf(peak.minute).slice(5).split('-').reverse().join('/')+' · ':'';
      meta.append(el('strong','',`${modes[peak.mode]} ${cleanLine(peak.mode,peak.line)}`),
        el('small','',[peak.operator,dayPart+hhmm(peak.minute*60)].filter(Boolean).join(' · ')));
      const pill=el('span','punct-pill',deviation(peak.seconds));
      rowTop.append(rank,badge,meta,pill);

      const track=el('div','peak-track'), fill=el('i');
      fill.style.width=`${Math.max(8,Math.round(100*Math.abs(peak.seconds)/maxSec))}%`;
      track.append(fill);

      b.append(rowTop,track);
      chart.append(b);
    });
    const n=hours.reduce((sum,h)=>sum+h.frames-h.failed,0);
    chart.append(el('p','punct-foot',`Picco per linea su ${n.toLocaleString('it-IT')} minuti rilevati`+(skipped?` (${skipped} non leggibili)`:'')+'. Tocca una riga per vederla sulla mappa.'));
  }

  rankView.append(dirSeg,scopeSeg,chart);

  state.refresh=()=>{ state.focus=null; renderFrame(); renderChart(); };
  body.replaceChildren(navTabs,mapView,rankView);

  async function draw(peak) {
    clearTimeout(timer);
    const seq=++version, index=+slider.value;
    clock.value=String(index);
    prevBtn.disabled=index<=0;
    nextBtn.disabled=index>=times.length-1;
    slider.setAttribute('aria-valuetext',times[index]!=null?hhmm(times[index]*60):'');
    state.focus=null;
    try {
      const rows=await json('/api/history/'+times[index]);
      if (!active() || seq!==version) return;
      records=rows.map(([mode,line,operator,lon,lat,bearing,delay,dest,number],i)=>({
        id:String(i),mode,lon,lat,bearing,v:{mode,line,operator,delay,dest,number},prio:Math.abs(delay??0)
      }));
      failed=false;
    } catch {
      if (!active() || seq!==version) return;
      records=[]; failed=true; pause();
    }
    renderFrame(); apply(records);
    if (peak && state.filter===rankDir) {
      const item=records.find(r=>r.mode===peak.mode && r.v.line===peak.line && r.v.operator===peak.operator && r.v.delay===peak.seconds);
      if (item && (!getMode() || getMode()===item.mode)) focus(item);
    }
    if (index>=times.length-1 || document.hidden) pause();
    else if (playing) timer=setTimeout(()=>{ slider.value=index+1; draw(); },900);
  }

  setDay();
  try {
    stats=await json('/api/history/stats');
    if (active()) renderChart();
  } catch {
    chart.replaceChildren(el('p','punct-empty','Classifica storica non disponibile.'));
  }
}

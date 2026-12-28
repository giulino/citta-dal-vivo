const colors=['#2864c5','#b53e6c','#00816b','#8045bb','#996116','#087d95','#b32c32'];
const collection=features=>({type:'FeatureCollection',features});

export function addStopRoutes(map) {
  map.addSource('stop-routes',{type:'geojson',data:collection([])});
  for (const [id,width,color] of [['outline',7,'#fff'],['path',4,['get','color']]]) {
    map.addLayer({id:'stop-'+id,type:'line',source:'stop-routes',
      filter:['==',['geometry-type'],'LineString'],
      layout:{'line-join':'round','line-cap':'round'},
      paint:{'line-width':width,'line-color':color,'line-offset':['get','offset']}});
  }
  map.addLayer({id:'route-origin',source:'stop-routes',type:'circle',
    filter:['==',['get','kind'],'start'],
    paint:{'circle-color':'#111','circle-radius':6,'circle-stroke-width':3,'circle-stroke-color':'#fff'}});
  map.addLayer({id:'route-end',source:'stop-routes',type:'circle',
    filter:['==',['get','kind'],'end'],paint:{'circle-radius':5,'circle-color':['get','color'],'circle-stroke-width':2,'circle-stroke-color':'white'}});
  map.addLayer({id:'route-destination',source:'stop-routes',type:'symbol',filter:['==',['get','kind'],'end'],
    layout:{'text-field':['get','label'],'text-font':['Noto Sans Regular'],'text-size':12,
      'text-variable-anchor':['top','bottom','right','left'],'text-radial-offset':.75,'text-max-width':9},
    paint:{'text-color':'white','text-halo-color':'#151515','text-halo-width':2}});
}

export function onward(path,from) {
  if (!path?.points?.length || !Number.isFinite(from)) return [];
  const index=path.cum.findIndex(d=>d>=from);
  if (index<0) return [];
  const points=path.points.slice(index);
  if (index && path.cum[index]>from) {
    const a=path.points[index-1], b=path.points[index], k=(from-path.cum[index-1])/(path.cum[index]-path.cum[index-1]);
    points.unshift(a.map((v,i)=>v+(b[i]-v)*k));
  }
  return points;
}

export function timetable({map,item,el,btn,json,hhmm,live,state}) {
  const panel=el('section','stop-routes'), list=el('div','route-list','Caricamento linee…');
  const days=el('div','schedule-calendar'), tools=el('div','routes-tools');
  const message=el('p','soft'), selected=new Set(), paths=new Map();
  let schedule, revision=0, request=0;
  const source=map.getSource('stop-routes');
  const all=btn('Tutti',()=>{
    if (selected.size===available().length) selected.clear();
    else for (const r of available()) selected.add(r);
    update();
  });
  const available=()=>schedule.routes.filter(r=>r.paths.length);
  tools.append(el('strong','','Orari programmati'),all);
  all.hidden=true;
  const date=el('input'), time=el('input'), range=el('small','soft');
  date.type='date'; time.type='time'; date.required=time.required=true;
  date.setAttribute('aria-label','Data delle partenze');
  time.setAttribute('aria-label','Partenze dalle ore');
  const iso=d=>d?.replace(/^(....)(..)(..)$/,'$1-$2-$3') || '';
  const now=btn('Ora',()=>{time.value='';load(today());});
  date.onchange=()=>{if(date.validity.valid){time.value='00:00';load(date.value);}};
  time.onchange=()=>{if (time.validity.valid && schedule) render();};
  days.append(date,time,now);
  panel.append(days,range,live,tools,list,message);
  let camera;
  function reset() {
    source.setData(collection([]));
    if (!camera) return;
    state.comparing=false;
    map.setLayoutProperty('places','visibility','visible');
    map.setPaintProperty('lines','line-opacity',.78);
    map.jumpTo(camera);
    camera=null;
  }
  state.dispose=()=>{
    clearTimeout(state.timer);
    revision++;
    reset();
  };

  function render() {
    live.hidden=!schedule || schedule.today!==schedule.dates[0] || time.value!==hhmm(schedule.now);
    if (!schedule) return;
    list.replaceChildren();
    all.hidden=available().length<2;
    if (!schedule.routes.length) list.append(el('p','soft','Nessuna partenza pubblicata per questa fermata.'));
    for (const [i,r] of schedule.routes.entries()) {
      const block=el('div','stop-direction'), top=el('div','direction-row');
      const line=el('b','bus-line',r.line.replace(/^(T\d+)\..*$/,'$1'));
      const details=el('div','direction-info');
      const times=r.days[0].filter(t=>hhmm(t)>=time.value);
      const grid=el('div','departure-grid');
      grid.hidden=true;
      const timesButton=btn(times.length?'Orari · '+hhmm(times[0])+'  ＋':
        r.days[0].length?'Nessun altro passaggio':'Nessuna partenza prevista',()=>{
          grid.hidden=!grid.hidden;
          timesButton.setAttribute('aria-expanded',!grid.hidden);
          timesButton.textContent=grid.hidden?'Orari · '+hhmm(times[0])+'  ＋':'Chiudi orari  −';
          if (!grid.childElementCount) for (const time of times) grid.append(el('time','',hhmm(time)));
        },'show-times');
      timesButton.disabled=!times.length;
      timesButton.setAttribute('aria-expanded',false);
      details.append(el('strong','',r.dest),timesButton);
      const toggle=btn('',()=>{
        if (selected.has(r)) selected.delete(r); else selected.add(r);
        update();
      },'route-toggle');
      toggle.disabled=!r.paths.length;
      toggle.setAttribute('aria-label','Percorso '+r.line+' verso '+r.dest);
      block.style.setProperty('--route-color',colors[i%colors.length]);
      top.append(line,details,toggle);
      block.append(top,grid);
      if (selected.has(r)) {toggle.setAttribute('aria-pressed','true');toggle.textContent='✓ Percorso';}
      list.append(block);
    }
  }
  async function update() {
    const version=++revision;
    all.textContent=selected.size && selected.size===available().length?'Nessuno':'Tutti';
    list.querySelectorAll('.route-toggle').forEach((b,i)=>{
      const active=selected.has(schedule.routes[i]);
      b.setAttribute('aria-pressed',active);
      b.textContent=b.disabled?'Non disponibile':active?'✓ Percorso':'Vedi percorso';
    });
    message.textContent='';
    if (!selected.size) { reset(); return; }
    if (!camera) {
      camera={center:map.getCenter(),bearing:map.getBearing(),pitch:map.getPitch(),zoom:map.getZoom(),padding:map.getPadding()};
      state.comparing=true;
      map.setLayoutProperty('places','visibility','none');
      map.setPaintProperty('lines','line-opacity',.1);
    }
    const features=[], bounds=new maplibregl.LngLatBounds();
    const center=[item.lon,item.lat];
    bounds.extend(center);
    features.push({type:'Feature',properties:{kind:'start'},geometry:{type:'Point',coordinates:center}});
    const choices=[...selected];
    const tasks=choices.flatMap((r,i)=>{
      const active=r.paths.filter(p=>p.days[0]);
      return (active.length?active:r.paths).map(async p=>{
        if (!paths.has(p.id)) paths.set(p.id,json('/api/path/'+encodeURIComponent(p.id)).catch(e=>{paths.delete(p.id);throw e;}));
        const coords=onward(await paths.get(p.id),p.from);
        if (coords.length<2) throw Error('Missing geometry');
        const offset=(i-(choices.length-1)/2)*Math.min(4,16/choices.length);
        return {type:'Feature',properties:{color:colors[schedule.routes.indexOf(r)%colors.length],offset,label:r.dest},
          geometry:{type:'LineString',coordinates:coords}};
      });
    });
    const results=await Promise.allSettled(tasks);
    if (revision!==version || !panel.isConnected) return;
    for (const result of results) if (result.status==='fulfilled') {
      features.push(result.value);
      for (const point of result.value.geometry.coordinates) bounds.extend(point);
    }
    if (features.length-1<tasks.length) message.textContent='Alcuni tracciati non sono disponibili.';
    if (features.length<2) {
      reset();
      selected.clear();
      list.querySelectorAll('.route-toggle:not(:disabled)').forEach(b=>{
        b.setAttribute('aria-pressed',false);
        b.textContent='Vedi percorso';
      });
      all.textContent='Tutti';
      return;
    }
    const ends=new Set();
    for (const line of features.slice(1)) {
      const {color,label}=line.properties;
      if (ends.has(label)) continue;
      ends.add(label);
      features.push({type:'Feature',properties:{kind:'end',color,label},
        geometry:{type:'Point',coordinates:line.geometry.coordinates.at(-1)}});
    }
    source.setData(collection(features));
    const mobile=innerWidth<800;
    const bottom=mobile?Math.min(innerHeight-205,document.getElementById('sheet').offsetHeight+94):62;
    map.fitBounds(bounds,{maxZoom:16,pitch:0,bearing:0,duration:550,
      padding:{left:mobile?42:425,right:44,top:mobile?145:55,bottom:bottom+20}});
  }
  async function load(value) {
    const token=++request;
    const chosen=[...selected].map(r=>JSON.stringify([r.line,r.dest]));
    revision++; schedule=null; selected.clear(); reset();
    date.disabled=time.disabled=all.hidden=live.hidden=true;
    list.textContent='Caricamento orari…'; message.textContent='';
    try {
      const data=await json('/api/stop-routes/'+encodeURIComponent(item.id)+(value?'?date='+value:''));
      if (request!==token || !panel.isConnected) return;
      schedule=data;
      date.min=iso(data.firstDay); date.max=iso(data.lastDay);
      date.value=iso(data.dates[0]);
      if (!value || !time.value) time.value=hhmm(data.now);
      range.textContent=date.max?'Orari pubblicati fino al '+date.max.split('-').reverse().join('/'):'Calendario non disponibile';
      for (const r of data.routes) if (chosen.includes(JSON.stringify([r.line,r.dest]))) selected.add(r);
      render(); update();
    } catch {
      if (token===request) list.textContent='Orari programmati non disponibili.';
    } finally {
      if (token===request) date.disabled=time.disabled=false;
    }
  }
  const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'}).format(new Date());
  load(today());
  return panel;
}

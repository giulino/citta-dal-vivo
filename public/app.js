import {prepareBridge} from './bridge-footprints.js';
import {accuracyText,accuracyPanel} from './accuracy.js';
import {barrierIcon,workSites,roads,distanceTo,nearCamera,trafficStatus} from './traffic.js';
import {campusPlaces,campusText,campusConditions,nearbyLiveLines,bikeReachTargets} from './campus.js';
import { atmosphere } from './weather.js';
import {cityText,cameraUrl,cameras,trafficCameras,parkingSource,satelliteLayer,satelliteYears} from './city-layers.js';
import {checkFavoriteAlerts,smartText} from './smart-alerts.js';
import {routeSections,fold, matches, suggestions, reserve, gestNotice, movedDue} from './planner.js';
{
const DEMO = window.DEMO; // only the preview has this; the real site talks to the server
const $ = id => document.getElementById(id);
const T = {
  en: { bus: 'Buses', tram: 'Trams', train: 'Trains', stations: 'Stations', traffic: 'Traffic', report: 'Report', view: ['Flat', '3D'], filterPh: 'Filter line (14, T2, C1, SMN…)', follow: 'Follow', following: 'Following',
    stopNone: 'No trams in the next hour.', tramHere: 'Tram just arrived here', tramHereOk: l => `Thanks! Calibrated live position for ${l}.`, tramHereNone: 'No tram is scheduled near this stop right now.',
    onTime: 'On time', late: n => `${n} min late`, early: n => `${n} min early`,
    noDelay: 'No delay information', next: 'Next stop', to: 'To', from: 'From', gps: 'GPS position sent by the bus', predicted: 'Estimated position: last GPS point plus predicted stop times', kinematic: 'Estimated position: last GPS point plus recent bus speed', corridor: 'Estimated position: last GPS point plus live street traffic', crowd: 'Calibrated by a rider sighting', delayS: 'Estimated position, not GPS: timetable plus live delay', timetable: 'Estimated position, not GPS: timetable only',
    spread: m => `±${m} m`, sigs: n => n === 1 ? '1 traffic light ahead' : `${n} traffic lights ahead`,
    factors: { jam: 'Heavy traffic', rain: 'Rain', 'heavy-rain': 'Heavy rain', fog: 'Fog', strike: 'Service disruption', diversion: 'Route diversion', congestion: 'Roadworks / slowdown', event: 'Rider alert nearby', roadworks: 'Roadworks ahead' },
    spotBtn: 'I’m on this / Spotted here', spotting: 'Checking your location…', spotOk: 'Thanks! Live position calibrated.', spotFar: 'You look too far from this route to calibrate it.', spotNoGeo: 'Location access is needed to calibrate.', spotMany: 'Too many calibrations right now. Try again in a few minutes.',
    updated: n => `Updated ${n}`, lastGps: n => `Last GPS ${n}`, sec: n => `${n} s ago`, min: n => `${n} min ago`, platform: 'platform', within: m => `In our tests, 8 in 10 estimates were within ${m} m.`, official: 'Notices from the operator', cancelled: 'Cancelled', none: 'No trains in the next three hours.', loading: 'Loading…', fail: 'No connection. Showing the last known positions.', wait: 'Waiting for live data from the server.',
    feeds: { bus: 'Buses', tram: 'Trams', trenitalia: 'Trenitalia trains', italo: 'Italo trains' }, down: f => `${f}: data not available right now.`, expired: f => `${f}: the published timetable has run out.`, 'no-live': f => `${f}: no live delays, timetable only.`,
    what: 'What is happening?', move: 'Drag the map so the circle is on the place.', close: 'Close', sent: 'Thanks. Other riders can see it now.', many: 'You have sent several reports. Try again in 10 minutes.', err: 'That did not go through. Try again.', emergency: 'In danger? Call 112 first.',
    still: 'Is it still there?', yes: 'Yes', no: 'No longer', voted: 'Thanks for checking.', votedAlready: 'You have already answered for this report.', reportGone: 'This report is no longer active.', confirms: n => n === 1 ? '1 rider reported this' : `${n} riders confirmed this`,
    types: { unsafe: 'Feels unsafe', crowded: 'Very crowded', delay: 'Long wait', broken: 'Something broken', strike: 'Strike or closure' } },
  it: { bus: 'Bus', tram: 'Tram', train: 'Treni', stations: 'Stazioni', traffic: 'Traffico', report: 'Segnala', view: ['Piana', '3D'], filterPh: 'Filtra linea (14, T2, C1, SMN…)', follow: 'Segui', following: 'Non seguire',
    stopNone: 'Nessun tram nella prossima ora.', tramHere: 'Tram appena arrivato qui', tramHereOk: l => `Grazie! Posizione live calibrata per ${l}.`, tramHereNone: 'Nessun tram è previsto vicino a questa fermata adesso.',
    onTime: 'In orario', late: n => `${n} min di ritardo`, early: n => `${n} min in anticipo`,
    noDelay: 'Ritardo non disponibile', next: 'Prossima fermata', to: 'Per', from: 'Da', gps: 'Posizione GPS inviata dal bus', predicted: 'Posizione stimata: ultimo punto GPS più passaggi previsti', kinematic: 'Posizione stimata: ultimo punto GPS più velocità recente del bus', corridor: 'Posizione stimata: ultimo punto GPS più traffico live sulla linea', crowd: 'Calibrato da una segnalazione passeggero', delayS: 'Posizione stimata, non GPS: orario più ritardo in tempo reale', timetable: 'Posizione stimata, non GPS: solo orario',
    spread: m => `±${m} m`, sigs: n => n === 1 ? '1 semaforo avanti' : `${n} semafori avanti`,
    factors: { jam: 'Traffico intenso', rain: 'Pioggia', 'heavy-rain': 'Pioggia forte', fog: 'Nebbia', strike: 'Disagio servizio', diversion: 'Deviazione percorso', congestion: 'Lavori / rallentamenti', event: 'Segnalazione in zona', roadworks: 'Cantiere stradale' },
    spotBtn: 'Sono a bordo / Avvistato qui', spotting: 'Verifica posizione…', spotOk: 'Grazie! Posizione live calibrata.', spotFar: 'Sembri troppo lontano dal percorso per calibrarlo.', spotNoGeo: 'Serve l’accesso alla posizione per calibrare.', spotMany: 'Troppe calibrazioni ravvicinate. Riprova tra qualche minuto.',
    updated: n => `Aggiornato ${n}`, lastGps: n => `Ultimo GPS ${n}`, sec: n => `${n} s fa`, min: n => `${n} min fa`, platform: 'binario', within: m => `Nelle nostre prove, 8 stime su 10 erano entro ${m} m.`, official: 'Avvisi del gestore', cancelled: 'Cancellato', none: 'Nessun treno nelle prossime tre ore.', loading: 'Caricamento…', fail: 'Connessione assente. Ultime posizioni note.', wait: 'In attesa dei dati in tempo reale dal server.',
    feeds: { bus: 'Bus', tram: 'Tram', trenitalia: 'Treni Trenitalia', italo: 'Treni Italo' }, down: f => `${f}: dati non disponibili in questo momento.`, expired: f => `${f}: l'orario pubblicato è scaduto.`, 'no-live': f => `${f}: ritardi in tempo reale assenti, solo orario.`,
    what: 'Che cosa succede?', move: 'Sposta la mappa finché il cerchio è sul posto.', close: 'Chiudi', sent: 'Grazie. Ora la vedono anche gli altri.', many: 'Hai inviato più segnalazioni. Riprova tra 10 minuti.', err: 'Invio non riuscito. Riprova.', emergency: 'In pericolo? Chiama prima il 112.',
    still: 'È ancora così?', yes: 'Sì', no: 'Non più', voted: 'Grazie della conferma.', votedAlready: 'Hai già risposto per questa segnalazione.', reportGone: 'Questa segnalazione non è più attiva.', confirms: n => n === 1 ? 'Segnalato da 1 persona' : `Confermato da ${n} persone`,
    types: { unsafe: 'Poco sicuro', crowded: 'Molto affollato', delay: 'Lunga attesa', broken: 'Guasto', strike: 'Sciopero o chiusura' } }
};
const copy = {
  en: {
    search:'Line, stop or landmark', clear:'Clear', empty:'No matches. Try a different line or stop.', saved:'Favorites', save:'☆ Save', remove:'★ Saved', recent:'Recent searches',
    explore:'Explore Florence', cinema:'Cinema', ride:'Ride along', exit:'Back to map', replay:'Replay', play:'Play', pause:'Pause', pulse:'City pulse',
    near:'Nearby stops', none:'No stops found nearby.', noSaved:'Save a stop or line with ☆ to find it here.', station:'Station', landmark:'Landmark',
    liveBus:'Operator predictions · next hour', noBus:'No predicted arrivals in the next hour.', unavailable:'Predictions unavailable.', boardError:'Unable to load arrivals. Retrying…',
    timeline:'Upcoming stops', remind:'Remind me', cancel:'Cancel', minutes:'5 min before', reminder:'Reminder. It follows the live prediction when there is one. Keep this tab open and active.', due:'Coming up', alerts:'Reminders',
    expiredAlert:'That time has passed.', unavailableStorage:'Saved for this session only.', later:'No recorded frames yet.', replayInfo:'Minute snapshots · up to 24 hours since restart · excludes rider sightings',
    slow:'Slow traffic areas', lateCount:'Vehicles ≥ 5 min late', warnings:'Rider warnings', roadOff:'Roadworks data unavailable', sigOff:'Signal data unavailable', live:'Live', arrival:'Expected', historyError:'Replay unavailable', back:'Live map', nearMe:'Near me', nearNone:'No stops within 450 m.', nearView:'Your location is unavailable. Showing stops near the centre of the map.', walkMin:m=>`${m} min walk`, remMoved:(l,h)=>`Reminder shifted · ${l} now ${h}`,
    expiring:(f,d)=>f+' timetable valid through '+d.slice(6)+'/'+d.slice(4,6)+'.'
  },
  it: {
    search:'Linea, fermata o luogo', clear:'Cancella', empty:'Nessun risultato. Prova un’altra linea o fermata.', saved:'Preferiti', save:'☆ Salva', remove:'★ Salvato', recent:'Ricerche recenti',
    explore:'Esplora Firenze', cinema:'Cinema', ride:'A bordo', exit:'Torna alla mappa', replay:'Rivedi', play:'Riproduci', pause:'Pausa', pulse:'La città ora',
    near:'Fermate vicine', none:'Nessuna fermata vicina.', noSaved:'Salva una fermata o linea con ☆ per ritrovarla qui.', station:'Stazione', landmark:'Luogo',
    liveBus:'Previsioni del gestore · prossima ora', noBus:'Nessun arrivo previsto nella prossima ora.', unavailable:'Previsioni non disponibili.', boardError:'Arrivi non disponibili. Nuovo tentativo in corso…',
    timeline:'Prossime fermate', remind:'Avvisami', cancel:'Annulla', minutes:'5 min prima', reminder:'Promemoria. Segue la previsione in tempo reale, se disponibile. Tieni questa scheda aperta e attiva.', due:'In arrivo', alerts:'Promemoria',
    expiredAlert:'Orario già passato.', unavailableStorage:'Salvato solo per questa sessione.', later:'Nessuna registrazione disponibile.', replayInfo:'Un’immagine al minuto · fino a 24 ore dal riavvio · avvistamenti esclusi',
    slow:'Zone di traffico lento', lateCount:'Mezzi con almeno 5 min di ritardo', warnings:'Segnalazioni', roadOff:'Dati cantieri non disponibili', sigOff:'Dati semafori non disponibili', live:'In tempo reale', arrival:'Previsto', historyError:'Registrazione non disponibile', back:'Mappa in diretta', nearMe:'Vicino a me', nearNone:'Nessuna fermata entro 450 m.', nearView:'Posizione non disponibile. Fermate vicine al centro della mappa.', walkMin:m=>`${m} min a piedi`, remMoved:(l,h)=>`Promemoria aggiornato · ${l} ora ${h}`,
    expiring:(f,d)=>'Orario '+f+' valido fino al '+d.slice(6)+'/'+d.slice(4,6)+'.'
  }
};
for (const code of ['en','it']) Object.assign(T[code], copy[code]);
Object.assign(T.en,{
  heat:'Delay heatmap', heatInfo:'Concentration of vehicles ≥ 5 min late', noCalendar:()=> 'No published tram service for today.', until:'Tram timetable through', pairs:'Buses running close together',
  closePair:'Another bus on this route is expected within one minute at the next stop.',
  economy:'Battery saver', batches:'GPS updates', p90:'90% of errors within', replayDay:'Service date',
  chart:'Median error by GPS update', replayInfo:'One frame per minute · up to seven days · rider sightings excluded',
  fresh:'Recent GPS', older:'Older GPS', scheduled:'Schedule only', liveDelay:'Live delay', observed:'Rider sighting'
});
Object.assign(T.it,{
  heat:'Mappa ritardi', heatInfo:'Concentrazione di mezzi con almeno 5 min di ritardo', noCalendar:()=> 'Servizio tram di oggi assente dal calendario pubblicato.', until:'Orario tram valido fino al', pairs:'Bus ravvicinati',
  closePair:'Alla prossima fermata è previsto un altro bus della stessa linea entro un minuto.',
  economy:'Risparmio batteria', batches:'Aggiornamenti GPS', p90:'90% degli errori entro', replayDay:'Data del servizio',
  chart:'Errore mediano per aggiornamento GPS', replayInfo:'Un fotogramma al minuto · fino a sette giorni · avvistamenti esclusi',
  fresh:'GPS recente', older:'GPS meno recente', scheduled:'Solo orario', liveDelay:'Ritardo in tempo reale', observed:'Avvistamento'
});
T.it.factors.snow='Neve'; T.en.factors.snow='Snow';
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let economy=!!navigator.connection?.saveData;
try { if (localStorage.getItem('eco')!==null) economy=localStorage.getItem('eco')==='true'; } catch {}
let tramCalendar=null;
let lang = 'en'; try { lang = localStorage.getItem('lang') || (navigator.language?.startsWith('it') ? 'it' : 'en'); } catch {}
if (!T[lang]) lang = 'en';
let t = T[lang];
const COLOR = { bus: '#1559d6', tram: '#7a1fc2', Trenitalia: '#c8102e', Italo: '#7d0f26', report: '#f07a4b' };
const colorOf = v => v.mode === 'train' ? COLOR[v.operator] || COLOR.Trenitalia : COLOR[v.mode];
const STATIONS = [['smn', 'Santa Maria Novella', 11.2480, 43.7765], ['campo-di-marte', 'Campo di Marte', 11.2765, 43.7775], ['rifredi', 'Rifredi', 11.2363, 43.8003]];
const LANDMARKS = [
  ['Campanile di Giotto',11.255695,43.77285], ['Battistero di San Giovanni',11.255055,43.773145],
  ['Basilica di Santa Maria Novella',11.24937,43.77462], ['Duomo', 11.25625, 43.77313], ['Ponte Vecchio', 11.2531, 43.7680], ['Palazzo Vecchio', 11.2562, 43.7693],
  ['Palazzo Pitti', 11.2500, 43.7652], ['Santa Croce', 11.2627, 43.7684], ['Piazzale Michelangelo', 11.2651, 43.7629],
  ['Stadio Artemio Franchi',11.28274,43.78078], ['Fortezza da Basso', 11.2496, 43.7817]
];

// --- Map ---
const prefersDark = matchMedia('(prefers-color-scheme: dark)');
const dark = prefersDark.matches || Florence3D.sunLighting(false).night;
const P = dark
  ? { ground: '#101e34', urban: '#172840', civic: '#1d3048', water: '#167f91', bank: '#46c7cb', park: '#153932', wood: '#102f30', piazza: '#27394f',
      road: '#425671', casing: '#101929', bridge: '#547189', rail: '#8d9a9b', railBed: '#23334c',
      wall: '#805e59',
      name: '#dfe9e6', sub: '#9bb6b0', halo: '#101e34', sky: '#0b152d', horizon: '#243c58', sun: '#d4e2f0' }
  : { ground: '#e5e7df', urban: '#ecece4', civic: '#e2e5dc', water: '#7bb5ae', bank: '#5a9790', park: '#b8d0a3', wood: '#a7c491', piazza: '#f3f0e7',
      road: '#ffffff', casing: '#cfd3c9', bridge: '#faf8f2', rail: '#6b7472', railBed: '#cfd4ce',
      wall: '#e8b79c',
      name: '#25332f', sub: '#52655f', halo: '#f7f7f2', sky: '#d8e3df', horizon: '#eceee7', sun: '#fff5e6' };
const sunNow = () => window.Florence3D?.sunLighting ? Florence3D.sunLighting(dark) : { mapAz: 205, mapPol: 36 };
const real = () => { const sun = sunNow(); return ({ version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  light: { anchor: 'map', color: P.sun, intensity: dark ? 0.35 : 0.48, position: [1.15, sun.mapAz, sun.mapPol] },
  sky: { 'sky-color': P.sky, 'horizon-color': P.horizon, 'fog-color': P.horizon, 'sky-horizon-blend': 0.55, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.45 },
  sources: {
    omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap contributors · OpenFreeMap · Regione Toscana (CC BY) · <a href="https://dati.toscana.it/dataset/tramvia-cantieri-321-odierna" target="_blank" rel="noopener">Comune di Firenze (CC BY 4.0)</a> · BusOne (busone.app), Trenitalia, Italo' },
    landmarks: { type: 'geojson', data: { type: 'FeatureCollection', features: LANDMARKS.map(([name, lon, lat]) => ({ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [lon, lat] } })) } }
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': P.ground } },
    { id: 'urban', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'retail', 'suburb']]], paint: { 'fill-color': P.urban, 'fill-opacity': .65 } },
    { id: 'civic', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['hospital', 'school', 'stadium', 'cemetery', 'railway']]], paint: { 'fill-color': P.civic, 'fill-opacity': .75 } },
    { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland']]], paint: { 'fill-color': P.park, 'fill-opacity': .7 } },
    { id: 'wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': P.wood, 'fill-opacity': .75 } },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': P.park, 'fill-opacity': .78 } },
    { id: 'piazza', type: 'fill', source: 'omt', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'pedestrian'], paint: { 'fill-color': P.piazza, 'fill-opacity': .9 } },
    { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': P.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 16, 4.5] } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': P.water } },
    { id: 'water-edge', type: 'line', source: 'omt', 'source-layer': 'water', paint: { 'line-color': P.bank, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, .6, 16, 2], 'line-opacity': .55 } },
    { id: 'road-casing', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 13.5, filter: ['all', ['!=', ['get', 'brunnel'], 'bridge'], ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'path', 'ferry']]]]], layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': P.casing, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13.5, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 5, ['secondary', 'tertiary'], 3.2, 1.8], 17, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 18.5, ['secondary', 'tertiary'], 13, 9.5]] } },
    { id: 'road', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['all', ['!=', ['get', 'brunnel'], 'bridge'], ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'path', 'ferry']]]]], layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['match', ['get', 'class'], 'pedestrian', P.piazza, P.road], 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 1.5, ['secondary', 'tertiary'], .8, .3], 17, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 15.5, ['secondary', 'tertiary'], 10.5, 7.5]] } },
    { id: 'rail-bed', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': P.railBed, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 16, 4.5] } },
    { id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': P.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 16, 2], 'line-dasharray': [3, 2] } },
    { id: 'bridge-casing', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['all', ['==', ['get', 'brunnel'], 'bridge'], ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry']]]]], layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': P.casing, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 2.6, 17, 17] } },
    { id: 'bridge', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['all', ['==', ['get', 'brunnel'], 'bridge'], ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry']]]]], layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': P.bridge, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 1.6, 17, 13.5] } },
    { id: 'buildings', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13,
      // Only standalone outlines. Some OpenFreeMap IDs combine whole city blocks.
      filter: ['all',['<', ['coalesce', ['get', 'render_height'], 8], 45],
        ['!', ['in', ['id'], ['literal',[437682602,2521135562,7775630492,7775630382]]]]], paint: {
      'fill-extrusion-color': P.wall,
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': .92, 'fill-extrusion-vertical-gradient': true } },
    { id: 'neighbourhoods', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 11.5, maxzoom: 15.6, filter: ['in', ['get', 'class'], ['literal', ['neighbourhood', 'suburb', 'quarter']]],
      layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 15, 12], 'text-letter-spacing': 0.14 },
      paint: { 'text-color': P.sub, 'text-halo-color': P.halo, 'text-halo-width': 1.5, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, .8, 15.6, 0] } },
    { id: 'streets', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 15, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5 }, paint: { 'text-color': P.name, 'text-halo-color': P.halo, 'text-halo-width': 1.6 } },
    { id: 'landmarks', type: 'symbol', source: 'landmarks', minzoom: 13.2, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13.2, 11, 16, 13], 'text-optional': true, 'text-padding': 6 },
      paint: { 'text-color': dark ? '#ffe1ad' : P.name, 'text-halo-color': P.halo, 'text-halo-width': 2, 'text-opacity': 1 } }
  ] }); };
const map = new maplibregl.Map({ container: 'map', fadeDuration: 0, style: DEMO ? DEMO.style(P) : real(), center: [11.2545, 43.7738], zoom: innerWidth < 600 ? 14.2 : 14.6, pitch: 58, bearing: -18, minZoom: 10, maxZoom: 20, maxPitch: 72,
  maxBounds: [[10.9, 43.6], [11.65, 43.98]], attributionControl: false, canvasContextAttributes: { antialias: true } });
map.addControl(new maplibregl.AttributionControl({ compact: innerWidth >= 800 }), innerWidth < 800 ? 'top-left' : 'bottom-right');
if (!DEMO) map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: true, positionOptions: { enableHighAccuracy: true } }), 'top-right');
window.map = map; window.fleetNow = () => [...fleet].map(([id, o]) => ({ id, mode: o.v.mode, source: o.v.source, track: o.track, far: o.far, ...pos(o, performance.now()) })); // for tests

const fc = f => ({ type: 'FeatureCollection', features: f });
const pills = new Set(), pillSprites = new Map();
function makePillCanvas(text, bg, round) {
  const key = `${text}|${bg}|${round ? 1 : 0}`;
  let s = pillSprites.get(key);
  if (s) return s;
  const r = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas'), g = c.getContext('2d'), font = '700 12.5px Figtree,system-ui,sans-serif';
  g.font = font; const w = Math.max(24, Math.ceil(g.measureText(text).width) + 12), h = 23;
  c.width = w * r; c.height = h * r; g.scale(r, r); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = bg; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, round ? 11 : 6); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.fillText(text, w / 2, h / 2 + 0.5);
  s = { c, w, h }; pillSprites.set(key, s);
  return s;
}
function pill(text, bg, round) {
  const id = `p|${text}|${bg}`;
  if (pills.has(id)) return id;
  const s = makePillCanvas(text, bg, round), g = s.c.getContext('2d');
  map.addImage(id, g.getImageData(0, 0, s.c.width, s.c.height), { pixelRatio: s.c.width / s.w }); pills.add(id);
  return id;
}

const fleet = new Map(), hidden = new Set();
let reports = [], picked = null, following = null, filterQ = '', showTraffic = false, showBikes = false, bikesData = null, focusZone = null, everySec = DEMO ? 1 : 5, lastOk = 0, sheet = null, ready = false;
const matchesFilter = v => selectedLine ? v.mode === selectedLine.mode && name(v) === selectedLine.label && v.dest === selectedLine.alias : matches(v,filterQ);
map.on('load', async () => {
  try { await document.fonts.load('700 13px Figtree'); } catch {}
  const src = id => map.addSource(id, { type: 'geojson', data: fc([]) });
  ['lines', 'traffic', 'bikes', 'selection', 'places','bus-stops'].forEach(src);
  const under = map.getLayer('buildings') ? 'buildings' : undefined;
  map.addLayer({ id: 'bike-lanes', type: 'line', source: 'bikes', filter: ['==', ['get', 'kind'], 'lane'], layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1d9b72', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.8, 16, 4], 'line-opacity': .8 } }, under);
  map.addLayer({ id: 'bike-hubs', type: 'circle', source: 'bikes', filter: ['==', ['get', 'kind'], 'hub'], layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3.5, 16, 7], 'circle-color': '#127a58', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } }, under);
  map.addLayer({ id: 'traffic-ribbon', type: 'line', source: 'traffic', filter: ['==', ['geometry-type'], 'LineString'], layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'tier'], 'jam', '#cf3a28', 'slow', '#e8b322', '#209a61'], 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 6.5], 'line-offset': ['interpolate', ['linear'], ['zoom'], 12, 2, 16, 4.5], 'line-opacity': ['case',['==',['get','samples'],1],.6,.96] } }, under);
  map.addLayer({ id: 'lines', type: 'line', source: 'lines', filter: ['==', ['get', 'mode'], 'tram'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': COLOR.tram, 'line-width': 3.5, 'line-opacity': .78 } }, under);
  map.addLayer({ id:'bus-stops', type:'circle', source:'bus-stops', minzoom:15.5,
    paint:{'circle-radius':5,'circle-color':'white','circle-stroke-color':COLOR.bus,'circle-stroke-width':2} });
  map.addLayer({ id: 'tram-stops', type: 'circle', source: 'lines', minzoom: 13.8, filter: ['==', ['get', 'mode'], 'tram-stop'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13.8, 3, 17, 6], 'circle-color': '#ffffff', 'circle-stroke-color': COLOR.tram, 'circle-stroke-width': 2.2 } }, under);
  map.addLayer({id:'sel-done-case',type:'line',source:'selection',filter:['==',['get','kind'],'done'],
    paint:{'line-color':'#c5d0dd','line-width':6,'line-opacity':.95}},under);
  map.addLayer({id:'sel-done',type:'line',source:'selection',filter:['==',['get','kind'],'done'],
    paint:{'line-color':'#334258','line-width':4,'line-dasharray':[2,1.6]}},under);
  map.addLayer({ id: 'sel-halo', type: 'line', source: 'selection', filter: ['==', ['get', 'kind'], 'route'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 9, 'line-opacity': .96 } }, under);
  map.addLayer({ id: 'sel-route', type: 'line', source: 'selection', filter: ['==', ['get', 'kind'], 'route'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#faf4ff', 'line-width': 4.5, 'line-opacity': 1 } }, under);
  map.addLayer({ id: 'sel-spread', type: 'fill', source: 'selection', filter: ['==', ['get', 'kind'], 'spread'], paint: { 'fill-color': ['get', 'c'], 'fill-opacity': .20 } }, under);
  map.addLayer({ id: 'sel-spread-ring', type: 'line', source: 'selection', filter: ['==', ['get', 'kind'], 'spread'], paint: { 'line-color': ['get', 'c'], 'line-width': 2.6, 'line-opacity': .85, 'line-dasharray': [3, 2] } }, under);
  map.addLayer({ id: 'sel-gps-link', type: 'line', source: 'selection', filter: ['==', ['get', 'kind'], 'gps-link'], paint: { 'line-color': ['get', 'c'], 'line-width': 2.2, 'line-dasharray': [2, 2], 'line-opacity': .75 } });
  map.addLayer({ id: 'sel-signals', type: 'circle', source: 'selection', filter: ['==', ['get', 'kind'], 'signal'], paint: { 'circle-radius': 4, 'circle-color': '#f5b83d', 'circle-stroke-color': '#12382e', 'circle-stroke-width': 1.5 } });
  map.addLayer({ id: 'sel-gps-dot', type: 'circle', source: 'selection', filter: ['==', ['get', 'kind'], 'gps-dot'], paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 2.5 } });
  if (window.Florence3D) {
    if (!DEMO) {
      map.addLayer(Florence3D.createDistrictLayer(()=>economy || satellite.active()),'neighbourhoods');
      map.addLayer(Florence3D.createMonumentsLayer(dark,()=>!!sheet?.fiesole));
      prepareBridge(map,P.water);
    }
    map.addLayer(Florence3D.createFleetLayer(dark, visibleVehicles));
  }
  map.addLayer({ id: 'places', type: 'symbol', source: 'places', layout: { 'icon-image': ['get', 'i'], 'icon-allow-overlap': true, 'icon-anchor': 'bottom' } });
  ready = true;
  if (showTraffic) { map.setLayoutProperty('traffic-ribbon','visibility','visible'); loadTraffic(); }
  if (!DEMO) {
    const updateLight = () => {
      const sun = Florence3D.sunLighting(prefersDark.matches);
      map.setLight({ position:[1.15,sun.mapAz,sun.mapPol], color:sun.night?'#c4dcff':sun.golden?'#ffd6a2':'#fff6ea',
        intensity:sun.night ? .32 : sun.golden ? .46 : .53 });
      if (map.getLayer('bridge-neighbours')) map.setPaintProperty('bridge-neighbours','fill-extrusion-opacity',sun.night ? .77 : .9);
      map.setPaintProperty('buildings','fill-extrusion-opacity',sun.night ? .77 : .9);
      for (const id of ['water','bridge-water']) map.setPaintProperty(id,'fill-color',sun.night?'#167f91':'#74bcb5');
    };
    updateLight(); setInterval(updateLight,60000);
    prefersDark.addEventListener('change',updateLight);
  }
  loadLines(); poll(); requestAnimationFrame(frame);
  const requested=new URLSearchParams(location.search).get('monumento');
  const landmark=!DEMO && requested && placesIndex.find(item=>item.kind==='landmark' &&
    monumentViews.has(item.label) && fold(item.label)===fold(requested));
  await loadStops();
  if (landmark && !sheet && !query.value && !map.isMoving()) choose(landmark);
});
async function loadLines() {
  try {
    const l = DEMO ? DEMO.lines() : await (await fetch('/api/lines')).json();
    map.getSource('lines').setData(l);
    if (!l.features.length) setTimeout(loadLines, 1500);
  } catch { setTimeout(loadLines, 2500); }
}

// --- Data ---
let pollTimer = null, lastOkFrame = 0;
async function poll() {
  clearTimeout(pollTimer);
  let fast = false;
  try {
    if (!document.hidden && !historical) {
      const s = DEMO ? DEMO.state() : await fetch('/api/state', { signal: AbortSignal.timeout(15000) }).then(r => { if (!r.ok) throw 0; return r.json(); });
      take(s); lastOk = Date.now(); problems = s.problems || []; note(trouble() || (s.vehicles.length || DEMO ? '' : t.wait));
      fast = !DEMO && !s.vehicles.length;
    }
  } catch { note(t.fail); }
  pollTimer = setTimeout(poll, (fast ? 1.5 : everySec) * 1000);
}
let problems = [];
const trouble = () => problems.map(p => t[p.problem](t.feeds[p.feed],p.until)).join(' ');
function tramLink() {
  const info=gestNotice(lang);
  return external(info.label,info.url);
}
function note(m) {
  m ||= DEMO ? DEMO.note[lang] : '';
  const notice=$('notice');
  notice.hidden=!m || !!historical;
  notice.textContent=m;
  if (m && problems.some(p=>p.feed==='tram')) notice.append(tramLink());
}
function take(s) {
  lastOkFrame = performance.now();
  const now = performance.now(), seen = new Set(), viewport=map.getBounds();
  for (const v of s.vehicles) {
    seen.add(v.id);
    const o = fleet.get(v.id), age = Math.max(0, s.now - v.at);
    if (v.stationary || v.offRoute || v.originAt) {
      fleet.set(v.id,{v,a:v,t0:now,ms:everySec*1000,age,far:false,track:null});
      if (picked===v.id && v.path) loadPath(v.path);
      continue;
    }
    if (o && o.v.at === v.at && v.source === 'gps') { o.v = { ...v, lat: o.v.lat, lon: o.v.lon, d: o.v.d, bearing: o.v.bearing }; o.age = age; continue; } // nothing new from this bus
    const from = o ? pos(o, now) : v;
    const track = v.path && o?.v.path === v.path && from.d != null ? v.path : null; if (v.path && (picked===v.id || following===v.id || viewport.contains([v.lon,v.lat]))) loadPath(v.path);
    // A correction is driven, not jumped: never faster than this kind of vehicle goes. If the last estimate was
    // too far ahead, wait for the real one to catch up. Only a really large error is placed anew.
    let far = !!o && Math.hypot((from.lon - v.lon) * 80400, (from.lat - v.lat) * 111320) > 40 && !track;
    if (track) {
      const gap = v.d - from.d, max = topSpeed(v) * everySec, line = paths.get(track);
      if (gap < -500 || gap > max + 2500 || !line) far = Math.abs(gap) > 5;
      else if (gap < 0 || gap > max) { const d = gap < 0 ? from.d : from.d + max, at = along(line, d); if (at) { v.d = d; [v.lon, v.lat] = at; } }
    }
    fleet.set(v.id, { v, a: far ? v : from, t0: now, ms: everySec * 1000, age, far, track: far ? null : track });
  }
  for (const id of fleet.keys()) if (!seen.has(id)) fleet.delete(id);
  // Dynamically shift active stop reminders when a tracked vehicle's live ETA moves by >= 2 min
  if (alarms.size && !historical) {
    const byId = new Map(s.vehicles.map(v => [v.id, v]));
    for (const a of alarms.values()) {
      if (!a.vehicleId || !a.stopName) continue;
      const v = byId.get(a.vehicleId);
      const call = v?.upcoming?.find(u => u.name === a.stopName);
      if (call && Math.abs(call.expected - a.expected) >= 120) {
        a.due = movedDue(a, call.expected, Date.now() / 1000);
        a.expected = call.expected;
        toast(t.remMoved(a.label, hhmm(a.expected)));
        if (sheet?.type === 'saved') showSaved();
      }
    }
  }
  if (smartAlertsOn && !historical && favorites.length) {
    const fired = checkFavoriteAlerts(favorites, s.vehicles, smartCooldowns, Date.now(), lang);
    if (fired.length) {
      recentAlerts=[...fired,...recentAlerts.filter(a=>smartCooldowns.has(a.key))];
      const message=fired[0].text+(fired.length>1?' · +'+(fired.length-1)+' · '+smartText[lang].more:'');
      toast(message);
      if (sheet?.type==='saved') showSaved();
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Firenze dal vivo', {body:message}); } catch {}
    }
  }
  if (s.tram?.version && tramCalendar?.version!==s.tram.version) {
    loadLines();
    if (tramCalendar) loadStops();
  }
  if (paths.size>600) {
    const used=new Set(s.vehicles.map(v=>v.path));
    for (const id of paths.keys()) if (!used.has(id)) paths.delete(id);
  }
  tramCalendar=s.tram;
  conditions = s.conditions || {};
  if (cinema && following && !fleet.has(following)) leaveCinema();
  reports = s.reports; chips(); places(); lastLabel = 0; map.triggerRepaint();
  if (!results.hidden && !results.contains(document.activeElement)) suggest();
  if (sheet?.type === 'vehicle') { if (fleet.has(picked)) showVehicle(picked); else close(); }
}
const mix = (a, b, f) => a + (b - a) * f;
// Real street and track lines, fetched once each. Vehicles drive along them, never straight across the city.
const paths = new Map();
async function loadPath(id) {
  if (DEMO || paths.has(id)) return;
  paths.set(id, null);
  try { const r = await fetch('/api/path/' + encodeURIComponent(id)); if (!r.ok) throw 0; paths.set(id, await r.json()); } catch { setTimeout(() => paths.delete(id), 30000); }
}
function along(p, d) {
  const { points: q, cum: c } = p; let lo = 0, hi = c.length - 1;
  if (d < c[0] || d > c[hi]) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= d) lo = m; else hi = m; }
  const f = c[hi] > c[lo] ? (d - c[lo]) / (c[hi] - c[lo]) : 0;
  return [mix(q[lo][0], q[hi][0], f), mix(q[lo][1], q[hi][1], f)];
}
const topSpeed = v => v.mode === 'train' ? (/^(FR|FA|NTV)$/.test(v.line) ? 83 : 45) : 19; // metres per second
function pos(o, now) {
  // Smoothly extrapolate up to 35% past o.ms along the route so vehicles never stutter waiting for the next poll.
  const rawF = (now - o.t0) / o.ms, f = Math.min(1.35, Math.max(0, rawF)), a = o.a, b = o.v, line = o.track && paths.get(o.track);
  if (line && a.d != null) {
    const d = Math.min(line.cum[line.cum.length - 1], mix(a.d, b.d, f)), half = (SIZE[b.mode][0] / SIZE[b.mode][3]) / 2 + 4, at = along(line, d);
    // Heading from a point just behind to one just ahead, so corners are turned and not snapped.
    const back = along(line, d - half) || at, front = along(line, d + half) || at;
    if (at) { const dx = (front[0] - back[0]) * Math.cos(at[1] * Math.PI / 180), dy = front[1] - back[1]; return { lon: at[0], lat: at[1], d, bearing: dx || dy ? (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360 : b.bearing || 0 }; }
  }
  const fc1 = Math.min(1, f), A = a.bearing ?? b.bearing ?? 0, B = b.bearing ?? A, turn = ((B - A + 540) % 360) - 180;
  return { lon: mix(a.lon, b.lon, fc1), lat: mix(a.lat, b.lat, fc1), d: b.d == null ? undefined : a.d == null || o.track == null ? b.d : mix(a.d, b.d, fc1), bearing: A + turn * Math.min(1, fc1 * 2) };
}

// --- Drawing (60 FPS WebGL 3D vehicles + 60 FPS 2D Canvas HUD pills, zero GeoJSON worker churn!) ---
const SIZE = { bus: [12, 2.55, 3.3, 1], tram: [32, 2.6, 3.4, 5], train: [90, 3.2, 4, 4] }; // length, width, height in metres, cars
function ring(lon, lat, meters) {
  const kx = 1 / (111320 * Math.cos(lat * Math.PI / 180)), ky = 1 / 111320, pts = [];
  for (let i = 0; i <= 32; i++) { const a = i * Math.PI / 16; pts.push([lon + Math.cos(a) * meters * kx, lat + Math.sin(a) * meters * ky]); }
  return [pts];
}
let lastLabel = 0, hadSel = false, visibleCache = [], hudHits = [];
const hud = $('hud'), hctx = hud?.getContext('2d');
function sizeHud() {
  if (!hud) return;
  const r = Math.min(2, devicePixelRatio || 1), w = hud.clientWidth, h = hud.clientHeight;
  if (hud.width !== Math.round(w * r) || hud.height !== Math.round(h * r)) { hud.width = Math.round(w * r); hud.height = Math.round(h * r); }
}
function carAnchor(path,d,offset,length) {
  const front=along(path,d+offset+length*.5), back=along(path,d+offset-length*.5);
  if (!front || !back) return null;
  const dx=(front[0]-back[0])*Math.cos(front[1]*Math.PI/180),dy=front[1]-back[1];
  return {lon:(front[0]+back[0])/2,lat:(front[1]+back[1])/2,bearing:Math.atan2(dx,dy)*180/Math.PI};
}
function visibleVehicles() {
  if (historical) { const bounds=map.getBounds(); return visibleCache=historical.filter(x=>!hidden.has(x.mode) && bounds.contains([x.lon,x.lat])); }
  const now = performance.now(), b = map.getBounds(), out = [];
  for (const [id, o] of fleet) {
    const v = o.v; if (hidden.has(v.mode) || (id !== picked && !matchesFilter(v))) continue;
    const p = pos(o, now);
    if (!b.contains([p.lon, p.lat])) continue;
    if (v.path && !paths.has(v.path) && !document.hidden) loadPath(v.path);
    const rail=!economy && v.mode!=='bus' && p.d!=null && map.getZoom()>=17 && paths.get(v.path);
    const anchor=rail ? (offset,length)=>carAnchor(rail,p.d,offset,length) : null;
    out.push({ id, v, economy, anchor, mode: v.mode, lon: p.lon, lat: p.lat, bearing: p.bearing, color: picked && picked !== id ? '#78919b' : colorOf(v), picked: id === picked, prio: id === picked ? 9 : v.mode === 'train' ? 3 : v.mode === 'tram' ? 2 : 1 });
  }
  visibleCache = out;
  return out;
}
const barrier=barrierIcon(), barrierUrl=barrier.toDataURL();
let works=[];
function drawWorks(placed,W,H,zoom) {
  const active=sheet?.type==='traffic' && sheet.feature?.properties.roadwork && sheet.feature;
  const selected=active && works.find(f=>f.properties.title===active.properties.title && f.geometry.coordinates.join()===active.geometry.coordinates.join());
  const sites=selected?[selected,...works]:works;
  const size=zoom<14?23:28, gap=zoom<14?14:6;
  const label=makePillCanvas(roads[lang].site,'#921c2a',true);
  const labelled=[];
  for (const f of sites) {
    const p=map.project(f.geometry.coordinates), x=Math.round(p.x), y=Math.round(p.y);
    if (x<size/2 || x>W-size/2 || y<size/2 || y>H-size/2) continue;
    const left=x-size/2, top=y-size/2;
    if (!reserve(placed,left,top,size,size,gap)) continue;
    let x0=left-4, x1=left+size+4;
    if (!labelled.some(a=>Math.hypot(a.x-x,a.y-y)<310)) {
      for (const dir of [1,-1]) {
        const tx=dir===1?left+size+gap:left-gap-label.w;
        if (tx<4 || tx+label.w>W-4 || !reserve(placed,tx,y-12,label.w,24,4)) continue;
        hctx.fillStyle='#fff';
        hctx.fillRect(dir===1?x:left-gap,y-1,dir===1?size/2+gap+2:size/2+gap,2);
        hctx.drawImage(label.c,tx,y-12,label.w,24);
        labelled.push({x,y});
        x0=Math.min(x0,tx); x1=Math.max(x1,tx+label.w);
        break;
      }
    }
    hctx.drawImage(barrier,left,top,size,size);
    hudHits.push({work:f,x0,x1,y0:top-4,y1:top+size+4});
  }
}
function drawHud() {
  if (!hctx || !ready) return;
  sizeHud();
  const r = Math.min(2, devicePixelRatio || 1), W = hud.width / r, H = hud.height / r;
  hctx.setTransform(r, 0, 0, r, 0, 0);
  hctx.clearRect(0, 0, W, H);
  hudHits = [];
  if (!historical && !satellite.active() && !economy && performance.now()-lastOkFrame<30000)
    atmosphere(hctx,W,H,conditions.weather,map.getBearing(),performance.now(),reduced.matches);
  const list = visibleCache;
  if (cinema) return;
  if (historical && sheet?.heat) {
    hctx.save();
    for (const item of list) {
      if (item.v.delay<300 || !Number.isFinite(item.v.delay)) continue;
      const {x,y}=map.project([item.lon,item.lat]), radius=36;
      const g=hctx.createRadialGradient(x,y,0,x,y,radius);
      g.addColorStop(0,'rgba(255,61,38,.8)');
      g.addColorStop(.55,'rgba(255,149,0,.4)');
      g.addColorStop(1,'rgba(255,200,24,0)');
      hctx.fillStyle=g;
      hctx.fillRect(x-radius,y-radius,2*radius,2*radius);
    }
    hctx.restore();
    return;
  }
  const zoom = map.getZoom(), gap = zoom < 13 ? 30 : zoom < 15 ? 10 : 5;
  const order = list.slice().sort((a,b) => b.prio - a.prio);
  const placed = [];
  if (sheet?.type==='parking' || sheet?.type==='cameras') return;
  if (!picked) {
    for (const [,label,lon,lat] of STATIONS) {
      const p = map.project([lon,lat]), icon = makePillCanvas(label,'#12382e');
      placed.push([p.x-icon.w/2-4,p.y-icon.h-4,p.x+icon.w/2+4,p.y+4]);
    }
    if (innerWidth<800) placed.push([0,0,W-60,satellite.active()?96:46],[W-60,0,W,60]);
  }
  if (showTraffic && !historical && !picked) drawWorks(placed,W,H,zoom);
  for (let i = 0; i < order.length; i++) {
    const item = order[i], pt = map.project([item.lon, item.lat]);
    if (pt.x < -40 || pt.x > W + 40 || pt.y < -30 || pt.y > H + 30) continue;
    if (picked && !item.picked) continue;
    const sp = makePillCanvas(name(item.v), item.color, false);
    const x = Math.round(pt.x - sp.w / 2), y = Math.round(pt.y - sp.h - 9);
    if (x < 0 || x+sp.w > W || y < 0 || y+sp.h > H) continue;
    if (!reserve(placed,x,y,sp.w,sp.h,gap)) continue;
    hctx.drawImage(sp.c, x, y, sp.w, sp.h);
    hudHits.push({ id: item.id, x0: x - 4, y0: y - 4, x1: x + sp.w + 4, y1: y + sp.h + 6 });
  }
}
map.on('render', drawHud);
function updateSelection(now) {
  if (!ready) return;
  const sel = [];
  if (picked && fleet.has(picked)) {
    const o = fleet.get(picked), v = o.v, p = pos(o, now), c = colorOf(v), line = v.path && paths.get(v.path);
    if (line?.points) for (const {kind,coordinates} of routeSections(line,p.d))
      sel.push({type:'Feature',properties:{kind,c},geometry:{type:'LineString',coordinates}});
    if (line?.signals?.length) for (const s of line.signals) sel.push({ type: 'Feature', properties: { kind: 'signal' }, geometry: { type: 'Point', coordinates: s } });
    if (v.spread > 15) sel.push({ type: 'Feature', properties: { kind: 'spread', c }, geometry: { type: 'Polygon', coordinates: ring(p.lon, p.lat, Math.min(v.spread, 600)) } });
    if (v.gpsLon != null && v.gpsLat != null && Math.hypot((v.gpsLon - p.lon) * 80400, (v.gpsLat - p.lat) * 111320) > 12) {
      sel.push({ type: 'Feature', properties: { kind: 'gps-link', c }, geometry: { type: 'LineString', coordinates: [[v.gpsLon, v.gpsLat], [p.lon, p.lat]] } });
      sel.push({ type: 'Feature', properties: { kind: 'gps-dot', c }, geometry: { type: 'Point', coordinates: [v.gpsLon, v.gpsLat] } });
    }
  }
  if (focusZone) {
    sel.push({ type: 'Feature', properties: { kind: 'spread', c: focusZone.color }, geometry: { type: 'Polygon', coordinates: ring(focusZone.lon, focusZone.lat, focusZone.radiusM) } });
    sel.push({ type: 'Feature', properties: { kind: 'gps-dot', c: focusZone.color }, geometry: { type: 'Point', coordinates: [focusZone.lon, focusZone.lat] } });
  }
  if (sel.length || hadSel) { map.getSource('selection').setData(fc(sel)); hadSel = sel.length > 0; }
}
let lastFollow = 0, lastPaint = 0;
map.on('dragstart', () => { if (following) { following = null; if (sheet?.type === 'vehicle' && picked) showVehicle(picked); } });
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || historical) return;
  const interval = economy ? 120 : following ? 32 : innerWidth<800 ? 66 : 40;
  if (now-lastPaint<interval && !following && !picked && !hadSel) return;
  const moving=visibleCache.some(x=>{
    const o=fleet.get(x.id);
    return o && (o.v.lon!==o.a.lon || o.v.lat!==o.a.lat);
  });
  const precipitation=['rain','heavy-rain','snow'].includes(conditions.weather?.label) && !economy && !satellite.active();
  if (!reduced.matches && (moving || precipitation) && now-lastPaint >= interval && now-lastOkFrame < everySec*1350) {
    lastPaint = now; map.triggerRepaint();
  }
  if (following && fleet.has(following) && now - lastFollow >= 1100) {
    lastFollow = now;
    const p = pos(fleet.get(following), now);
    map.easeTo({ center: [p.lon, p.lat], ...(cinema ? {bearing:p.bearing+22} : {}), duration: 1000, easing: x => x });
  }
  if ((picked || hadSel) && now - lastLabel >= (economy ? 1500 : 450)) { lastLabel = now; updateSelection(now); }
}
const name = v => [v.line, v.mode === 'train' ? v.number : ''].filter(Boolean).join(' ').slice(0, 14) || { bus: 'Bus', tram: 'Tram', train: t.train }[v.mode];
let renderedPlaces='';
function places() {
  if (!ready) return;
  const key=lang+'|'+(historical?'replay':JSON.stringify(reports.map(x=>[x.id,x.lon,x.lat,x.type])));
  if (key===renderedPlaces) return;
  renderedPlaces=key;
  const f = STATIONS.map(([id, n, lon, lat]) => ({ type: 'Feature', properties: { station: id, i: pill(n, '#12382e') }, geometry: { type: 'Point', coordinates: [lon, lat] } }));
  for (const r of historical ? [] : reports) f.push({ type: 'Feature', properties: { report: r.id, i: pill('! ' + (t.types[r.type] || ''), '#b8401a', true) }, geometry: { type: 'Point', coordinates: [r.lon, r.lat] } });
  map.getSource('places').setData(fc(f));
}

// --- Panels ---
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (text, fn, cls) => { const b = el('button', cls, text); b.onclick = fn; return b; };
const hhmm = s => new Date(s * 1000).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
const delayText = s => { const m = Math.round(s / 60); return m >= 1 ? t.late(m) : m <= -1 ? t.early(-m) : t.onTime; };
const ago = s => s < 90 ? t.sec(Math.round(s)) : t.min(Math.round(s / 60));
const sourceMarkers = [];
function clearSourceMarkers() {
  for (const marker of sourceMarkers.splice(0)) marker.remove();
}
function sourceMarker(item,text,action) {
  if (!ready) return;
  const node = btn(text, e => { e.stopPropagation(); action(); },'source-marker');
  node.setAttribute('aria-label',item.label+' · '+(item.kind==='parking' ? cityText[lang].parking : cityText[lang].camera));
  sourceMarkers.push(new maplibregl.Marker({element:node}).setLngLat([item.lon,item.lat]).addTo(map));
}
function placeMarker(lon, lat, text, cls, action) {
  if (!ready) return;
  const node = btn(text, e => { e.stopPropagation(); if (action) action(); }, 'map-pin ' + cls);
  node.setAttribute('aria-label', text);
  sourceMarkers.push(new maplibregl.Marker({ element: node, anchor: 'bottom', offset: [0, -6] }).setLngLat([lon, lat]).addTo(map));
}
function open(state, ...kids) {
  dismissLegend();
  clearSourceMarkers();
  results.hidden = true;
  if (state.type !== 'vehicle') {
    if (following) map.stop();
    following = null; picked = null;
  }
  if (focusZone && !(state.id && (state.type === 'campus' || state.type === 'bikes'))) { focusZone = null; updateSelection(performance.now()); }
  if (state.type !== 'history' && historical) { historical = null; chips(); places(); poll(); map.triggerRepaint(); }
  const s = $('sheet'), keep = sheet?.type === state.type && sheet.id === state.id ? s.scrollTop : 0;
  s.dataset.type = state.type;
  s.toggleAttribute('data-monument',!!state.monument);
  sheet = state; s.replaceChildren(...kids); s.hidden = false; s.scrollTop = keep;
  $('cross').hidden = state.type !== 'report';
  aim();
}
const aim = () => { const r = $('map').getBoundingClientRect(); $('cross').style.top = r.top + r.height / 2 + pad() + 'px'; };
const pad = () => { const p = map.getPadding(); return ((p.top || 0) - (p.bottom || 0)) / 2; };
function close() { clearSourceMarkers(); if (historical) { historical = null; chips(); places(); poll(); } if (following) map.stop(); $('sheet').hidden = true; $('cross').hidden = true; sheet = null; picked = null; following = null; focusZone = null; lastLabel = 0; updateSelection(performance.now()); map.triggerRepaint(); if (map.getPadding().bottom || map.getPadding().left) map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 300 }); }
const head = (title, tag, col) => { const h = el('div', 'head'); if (tag) { const x = el('span', 'tag', tag); x.style.background = col; h.append(x); } h.append(el('h2', '', title), btn(t.close, close)); return h; };

const notices = new Map(); let openNotice = null, spotStatus = null;
function showVehicle(id) {
  const o = fleet.get(id); if (!o) return;
  if (following && following !== id) { map.stop(); following = null; }
  const v = o.v; picked = id; lastLabel = 0; map.triggerRepaint();
  if (v.path) loadPath(v.path);
  const kids = [head(v.dest ? `${t.to} ${v.dest}` : v.operator, name(v), colorOf(v))];
  if (v.path && Number.isFinite(v.d)) {
    const key=el('div','route-key');
    key.style.setProperty('--route',colorOf(v));
    key.append(el('span','done',lang==='it'?'Già percorso':'Travelled'),el('span','ahead',lang==='it'?'Da percorrere':'Ahead'));
    kids.push(key);
  }
  kids.push(v.delay == null ? el('p', 'big', t.noDelay) : el('p', 'big ' + (v.delay >= 60 ? 'late' : 'ok'), delayText(v.delay)));
  const status=v.source==='timetable'?t.scheduled:v.source==='delay'?t.liveDelay:v.source==='crowd'?t.observed:o.age<120?t.fresh:t.older;
  kids.push(el('p','soft',status+(['timetable','crowd','delay'].includes(v.source)?'':' · '+ago(o.age))));
  if (v.stationary || v.offRoute) kids.push(el('p','soft',v.offRoute?roads[lang].detour:roads[lang].stopped));
  if (v.originAt) kids.push(el('p','',accuracyText[lang][v.originLive?'liveStart':'scheduledStart']+' · '+hhmm(v.originAt)));
  if (v.longLeg) kids.push(el('p','soft',accuracyText[lang].sparse));
  if (v.closePair) kids.push(el('p','late',t.closePair));
  const save = saveButton(lineItem(v));
  if (v.upcoming?.length) {
    const timeline = el('ul','timeline');
    for (const x of v.upcoming) {
      const li = el('li'), when = el('span');
      when.append(el('time','',hhmm(x.expected)),alarmButton(name(v)+' · '+x.name,x.expected,{vehicleId:id,stopName:x.name}));
      li.append(el('strong','',x.name),when); timeline.append(li);
    }
    kids.push(el('p','soft',t.timeline),timeline);
  } else if (v.next) kids.push(el('p', '', `${t.next}: ${v.next}${v.nextAt ? ', ' + hhmm(v.nextAt) : ''}`));
  const srcKey = v.source === 'delay' ? 'delayS' : (t[v.source] ? v.source : 'predicted');
  const isGpsRef = v.source === 'predicted' || v.source === 'kinematic' || v.source === 'corridor';
  const meta = el('div', 'meta');
  if (v.spread) {
    const b = el('span', 'badge' + (v.source === 'gps' || v.source === 'crowd' ? '' : ' est'));
    b.append(el('i'), document.createTextNode(t.spread(Math.round(v.spread / 10) * 10)));
    meta.append(b);
  }
  if (v.calibrated || v.expressUsed) meta.append(el('span','badge est',accuracyText[lang].active));
  if (v.signalsAhead) {
    const b = el('span', 'badge est');
    b.append(el('i'), document.createTextNode(t.sigs(v.signalsAhead)));
    meta.append(b);
  }
  if (v.factors) for (const f of v.factors) if (t.factors[f]) {
    const b = el('span', 'badge est');
    b.append(el('i'), document.createTextNode(t.factors[f]));
    meta.append(b);
  }
  if (meta.children.length) kids.push(meta);
  kids.push(el('p', 'soft', `${v.operator}. ${v.expressUsed?accuracyText[lang].expressSource:t[srcKey]}.${v.source === 'timetable' ? '' : ' ' + t[isGpsRef ? 'lastGps' : 'updated'](ago(o.age)) + '.'}${v.within ? ' ' + t.within(v.within) : ''}`));
  if (!DEMO && v.path) {
    const row = el('div', 'spot-row'), actions = el('div', 'spot-actions'), msg = el('p', 'soft', spotStatus?.id === id && Date.now() - spotStatus.at < 20000 ? spotStatus.text : '');
    const setMsg = text => { spotStatus = { id, text, at: Date.now() }; msg.textContent = text; };
    const followBtn = btn(following === id ? t.following : t.follow, () => {
      following = following === id ? null : id;
      lastFollow = 0;
      if (following) { const p = pos(o, performance.now()); focusAt(p.lon,p.lat,Math.max(map.getZoom(),15.5)); lastFollow = performance.now(); }
      showVehicle(id);
    });
    followBtn.setAttribute('aria-pressed', following === id);
    const b = btn(t.spotBtn, () => {
      if (!navigator.geolocation) { setMsg(t.spotNoGeo); return; }
      b.disabled = true; setMsg(t.spotting);
      navigator.geolocation.getCurrentPosition(async pos => {
        try {
          const res = await fetch('/api/sightings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ vehicleId: id, lat: pos.coords.latitude, lon: pos.coords.longitude }) });
          if (res.status === 201) { setMsg(t.spotOk); poll(); }
          else if (res.status === 422) { setMsg(t.spotFar); b.disabled = false; }
          else if (res.status === 429) { setMsg(t.spotMany); }
          else { setMsg(t.err); b.disabled = false; }
        } catch { setMsg(t.err); b.disabled = false; }
      }, () => { setMsg(t.spotNoGeo); b.disabled = false; }, { enableHighAccuracy: true, timeout: 10000 });
    });
    actions.append(followBtn,btn(t.ride,()=>enterCinema(id)), save);
    kids.splice(2,0,actions);
    row.append(b,msg); kids.push(row);
  } else kids.push(save);
  if (v.mode==='tram') kids.push(tramLink());
  if (v.notices) {
    const box = el('div', 'notices'), got = notices.get(v.notices);
    if (got) for (const n of got) { const d = el('details'); d.open = openNotice === n.id; d.append(el('summary', '', n.title[lang] || n.title.it || Object.values(n.title)[0]), el('p', 'soft', n.text[lang] || n.text.it || Object.values(n.text)[0] || '')); d.firstChild.onclick = () => { openNotice = d.open ? null : n.id; }; box.append(d); }
    else json('/api/notices/' + v.notices).then(l => { if (!Array.isArray(l)) return; notices.set(v.notices, l); setTimeout(() => notices.delete(v.notices), 300000); if (picked === id) showVehicle(id); }).catch(() => {});
    if (got?.length) kids.push(el('p', 'soft', t.official), box);
  }
  open({ type: 'vehicle', id }, ...kids);
}
async function showStop(stopId, stopName) {
  const body = el('ul'), state = { type: 'stop', id: stopId }, msg = el('p', 'soft');
  body.append(el('p', 'soft', t.loading));
  const row = el('div', 'spot-row'), calBtn = btn(t.tramHere, async () => {
    calBtn.disabled = true;
    try {
      const res = await fetch('/api/sightings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stopId }) });
      const d = await res.json();
      if (res.status === 201) { msg.textContent = t.tramHereOk(d.sighting?.line || 'Tram'); poll(); fill(); }
      else if (res.status === 422) { msg.textContent = t.tramHereNone; calBtn.disabled = false; }
      else if (res.status === 429) { msg.textContent = t.spotMany; }
      else { msg.textContent = t.err; calBtn.disabled = false; }
    } catch { msg.textContent = t.err; calBtn.disabled = false; }
  });
  row.append(calBtn, msg);
  const bus = stopId.startsWith('bus:'), mode = bus ? 'bus' : 'tram';
  const item = stops.find(x=>x.id===stopId) || stopItem(stopId,stopName,mode,...map.getCenter().toArray());
  const extras=bus?[el('p','soft',t.liveBus)]:[tramLink(),row];
  open(state,head(stopName, bus?'Bus':'Tram',COLOR[mode]),saveButton(item),...extras,body);
  const fill = async () => {
    if (sheet !== state || state.busy) return;
    if (document.hidden) { state.timer=setTimeout(fill,20000); return; }
    clearTimeout(state.timer);
    state.busy = true;
    try {
      const r = await fetch('/api/stop/' + encodeURIComponent(stopId));
      if (!r.ok) throw 0;
      const d = await r.json();
      if (sheet !== state) return;
      if (!bus) row.hidden=d.active===false && !d.arrivals.length;
      body.replaceChildren(...(d.arrivals.length ? d.arrivals.map(x => {
        const li = el('li'), late = x.delay != null && x.delay >= 60;
        const text = [x.line,x.dest].filter(Boolean).join(' · ');
        const label = fleet.has(x.vehicleId) ? btn(text,()=>{const v=fleet.get(x.vehicleId)?.v; if (v) { hidden.delete(v.mode); applyQuery(''); showVehicle(v.id); focusAt(v.lon,v.lat); }}) : el('strong','',text);
        li.append(el('time','',hhmm(x.expected)),label,alarmButton(x.line+' · '+stopName,x.expected,{vehicleId:x.vehicleId,stopName}));
        li.append(el('small',late?'late':'soft',x.delay == null ? (bus ? t.arrival : t[x.source]) : delayText(x.delay)));
        return li;
      }) : [el('p','soft',bus ? d.live ? t.noBus : t.unavailable : d.active===false?t.noCalendar():t.stopNone)]));
    } catch { body.replaceChildren(el('p', '', t.boardError)); }
    state.busy = false; state.timer = setTimeout(fill, 20000);
  };
  fill();
}
async function showStation(id = 'smn') {
  picked = null;
  const st = STATIONS.find(s => s[0] === id) || STATIONS[0];
  const tabs = el('div', 'tabs'); for (const s of STATIONS) { const b = btn(s[1], () => { showStation(s[0]); fly(s); }); b.setAttribute('aria-pressed', s === st); tabs.append(b); }
  const body = el('ul'), state = { type: 'station', id }; body.append(el('p', 'soft', t.loading));
  open(state, head(st[1]), saveButton(placesIndex.find(x=>x.id===id)), tabs, body);
  const fill = async () => {
    if (sheet !== state) return;
    if (document.hidden) { setTimeout(fill,30000); return; }
    try {
      const d = DEMO ? DEMO.board(id) : await (await fetch('/api/stations/' + id)).json();
      if (sheet !== state) return;
      body.replaceChildren(...(d.trains.length ? d.trains.map(x => {
        const li = el('li'), late = x.delay != null && x.delay >= 60;
        li.append(el('time', x.cancelled ? 'gone' : '', hhmm(x.planned)), el('strong', '', `${x.kind === 'arrival' ? t.from + ' ' : ''}${x.place}`), el('span', x.cancelled || late ? 'late' : x.delay == null ? 'soft' : 'ok', x.cancelled ? t.cancelled : x.delay == null ? '' : late ? '+' + Math.round(x.delay / 60) : t.onTime),
          el('small', '', [x.operator, [x.line, x.number].filter(Boolean).join(' '), x.platform ? `${t.platform} ${x.platform}` : ''].filter(Boolean).join(', ')));
        if (!x.cancelled && x.kind === 'departure' && x.expected > Date.now()/1000) {
          li.lastChild.append(alarmButton([x.line,x.number,st[1]].filter(Boolean).join(' · '), x.expected));
        }
        return li; }) : [el('p', '', t.none)]));
    } catch { body.replaceChildren(el('p', '', t.boardError)); }
    setTimeout(fill, 30000);
  };
  fill();
}
const fly = s => map.flyTo({ center: [s[2], s[3]], zoom: 15.4, padding: { top: 0, bottom: innerWidth < 800 ? innerHeight * .42 : 0, left: 0, right: 0 }, duration: 1200 });
function showReport() {
  if (following) map.stop();
  picked = following = null;
  const types = el('div', 'types');
  for (const k of Object.keys(T.en.types)) types.append(btn(t.types[k], async () => {
    const r = $('map').getBoundingClientRect(), at = map.unproject([r.width / 2, r.height / 2 + pad()]);
    types.querySelectorAll('button').forEach(b => { b.disabled = true; });
    let msg = t.err;
    try {
      const body = { type: k, lat: at.lat, lon: at.lng };
      const res = DEMO ? DEMO.report(body) : await fetch('/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async x => ({ status: x.status, ...(await x.json()) }));
      if (res.status === 201) { msg = t.sent; if (!reports.some(x => x.id === res.report.id)) reports.push(res.report); places(); } else if (res.status === 429) msg = t.many;
    } catch {}
    open({ type: 'done' }, head(msg));
  }));
  map.easeTo({ padding: { top: 0, bottom: innerWidth < 800 ? innerHeight * .34 : 0, left: 0, right: 0 }, duration: 300 });
  map.once('moveend', aim);
  open({ type: 'report' }, head(t.what), el('p', '', t.move), types, el('p', 'soft', t.emergency));
}
function showWarning(id) {
  const r = reports.find(x => x.id === id); if (!r) return;
  picked = null;
  const row = el('div', 'types'), vote = async ok => {
    let status = 0;
    try { if (DEMO) { DEMO.vote(id, ok); status = 200; } else status = (await fetch(`/api/reports/${id}/vote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok }) })).status; } catch {}
    row.replaceWith(el('p', '', status === 200 ? t.voted : status === 409 ? t.votedAlready : status === 404 ? t.reportGone : t.err));
  };
  row.append(btn(t.yes, () => vote(true)), btn(t.no, () => vote(false)));
  open({ type: 'warning' }, head(t.types[r.type]), el('p', '', `${t.confirms(r.yes)}. ${ago((Date.now() - r.at) / 1000)}.`), el('p', '', t.still), row);
}

function chips() {
  const n = { bus: 0, tram: 0, train: 0 }; for (const o of historical || fleet.values()) if (matchesFilter(o.v)) n[o.v.mode]++;
  const box = $('chips');
  if (!box.children.length) for (const m of Object.keys(n)) { const b = btn('', () => { hidden.has(m) ? hidden.delete(m) : hidden.add(m); chips(); lastLabel = 0; map.triggerRepaint(); }); b.dataset.m = m; const i = el('i'); i.style.background = m === 'train' ? COLOR.Trenitalia : COLOR[m]; b.append(i, el('span'), el('b')); box.append(b); }
  for (const b of box.children) { b.setAttribute('aria-pressed', !hidden.has(b.dataset.m)); b.children[1].textContent = t[b.dataset.m]; b.children[2].textContent = n[b.dataset.m]; }
}
let flat = false;
function words() {
  t = T[lang]; document.documentElement.lang = lang; $('lang').textContent = lang === 'en' ? 'IT' : 'EN'; $('lang').setAttribute('aria-label', lang === 'en' ? 'Italiano' : 'English');
  for (const k of ['stations', 'traffic', 'report']) $(k).textContent = t[k]; $('view').textContent = t.view[flat ? 1 : 0];
  query.placeholder = t.search;
  for (const [id,key] of [['q','search'],['qclear','clear'],['saved','saved'],['explore','explore']]) {
    $(id).title = t[key]; $(id).setAttribute('aria-label',t[key]);
  }
  $('exit').textContent = t.exit;
  results.hidden = true;
  renderSatbar(); chips(); places(); note(trouble());
}
let trafficTimer, trafficVersion=0, trafficData=null, trafficEmpty=false;
async function loadTraffic() {
  clearTimeout(trafficTimer);
  if (!showTraffic || !ready || DEMO) return;
  if (document.hidden) { trafficTimer=setTimeout(loadTraffic,20000); return; }
  const version=++trafficVersion;
  let data;
  try {
    data=await json('/api/traffic');
    if (!Array.isArray(data?.features)) throw new Error('Invalid traffic');
  } catch { data=null; }
  if (version!==trafficVersion || !showTraffic) return;
  trafficData=data;
  const ribbons=(data?.features||[]).filter(f=>f.geometry.type==='LineString');
  works=workSites(data?.features||[]);
  map.getSource('traffic').setData(fc(ribbons));
  if (data && !ribbons.length && sheet?.type!=='traffic' && !trafficEmpty) toast(roads[lang].waiting);
  trafficEmpty=!ribbons.length;
  if (sheet?.type==='traffic') renderTraffic(sheet,data);
  else if (!data) toast(cityText[lang].data);
  trafficTimer=setTimeout(loadTraffic,20000);
}

function trafficCenter(feature) {
  const {type,coordinates}=feature.geometry;
  return type==='LineString' ? coordinates[Math.floor(coordinates.length/2)] : coordinates;
}
function trafficLegend(includeWorks=false) {
  const legend=el('div','flow-key');
  for (const label of roads[lang].legend) legend.append(el('span','',label));
  if (includeWorks) {
    const row=el('strong','work-heading',roads[lang].works);
    row.prepend(workIcon());
    legend.append(row);
  }
  return legend;
}
function dismissLegend() {
  if ($('toast').querySelector('.flow-key')) $('toast').hidden=true;
}
function trafficPanel(feature) {
  dismissLegend();
  if (!ready) return toast(t.wait);
  const body=el('div','',t.loading);
  const state={type:'traffic',body,feature};
  open(state,head(roads[lang].title),body);

  if (!showTraffic) $('traffic').click();
  else if (trafficData) renderTraffic(state,trafficData);
  else loadTraffic();
  if (feature) focusAt(...trafficCenter(feature));
}

function workIcon() {
  const icon=document.createElement('img');
  icon.src=barrierUrl; icon.alt=''; icon.width=28; icon.height=28;
  return icon;
}
function renderTraffic({body,feature},data) {
  const r=roads[lang], c=cityText[lang];
  body.replaceChildren();
  if (!data) return body.append(el('p','soft',c.data));
  const list=data.features;
  if (feature) {
    const p=feature.properties;
    const current=list.find(f=>p.roadwork ? f.properties.roadwork && f.properties.title===p.title &&
      f.geometry.coordinates.join()===feature.geometry.coordinates.join() : f.properties.key===p.key);
    body.append(btn(r.all,()=>trafficPanel()));
    if (!current) return body.append(el('p','soft',r.gone));
    const x=current.properties;
    if (x.roadwork) {
      const heading=el('h3','work-heading',r.works);
      heading.prepend(workIcon());
      body.append(heading,el('p','big',x.title),el('p','soft',r.siteNote));
    }
    else {
      body.append(el('h3','',x.tier==='smooth'?r.smooth:x.jam?r.heavy:r.light),
        el('p','',Math.round(x.speed*3.6)+' km/h · '+x.samples+' '+(x.samples===1?r.sample:r.samples)+' · '+hhmm(x.at)),
        el('h3','',r.forecast));
      const grid=el('div','speed-grid');
      for (const m of [15,30,60]) {
        const cell=el('div','', '+'+m+' min');
        cell.append(el('strong','',x['kmh'+m]!=null?x['kmh'+m]+' km/h':'—'));
        grid.append(cell);
      }
      body.append(grid,el('p','soft',r.detail),el('p','soft',r.note));
    }
    for (const view of placesIndex.filter(i=>cameras.has(i.label) && distanceTo(i,trafficCenter(current))<=800))
      body.append(external(c.camera+' · '+view.label,cameraUrl(view.label,lang)));
  } else {

    const slow=list.filter(f=>f.geometry.type==='LineString' && f.properties.tier!=='smooth').sort((a,b)=>b.properties.jam-a.properties.jam || a.properties.speed-b.properties.speed);
    const works=workSites(list);
    const out=data.outlook;
    if (out?.level) {
      const lbl = out.level==='heavy' ? r.congested : out.level==='moderate' ? r.moderate : r.smooth;
      body.append(el('h3','',r.outlook), el('p','',lbl + (out.medianKmh!=null ? ' · ' + out.medianKmh + ' km/h' : '') + ' · ' + out.slowCells + '/' + out.activeCells + ' ' + r.share));
      if (out.forecast && (out.forecast.kmh15!=null || out.forecast.kmh30!=null || out.forecast.kmh60!=null)) {
        const grid=el('div','speed-grid');
        for (const m of [15,30,60]) {
          const cell=el('div','','+'+m+' min');
          cell.append(el('strong','',out.forecast['kmh'+m]!=null ? out.forecast['kmh'+m]+' km/h' : '—'));
          if (out.coverage) cell.append(el('small','',out.coverage['kmh'+m]+'/'+out.activeCells+' '+r.areas));
          grid.append(cell);
        }
        body.append(el('h3','',r.forecast),grid,el('p','soft',r.detail));
      }
    }
    const workLink=btn(r.works,()=>workHeading.scrollIntoView({block:'start'}),'work-heading');
    workLink.prepend(workIcon());
    body.append(trafficLegend(),el('p','soft',r.note),btn(c.cameras,cameraPanel));
    if (works.length) body.append(workLink);
    body.append(el('h3','',r.slow+' · '+slow.length));
    const status=trafficStatus({activeCells:list.filter(f=>f.geometry.type==='LineString').length,slowCells:slow.length},lang);
    if (status) body.append(el('p','soft',status));
    for (const f of slow.slice(0,6)) {
      const coords=trafficCenter(f), x=f.properties;
      let name=coords.slice().reverse().map(n=>n.toFixed(3)).join(', '), min=500;
      for (const s of stops) {
        const d=distanceTo(s,coords);
        if (d<min) { name=r.near+' '+s.label; min=d; }
      }
      body.append(btn(name+' · '+Math.round(x.speed*3.6)+' km/h',()=>trafficPanel(f),'road-item '+(x.jam?'heavy':'')));
    }
    const incs = Array.isArray(data.incidents) ? data.incidents : [];
    body.append(el('h3','',r.incidents+' · '+incs.length));
    body.append(el('p','soft',data.noticesAvailable?r.scope:r.unavailable));
    if (!incs.length && data.noticesAvailable) body.append(el('p','soft',r.noIncidents));
    for (const inc of incs) {
      if (inc.source==='operator') {
        const title = inc.title?.[lang] || inc.title?.it || Object.values(inc.title || {})[0] || inc.kind;
        body.append(el('p','soft',`${inc.line} · ${title}`));
      } else {
        const label = t.types[inc.kind] || inc.kind;
        body.append(btn(`${label} (${inc.confirms})`,()=>focusAt(inc.lon,inc.lat),'road-item heavy'));
      }
    }
    const workHeading=el('h3','work-heading',r.works);
    workHeading.prepend(workIcon());
    body.append(workHeading,el('p','soft',r.siteNote));
    for (const f of works) body.append(btn(f.properties.title || r.works,()=>trafficPanel(f),'road-item work'));
  }
  body.append(external(r.official,'https://mobilita.comune.firenze.it/muoversi/muoversi/viabilita.html'),external(c.roads,trafficCameras));
}
let stops = [], conditions = {}, historical = null, cinema = false, camera, toastTimer;
const results = $('results'), query = $('q');
function toast(text) {
  $('toast').textContent = text; $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').hidden = true, 8000);
}
async function json(url) {
  const res = await fetch(url, {signal:AbortSignal.timeout(12000)});
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
function readList(key) {
  try {
    const a = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(a)) return a.filter(x => typeof x?.key === 'string' && typeof x.label === 'string');
  } catch {}
  return [];
}
let favorites = readList('favorites'), recent = readList('recent');
const smartCooldowns = new Map();
let recentAlerts=[];
let smartAlertsOn = true;
try { const savedPref = localStorage.getItem('smartAlerts'); if (savedPref !== null) smartAlertsOn = savedPref === '1'; } catch {}
const alarms = new Map();
function persist(key, items) {
  try { localStorage.setItem(key, JSON.stringify(items)); } catch { toast(t.unavailableStorage); }
}
function saveButton(item) {
  const saved = () => favorites.some(x => x.key === item.key);
  const b = btn('', () => {
    favorites = saved() ? favorites.filter(x => x.key !== item.key) : [item, ...favorites];
    persist('favorites', favorites);
    if (sheet?.type === 'saved') showSaved();
    refresh();
  }, 'action');
  function refresh() {
    b.textContent = saved() ? t.remove : t.save;
    b.setAttribute('aria-pressed', saved());
  }
  refresh(); return b;
}
function alarmButton(label, expected, meta = {}) {
  // A followed vehicle keeps one reminder per stop while its predicted time moves.
  const key = meta.vehicleId && meta.stopName ? meta.vehicleId + '|' + meta.stopName : label + '|' + expected;
  if (expected <= Date.now()/1000) return el('span');
  const b = btn('', () => {
    if (alarms.has(key)) alarms.delete(key);
    else {
      const now = Date.now()/1000;
      if (expected <= now) return toast(t.expiredAlert);
      const due = expected - (expected - now > 300 ? 300 : 0);
      alarms.set(key, {label, expected, due, vehicleId: meta.vehicleId, stopName: meta.stopName});
      toast(hhmm(due) + ' · ' + t.reminder);
      if ('Notification' in window && Notification.permission === 'default') {
        try { Notification.requestPermission().catch(() => {}); } catch {}
      }
    }
    refresh();
  }, 'remind');
  function refresh() {
    b.textContent = alarms.has(key) ? t.cancel : t.remind;
    b.title = (expected - Date.now()/1000 > 300 ? t.minutes+' · ' : '') + t.reminder;
    b.setAttribute('aria-label',b.textContent+' · '+label+' · '+hhmm(expected));
    b.setAttribute('aria-pressed',alarms.has(key));
  }
  refresh(); return b;
}
setInterval(() => {
  const now = Date.now()/1000;
  for (const [key,a] of alarms) {
    if (now < a.due) continue;
    alarms.delete(key);
    if (sheet?.type === 'saved') showSaved();
    if (now > a.expected + 60) continue;
    const message = a.label + ' · ' + hhmm(a.expected);
    toast(t.due + ' · ' + message);
    try { if (Notification.permission === 'granted') new Notification(t.due, {body:message}); } catch {}
  }
}, 1000);
function showSaved() {
  const kids = [head(t.saved), ...favorites.map(resultRow)];
  if (!favorites.length) kids.push(el('p','soft',t.noSaved));
  const st = smartText[lang] || smartText.en;
  const smartBtn = btn(st.toggle, () => {
    smartAlertsOn = !smartAlertsOn;
    try { localStorage.setItem('smartAlerts', smartAlertsOn ? '1' : '0'); } catch {}
    if (smartAlertsOn && 'Notification' in window && Notification.permission === 'default') {
      try { Notification.requestPermission().catch(() => {}); } catch {}
    }
    showSaved();
  }, 'smart-toggle');
  smartBtn.setAttribute('aria-pressed', smartAlertsOn);
  kids.push(smartBtn, el('p','soft',st.toggleNote));
  const alerts=recentAlerts.filter(a=>Date.now()-a.at<900000);
  if (alerts.length) kids.push(el('h3','',st.recent),...alerts.map(a=>el('p','soft',hhmm(a.at/1000)+' · '+a.text)));
  if (alarms.size) kids.push(el('h3','',t.alerts));
  for (const [key,a] of alarms) kids.push(btn(hhmm(a.due)+' · '+a.label+' · '+t.cancel, () => { alarms.delete(key); showSaved(); }, 'result'));
  open({type:'saved'}, ...kids);
}
const stopItem = (id,label,mode,lon,lat) => ({ key:'stop:'+id, kind:'stop', id, label, mode, lon, lat });
const lineItem = v => ({ key:'line:'+v.mode+':'+name(v)+'|'+v.dest, kind:'line', label:name(v), mode:v.mode, alias:v.dest, line:v.line, number:v.number });
const placesIndex = [
  ...STATIONS.map(([id,label,lon,lat]) => ({key:'station:'+id, kind:'station', id, label, lon, lat, alias:id})),
  ...LANDMARKS.map(([label,lon,lat]) => ({key:'landmark:'+label, kind:'landmark', label, lon, lat})),
  ...campusPlaces
];
let stopTimer;
async function loadStops() {
  clearTimeout(stopTimer);
  if (DEMO) return;
  try {
    const list = await json('/api/stops');
    stops = list.map(s => stopItem(s.id,s.name,s.mode,s.lon,s.lat));
    map.getSource('bus-stops').setData(fc(stops.filter(x => x.mode === 'bus').map(x => ({
      type:'Feature', properties:{id:x.id,name:x.label,mode:'bus-stop'}, geometry:{type:'Point',coordinates:[x.lon,x.lat]}
    }))));
    if (!results.hidden) suggest();
  } catch {}
  stopTimer=setTimeout(loadStops, stops.some(x => x.mode === 'bus') && stops.some(x => x.mode === 'tram') ? 3600000 : 15000);
}
function resultRow(item) {
  const row = btn('', () => choose(item), 'result');
  const dot = el('i');
  dot.style.background = COLOR[item.mode] || (item.mode === 'train' ? COLOR.Trenitalia : item.kind === 'university' ? '#2c7a5b' : item.kind === 'school' ? '#d9822b' : '#ffb780');
  const sub = item.kind === 'line' ? item.alias || t[item.mode]
    : item.kind === 'parking' ? cityText[lang].parking
    : item.kind === 'university' ? campusText[lang].uniTag
    : item.kind === 'school' ? campusText[lang].schoolTag
    : t[item.mode || item.kind];
  row.append(dot, el('span','',item.label), el('small','',sub));
  return row;
}
function suggest() {
  results.replaceChildren();
  if (!filterQ) {
    if (recent.length) results.append(el('p','soft',t.recent), ...recent.map(resultRow));
  } else {
    const lines = new Map();
    for (const {v} of fleet.values()) {
      const item = lineItem(v);
      if (v.line || v.number) lines.set(item.key,item);
    }
    const items = suggestions([...lines.values(), ...placesIndex, ...stops], filterQ);
    results.append(...items.map(resultRow));
    if (!items.length) results.append(el('p','soft',t.empty));
  }
  results.hidden = !results.childElementCount;
}
let selectedLine = null;
function applyQuery(value, line = null) {
  query.value = value; filterQ = fold(value); selectedLine = line;
  $('qclear').hidden = !filterQ; chips(); lastLabel = 0; map.triggerRepaint();
}
// Bearings favour the principal facade. Reserve space above the target for tall towers.
const monumentViews=new Map([
  ['Stadio Artemio Franchi',[6,16.65,.45]],['Duomo',[39,17]],['Campanile di Giotto',[50,17.55]],['Battistero di San Giovanni',[-66,18]],
  ['Ponte Vecchio',[104,18]],['Basilica di Santa Maria Novella',[22,17.55]],['Santa Croce',[90,17.35]],
  ['Palazzo Vecchio',[65,17.35]],['Palazzo Pitti',[-155,16.7]]
]);
function focusAt(lon,lat,zoom=16,view) {
  if (satellite.active()) satellite.set(false);
  flat = false; $('view').textContent = t.view[0];
  const mobile=innerWidth<800, left=mobile?0:390;
  const bottom=mobile?Math.min(innerHeight*.4,$('sheet').offsetHeight+(view?64:0)):0;
  let top=0;
  if (view) {
    const available=Math.min(innerWidth-left,innerHeight*(mobile ? .51 : .88));
    zoom=Math.max(15.6,view[1]+Math.min(0,Math.log2(Math.max(240,available)/620)));
    top=Math.round(innerHeight*(mobile ? .34 : .23)*(view[2]??1));
  }
  map.flyTo({center:[lon,lat],zoom,pitch:view?58:zoom<14?12:48,bearing:view?.[0]??map.getBearing(),
    duration:900,padding:{top,left,right:0,bottom}});
}
function choose(item) {
  recent = [item,...recent.filter(x => x.key !== item.key)].slice(0,5); persist('recent',recent);
  results.hidden = true; query.blur(); close();
  item = stops.find(x=>x.key===item.key) || item;
  hidden.delete(item.mode);
  if (item.kind === 'line') {
    applyQuery(item.label,item);
    const vehicles = [...fleet.values()].filter(o=>matchesFilter(o.v));
    const rows = vehicles.map(({v})=>btn(t.to+' '+v.dest+' · '+(v.next || v.operator),()=>{
      showVehicle(v.id); focusAt(v.lon,v.lat);
    },'result'));
    open({type:'line'},head(item.label+' · '+(item.alias || t[item.mode])),saveButton(item),...(rows.length ? rows : [el('p','soft',t.empty)]));
    if (vehicles.length) {
      const bounds = new maplibregl.LngLatBounds();
      for (const {v} of vehicles) bounds.extend([v.lon,v.lat]);
      map.fitBounds(bounds,{maxZoom:16,padding:{top:50,right:45,bottom:innerWidth<800?Math.min(260,innerHeight*.3):50,left:innerWidth>=800?430:45},duration:900});
    }
    return;
  }
  applyQuery('');
  if (item.kind === 'station') showStation(item.id);
  else if (item.kind === 'stop') showStop(item.id,item.label);
  else if (item.kind === 'university' || item.kind === 'school') return showCampus(item);
  else {
    const near = stops.map(x=>({x,d:Math.hypot((x.lon-item.lon)*80400,(x.lat-item.lat)*111320)}))
      .filter(a=>a.d<=1000).sort((a,b)=>a.d-b.d).slice(0,6);
    const extra = [];
    if(item.key==='landmark:Stadio Artemio Franchi') {
      const reveal=lang==='it'?'Vedi la nuova Fiesole senza tetto':'View Fiesole without the roof';
      const restore=lang==='it'?'Torna allo stadio coperto':'Restore stadium roof';
      const toggle=btn(reveal,()=>{
        sheet.fiesole=!sheet.fiesole;
        toggle.textContent=sheet.fiesole?restore:reveal;
        toggle.setAttribute('aria-pressed',String(sheet.fiesole));
        if(sheet.fiesole) {
          focusAt(11.28325,43.78126,18,[37.4,18.05,.55]);
        } else focusAt(item.lon,item.lat,16,monumentViews.get(item.label));
        map.triggerRepaint();
      },'action fiesole-view');
      toggle.setAttribute('aria-pressed','false');
      if(!DEMO)extra.push(toggle);
      extra.push(el('p','soft',lang==='it'
        ? 'Dicembre 2026 · La nuova gradinata sorge davanti alla curva storica. Copertura e lavori sono ricostruiti da foto e progetto.'
        : 'December 2026 · The new stand sits in front of the historic curve. Construction details are estimated from photos and plans.'),
        external(lang==='it'?'Foto del 7 dicembre':'Photos from 7 December',
          'https://www.corrieredellosport.it/foto/calcio/serie-a/fiorentina/2026/12/07-153128478/fiorentina_lo_stadio_franchi_sta_prendendo_forma_tutte_le_immagini'),
        external(lang==='it'?'Progetto · Tavola 25':'Project · Sheet 25',
          'https://www.comune.firenze.it/riscossioneonline/system/files/2024-11/Presentazione%20Stadio_2.pdf#page=25'));
    }
    const url = cameraUrl(item.label,lang);
    if (url) extra.push(external(cityText[lang].camera+' · SkylineWebcams',url));
    if (item.kind==='parking') {
      const line = el('p','big',cityText[lang].loading);
      extra.push(line);
      const update = async () => {
        try {
          const lot = (await cityInfo()).lots.find(x=>'parking:'+x.id===item.key);
          line.textContent = lot ? availability(lot) : cityText[lang].stale;
        } catch { line.textContent = cityText[lang].data; }
        if (line.isConnected) setTimeout(update,30000);
      };
      update();
    }
    open({type:'landmark',id:item.key,monument:item.kind==='landmark' && monumentViews.has(item.label)},head(item.label),saveButton(item),...extra,el('p','soft',t.near),
      ...(near.length?near.map(({x,d})=>{const row=resultRow(x); row.lastChild.append(' · '+Math.round(d)+' m'); return row;}):[el('p','soft',t.none)]));
  }
  focusAt(item.lon,item.lat,16,item.kind==='landmark' && !DEMO ? monumentViews.get(item.label) : undefined);
}
query.oninput = () => { close(); applyQuery(query.value); suggest(); };
query.onfocus = () => { if (sheet) close(); suggest(); };
query.onkeydown = e => {
  if (e.key === 'Enter' && !results.hidden) results.querySelector('button')?.click();
  if (e.key === 'ArrowDown' && !results.hidden) { e.preventDefault(); results.querySelector('button')?.focus(); }
};
document.addEventListener('pointerdown', e => { if (!results.contains(e.target) && e.target !== query) results.hidden = true; });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (cinema) leaveCinema();
  else if (!results.hidden) { results.hidden = true; query.blur(); }
  else close();
});
$('qclear').onclick = () => { close(); applyQuery(''); query.focus(); };
$('saved').onclick = showSaved;
function enterCinema(id) {
  camera = {center:map.getCenter(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()};
  if (!ready) return toast(t.wait);
  if (satellite.active()) satellite.set(false);
  close(); cinema = true; document.body.classList.add('cinema'); $('exit').hidden = false;
  map.resize(); map.setPadding({top:0,left:0,right:0,bottom:0});
  map.setLayoutProperty('places','visibility','none');
  if (id && fleet.has(id)) {
    following = id; lastFollow = performance.now();
    const p = pos(fleet.get(id),lastFollow);
    map.easeTo({center:[p.lon,p.lat],bearing:p.bearing+22,zoom:fleet.get(id).v.mode==='train'?18.6:19.6,pitch:64,duration:1000});
  }
}
function leaveCinema() {
  following = null; cinema = false; document.body.classList.remove('cinema'); $('exit').hidden = true;
  map.setLayoutProperty('places','visibility','visible');
  map.resize(); map.easeTo({...camera,duration:800});
}
$('exit').onclick = leaveCinema;
function external(label,url) {
  const a = el('a','external',label+' ↗');
  a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}
const satbar = $('satbar');
function renderSatbar() {
  if (!satbar) return;
  satbar.hidden = !satellite.active();
  if (satbar.hidden) return;
  satbar.replaceChildren(
    ...satelliteYears.slice().reverse().map(y => {
      const b = btn(String(y), () => { satellite.set(true, y); });
      b.setAttribute('aria-pressed', satellite.year() === y);
      return b;
    }),
    btn(cityText[lang].map, () => satellite.set(false))
  );
}
const satellite = satelliteLayer(map,()=>{
  toast(cityText[lang].unavailable);
  document.querySelector('#satellite')?.setAttribute('aria-pressed','false');
},()=>renderSatbar());
function frameSources(items) {
  if (!items.length || !ready) return;
  if (satellite.active()) satellite.set(false);
  const bounds = new maplibregl.LngLatBounds();
  for (const item of items) bounds.extend([item.lon,item.lat]);
  const mobile = innerWidth < 800, height = $('map').clientHeight;
  const overlap = $('map').getBoundingClientRect().bottom - $('sheet').getBoundingClientRect().top;
  const bottom = mobile ? Math.min(overlap+76, Math.max(0,height-145)) : 48;
  flat = true; $('view').textContent = t.view[1];
  map.jumpTo({pitch:0,bearing:0,padding:{top:0,left:0,right:0,bottom:0}});
  map.fitBounds(bounds,{pitch:0,bearing:0,duration:750,maxZoom:15,
    padding:{top:mobile?76:48,right:58,left:mobile?46:445,bottom}});
}
function cameraPanel() {
  const c = cityText[lang];
  const views = placesIndex.filter(p=>cameras.has(p.label));
  const rows = views.map(item=>{
    const row = el('div','camera-row');
    row.append(btn(item.label,()=>choose(item)),external(c.camera,cameraUrl(item.label,lang)));
    return row;
  });
  const info=rows.map(()=>el('div','soft',t.loading));
  open({type:'cameras'},head(c.cameras),el('p','soft',c.cameraNote),btn(roads[lang].title,()=>trafficPanel()),
    ...rows.flatMap((row,i)=>[row,info[i]]),external(c.roads,trafficCameras));
  async function update() {
    if (!info[0]?.isConnected) return;
    if (!document.hidden) {
      try {
        const data=await json('/api/traffic');
        views.forEach((view,i)=>{
          if (!data.outlook?.activeCells) { info[i].textContent=roads[lang].waiting; return; }
          const local=nearCamera(view,data.features);
          const time=local.length?' · '+hhmm(Math.max(...local.map(f=>f.properties.at))):'';
          info[i].textContent=roads[lang].nearby+' · '+local.length+time;
        });
      } catch { for (const node of info) node.textContent=c.data; }
    }
    setTimeout(update,30000);
  }
  update();
  for (const item of views) sourceMarker(item,item.label === 'Piazzale Michelangelo' ? 'Michelangelo' : item.label,()=>choose(item));
  frameSources(views);
}
let cityData, cityFetched = 0, cityRequest;
async function cityInfo() {
  if (cityData && Date.now()-cityFetched<30000) return cityData;
  if (!cityRequest) cityRequest = json('/api/city').then(d=>{
    if (!Array.isArray(d.lots) || !d.checks) throw new Error('city data');
    cityFetched = Date.now(); cityData = d;
    return d;
  }).finally(()=>{cityRequest = null;});
  return cityRequest;
}
function availability(lot) {
  const c = cityText[lang];
  if (lot.issue) return c[lot.issue];
  if (!Number.isInteger(lot.free) || Date.now()/1000-lot.at>900) return c.stale;
  return lot.free+' '+c.spaces+' · '+hhmm(lot.at);
}
function parkingPanel() {
  const c = cityText[lang], list = el('div','',c.loading);
  open({type:'parking'},head(c.parking),external('Firenze Parcheggi · Comune di Firenze',parkingSource),el('p','soft',c.parkingNote),list);
  let framed = false;
  async function refresh() {
    if (!list.isConnected) return;
    if (document.hidden) { setTimeout(refresh,30000); return; }
    try {
      const {lots} = await cityInfo();
      if (!list.isConnected) return;
      clearSourceMarkers();
      const rows = lots.map(lot=>{
        const item = {key:'parking:'+lot.id,kind:'parking',label:lot.name,lon:lot.lon,lat:lot.lat};
        sourceMarker(item,'P',()=>choose(item));
        const b = resultRow(item);
        b.lastChild.textContent = availability(lot);
        b.lastChild.className = lot.issue || lot.free === 0 ? 'late' : 'ok';
        return b;
      });
      list.replaceChildren(...rows);
      if (!rows.length) list.textContent = c.empty;
      else if (!framed) { frameSources(lots); framed = true; }
    } catch { list.textContent = c.data; }
    setTimeout(refresh,30000);
  }
  refresh();
}
function addCityTools(tools) {
  const c = cityText[lang];
  const layer = btn(c.satellite,()=>{
    if (!ready) return toast(t.wait);
    satellite.set(!satellite.active());
    layer.setAttribute('aria-pressed',satellite.active());
    if (satellite.active()) {
      flat = true; $('view').textContent = t.view[1]; close(); toast(c.satelliteInfo);
    }
  });
  layer.id = 'satellite'; layer.setAttribute('aria-pressed',satellite.active());
  const bikeBtn = btn(campusText[lang].bikesBtn, () => toggleBikes(true));
  bikeBtn.id = 'bikes-toggle'; bikeBtn.setAttribute('aria-pressed', showBikes);
  tools.append(layer, btn(campusText[lang].menu, campusDirectory), bikeBtn, btn(t.nearMe, nearMePanel), btn(roads[lang].title, ()=>trafficPanel()), btn(c.cameras, cameraPanel), btn(c.parking, parkingPanel));
}
async function ensureBikes() {
  if (bikesData || DEMO) return bikesData;
  try {
    const d = await json('/api/bikes');
    if (Array.isArray(d?.features)) { bikesData = d; if (ready) map.getSource('bikes').setData(d); }
  } catch {}
  return bikesData;
}
async function toggleBikes(openPanel = false) {
  if (!ready) return toast(t.wait);
  showBikes = !showBikes;
  document.querySelector('#bikes-toggle')?.setAttribute('aria-pressed', showBikes);
  const vis = showBikes ? 'visible' : 'none';
  for (const id of ['bike-lanes', 'bike-hubs']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  if (!showBikes) {
    if (sheet?.type === 'bikes') close();
    return;
  }
  const ct = campusText[lang];
  const from = sheet, data = await ensureBikes();
  if (!openPanel || !showBikes || sheet !== from) return;
  const body = el('div', '');
  if (!data?.hubs) {
    body.append(el('p', 'soft', ct.bikesNone));
  } else {
    body.append(el('p', '', `${data.hubs} · ${ct.bikesTitle}`), el('p', 'soft', ct.bikesNote));
    const center = map.getCenter();
    const nearHubs = data.features
      .filter(f => f.properties?.kind === 'hub')
      .map(f => ({ id: f.properties.id, address: f.properties.address, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], d: Math.round(distanceTo({ lon: center.lng, lat: center.lat }, f.geometry.coordinates)) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 8);
    for (const h of nearHubs) body.append(btn(`${h.address} · ${h.d} m`, () => showBikeHub(h), 'road-item'));
    body.append(external(ct.bikesSource, 'https://dati.toscana.it/dataset/be9ee992-0126-4b8d-afd7-16da15bfda71'));
  }
  open({ type: 'bikes' }, head(ct.bikesTitle), body);
}
function showBikeHub(hub) {
  const ct = campusText[lang];
  focusZone = { lon: hub.lon, lat: hub.lat, radiusM: 2000, color: '#1d9b72' };
  updateSelection(performance.now());
  const targets = bikeReachTargets(hub, STATIONS);
  const kids = [head(hub.address, lang === 'it' ? 'Bici' : 'Bike', '#127a58'), el('p', 'soft', ct.bikesReach)];
  if (targets.length) {
    kids.push(el('h3', '', ct.bikesReachList));
    for (const p of targets) {
      const mins = Math.max(1, Math.round(p.d / 200));
      kids.push(btn(`${p.label} · ${p.d} m (~${mins} min)`, () => {
        if (p.kind === 'station') { showStation(p.id); fly(STATIONS.find(s => s[0] === p.id)); }
        else showCampus(p);
      }, 'road-item'));
    }
  }
  kids.push(external(ct.bikesSource, 'https://dati.toscana.it/dataset/be9ee992-0126-4b8d-afd7-16da15bfda71'));
  open({ type: 'bikes', id: hub.id }, ...kids);
  focusAt(hub.lon, hub.lat, 14.3);
  // Show clear pins on the map for the selected bike bay and top reachable destinations
  placeMarker(hub.lon, hub.lat, '🚲 ' + hub.address.slice(0, 26), 'bike-main-pin');
  for (const p of targets.slice(0, 5)) {
    const mins = Math.max(1, Math.round(p.d / 200));
    placeMarker(p.lon, p.lat, `${p.label.slice(0, 22)} · ${mins} min`, 'reach-pin', () => {
      if (p.kind === 'station') { showStation(p.id); fly(STATIONS.find(s => s[0] === p.id)); }
      else showCampus(p);
    });
  }
}
function campusDirectory() {
  const ct = campusText[lang];
  const unis = campusPlaces.filter(p => p.kind === 'university');
  const schools = campusPlaces.filter(p => p.kind === 'school');
  open({ type: 'campus-list' },
    head(ct.menu),
    el('h3', '', `${ct.universities} · ${unis.length}`),
    ...unis.map(resultRow),
    el('h3', '', `${ct.schools} · ${schools.length}`),
    ...schools.map(resultRow)
  );
}
async function showCampus(place) {
  const ct = campusText[lang];
  picked = null; following = null;
  focusZone = { lon: place.lon, lat: place.lat, radiusM: 400, color: place.kind === 'university' ? '#156348' : '#c86d1f' };
  updateSelection(performance.now());
  const tag = place.kind === 'university' ? ct.uniTag : ct.schoolTag;
  const tagCol = place.kind === 'university' ? '#156348' : '#c86d1f';
  const body = el('div', '');
  open({ type: 'campus', id: place.key }, head(place.label, tag, tagCol), saveButton(place), el('p', 'soft', ct.walkRadius), body);
  focusAt(place.lon, place.lat, 16.2);
  // Pin the university or school prominently above 3D buildings so it's immediately visible
  const icon = place.kind === 'university' ? '🎓 ' : '🏫 ';
  placeMarker(place.lon, place.lat, icon + place.label, place.kind === 'university' ? 'campus-pin' : 'school-pin');

  // Live verdict from traffic slowdowns, Tramvia 3.2.1 works and Florence weather
  const verdictLine = el('p', 'soft', t.loading);
  body.append(verdictLine);
  // The traffic layer is off by default, so fetch the readings: without them nothing can be called smooth.
  (trafficData ? Promise.resolve(trafficData) : json('/api/traffic')).catch(() => null).then(data => {
    const verdict = campusConditions(place, data, conditions.weather, lang);
    verdictLine.className = verdict.level === 'soft' ? 'soft' : 'big ' + verdict.level;
    verdictLine.textContent = verdict.text;
  });

  // Active live lines nearby & direct station links
  const allVehicles = [...fleet.values()].map(o => o.v);
  const { lines, stationLinks } = nearbyLiveLines(place, allVehicles, STATIONS);
  body.append(el('h3', '', ct.liveNearby));
  if (!lines.length) body.append(el('p', 'soft', ct.noLive));
  else {
    const row = el('div', 'meta');
    for (const l of lines) {
      const b = btn(`${l.line} · ${l.d} m`, () => showVehicle(l.id), 'badge');
      row.append(b);
    }
    body.append(row);
  }
  if (stationLinks.length) {
    body.append(el('h3', '', ct.stationLinks));
    for (const [sname, lns] of stationLinks) body.append(el('p', 'soft', `${sname}: ${lns.join(', ')}`));
  }

  // Nearest bus & tram stops (<= 400 m), also pinned clearly on the map
  const nearStops = stops
    .map(s => ({ s, d: Math.round(distanceTo(place, [s.lon, s.lat])) }))
    .filter(x => x.d <= 400)
    .sort((a, b) => a.d - b.d)
    .slice(0, 6);
  body.append(el('h3', '', ct.nearbyStops));
  if (!nearStops.length) body.append(el('p', 'soft', ct.noStops));
  else for (const { s, d } of nearStops) {
    const mins = Math.max(1, Math.round(d / 75));
    body.append(btn(`${s.label} · ${d} m (${t.walkMin(mins)})`, () => { focusAt(s.lon, s.lat); showStop(s.id, s.label); }, 'road-item'));
    const prefix = s.mode === 'tram' ? '🚊 ' : '🚌 ';
    placeMarker(s.lon, s.lat, `${prefix}${s.label.slice(0, 18)} · ${d}m`, s.mode === 'tram' ? 'tram-pin' : 'stop-pin', () => { focusAt(s.lon, s.lat); showStop(s.id, s.label); });
  }

  // Official bike-sharing bays nearby (<= 450 m), also pinned clearly on the map
  const bdata = await ensureBikes();
  if (!body.isConnected) return;
  body.append(el('h3', '', ct.bikeBays));
  const nearHubs = (bdata?.features || [])
    .filter(f => f.properties?.kind === 'hub')
    .map(f => ({ id: f.properties.id, address: f.properties.address, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], d: Math.round(distanceTo(place, f.geometry.coordinates)) }))
    .filter(x => x.d <= 450)
    .sort((a, b) => a.d - b.d)
    .slice(0, 4);
  if (!nearHubs.length) body.append(el('p', 'soft', ct.noBikeBays));
  else for (const h of nearHubs) {
    body.append(btn(`${h.address} · ${h.d} m`, () => { if (!showBikes) toggleBikes(false); showBikeHub(h); }, 'road-item'));
    placeMarker(h.lon, h.lat, `🚲 ${h.address.slice(0, 18)} · ${h.d}m`, 'bike-pin', () => { if (!showBikes) toggleBikes(false); showBikeHub(h); });
  }
}
function nearMePanel() {
  if (!ready) return toast(t.wait);
  const body = el('div','',t.loading);
  open({type:'near'}, head(t.nearMe), body);
  const showAt = (lon, lat, located = true) => {
    const nearby = stops
      .map(s => ({ s, d: Math.round(distanceTo({ lon, lat }, [s.lon, s.lat])) }))
      .filter(x => x.d <= 450)
      .sort((a, b) => a.d - b.d)
      .slice(0, 8);
    body.replaceChildren();
    if (!located) body.append(el('p','soft',t.nearView));
    if (!nearby.length) return body.append(el('p','soft',t.nearNone));
    for (const { s, d } of nearby) {
      const mins = Math.max(1, Math.round(d / 75));
      body.append(btn(`${s.label} · ${d} m (${t.walkMin(mins)})`, () => { focusAt(s.lon, s.lat); showStop(s.id, s.label); }, 'road-item'));
    }
  };
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      pos => showAt(pos.coords.longitude, pos.coords.latitude),
      () => { const c = map.getCenter(); showAt(c.lng, c.lat, false); },
      { timeout: 4000, maximumAge: 60000 }
    );
  } else {
    const c = map.getCenter(); showAt(c.lng, c.lat, false);
  }
}
function accuracyButton() {
  return btn(accuracyText[lang].title,()=>accuracyPanel({lang,el,open,head,json,error:cityText[lang].data}));
}
function predictionPanel(box) {
  const c = cityText[lang];
  async function refresh() {
    if (!box.isConnected) return;
    if (document.hidden) { setTimeout(refresh,30000); return; }
    try {
      const {checks,trend} = await cityInfo();
      box.replaceChildren(el('h3','',c.score),el('p','',c.collecting+' · '+checks.count));
      if (checks.median != null) {
        box.append(el('p','soft',c.detail),el('p','big',checks.median+' m / '+checks.baseline+' m'),el('p','soft',c.recent+' '+hhmm(checks.last)));
      }
      if (trend?.batches) {
        box.append(el('p','soft',t.batches+' · '+trend.batches));
        if (trend.p90!=null) box.append(el('p','',t.p90+' '+trend.p90+' m'));
        const chart=el('div','bars');
        const max=Math.max(1,...trend.recent.map(x=>x.median));
        for (const x of trend.recent) {
          const row=el('div','bar-row'), bar=el('i');
          bar.style.width=100*x.median/max+'%';
          row.append(el('time','',hhmm(x.at)),bar,el('b','',x.median+' m'));
          chart.append(row);
        }
        box.append(el('p','soft',t.chart),chart);
      }
      box.append(el('p','soft',c.sample),accuracyButton());
    } catch { box.textContent = c.data; }
    setTimeout(refresh,30000);
  }
  refresh();
}
function explore() {
  const tools = el('div','tabs city-tools');
  if (!DEMO) { addCityTools(tools); tools.append(accuracyButton()); }
  const eco=btn(t.economy,()=>{
    economy=!economy;
    eco.setAttribute('aria-pressed',economy);
    try { localStorage.setItem('eco',String(economy)); } catch {}
    map.triggerRepaint();
  });
  eco.setAttribute('aria-pressed',economy);
  tools.append(btn(t.cinema,()=>enterCinema()),btn(t.replay,replay),eco);
  const pulse = el('div','');
  const score = el('div','score');
  open({type:'explore'},head(t.explore),tools,el('h3','',t.pulse),pulse,score);
  if (!DEMO) predictionPanel(score);
  const refresh = () => {
    if (!pulse.isConnected) return;
    pulse.replaceChildren();
    const until=tramCalendar?.until;
    if (until) pulse.append(el('p','',t.until+' '+until.slice(6)+'/'+until.slice(4,6)+'/'+until.slice(0,4)));
    const nearby=[...fleet.values()].filter(o=>o.v.closePair);
    if (nearby.length) pulse.append(el('p','late',t.pairs+' · '+[...new Set(nearby.map(o=>o.v.line))].join(', ')));
    pulse.append(tramLink());
    if (conditions.weather) {
      const c = cityText[lang], w = conditions.weather;
      pulse.append(external(c.weather+' · '+(t.factors[w.label] || c.clear)+(w.temperature!=null?' · '+w.temperature+' °C':'')+' · Open-Meteo','https://open-meteo.com/'));
    }
    if (conditions.airport) {
      const a=conditions.airport;
      const parts=['Peretola · '+hhmm(a.at)];
      if (a.wind!=null) parts.push((lang==='it'?'vento ':'wind ')+a.wind+' km/h');
      if (a.visibility!=null) parts.push((lang==='it'?'visibilità ':'visibility ')+(a.lowerBound?'≥ ':'')+a.visibility+' km');
      pulse.append(external(parts.join(' · '),'https://aviationweather.gov/data/metar/?id=LIRQ'));
    }
    for (const [label,count] of [[t.slow,conditions.bottlenecks ?? '—'],[t.lateCount,[...fleet.values()].filter(o=>o.v.delay>=300).length],[t.warnings,reports.length]]) {
      pulse.append(el('p','',label+' · '+count));
    }
    setTimeout(refresh,5000);
  };
  refresh();
  pulse.after(el('p','soft',lang==='it'?'Cantieri · Tramvia 3.2.1':'Construction · Tram line 3.2.1'));
  json('/api/status').then(s => {
    for (const [key,label] of [['city roadworks',t.roadOff],['city signals',t.sigOff]])
      if (s[key]?.ok === false) pulse.after(el('p','soft',label));
  }).catch(()=>{});
}
$('explore').onclick = explore;
async function replay() {
  if (showTraffic) $('traffic').click();
  const state = {type:'history'}, body = el('div','',t.loading);
  open(state,head(t.replay),body);
  applyQuery('');
  try {
    const frames = await json('/api/history');
    const groups=new Map(), dateFmt=new Intl.DateTimeFormat(lang,{timeZone:'Europe/Rome',day:'numeric',month:'short',year:'numeric'});
    for (const minute of frames) {
      const day=dateFmt.format(minute*60000);
      if (!groups.has(day)) groups.set(day,[]);
      groups.get(day).push(minute);
    }
    let times=[...groups.values()].at(-1) || [];
    if (sheet !== state) return;
    if (!times.length) { body.textContent = t.later; return; }
    const slider = el('input'), time = el('p','big'), play = btn(t.play, toggle);
    slider.type = 'range'; slider.min = 0; slider.max = times.length-1; slider.value = 0;
    slider.setAttribute('aria-label', t.replay);
    let token = 0, playing = false, timer;
    function toggle() {
      playing = !playing; clearTimeout(timer); play.textContent = playing ? t.pause : t.play;
      if (playing) { if (+slider.value === times.length-1) slider.value = 0; draw(); }
    }
    async function draw() {
      clearTimeout(timer);
      if (sheet!==state) return;
      if (document.hidden) { if (playing) toggle(); return; }
      const index = +slider.value, seq = ++token;
      try {
        const rows = await json('/api/history/'+times[index]);
        if (sheet !== state || seq !== token) return;
        if (hadSel) { map.getSource('selection').setData(fc([])); hadSel=false; }
        historical = rows.map(([mode,line,operator,lon,lat,bearing,delay],i)=>({
          id:String(i),mode,lon,lat,bearing,v:{mode,line,operator,delay},color:colorOf({mode,operator}),prio:1
        }));
        chips(); places(); $('notice').hidden=true;
        time.textContent = new Date(times[index]*60000).toLocaleString(lang,{timeZone:'Europe/Rome',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
        map.triggerRepaint();
        if (playing && index === times.length-1) toggle();
        if (playing) timer = setTimeout(()=>{ if (sheet === state) { slider.value = index+1; draw(); } },550);
      } catch { if (seq === token) { time.textContent=t.historyError; if (playing) toggle(); } }
    }
    const days=el('select','replay-days');
    days.setAttribute('aria-label',t.replayDay);
    for (const day of [...groups.keys()].reverse()) days.append(new Option(day,day));
    days.onchange=()=>{
      if (playing) toggle();
      times=groups.get(days.value);
      slider.max=times.length-1; slider.value=0; draw();
    };
    slider.oninput = draw;
    const hint=el('p','soft',t.replayInfo);
    const heat=btn(t.heat,()=>{
      state.heat=!state.heat;
      heat.setAttribute('aria-pressed',state.heat);
      hint.textContent=state.heat?t.heatInfo:t.replayInfo;
      map.triggerRepaint();
    });
    heat.setAttribute('aria-pressed','false');
    const controls=el('div','tabs');
    controls.append(play,heat,btn(t.back,close));
    body.replaceChildren(days,time,slider,controls,hint);
    draw();
  } catch { body.textContent = t.historyError; }
}
$('traffic').onclick = () => {
  if (sheet?.type === 'history') close();
  showTraffic = !showTraffic;
  $('traffic').setAttribute('aria-pressed', showTraffic);
  const vis = showTraffic ? 'visible' : 'none';
  map.triggerRepaint();
  if (ready) {
    map.setLayoutProperty('traffic-ribbon','visibility',vis);
  }
  if (showTraffic) {
    loadTraffic();
    if (sheet?.type!=='traffic') {
      toast('');
      $('toast').append(trafficLegend(true));
    }
  } else {
    dismissLegend();
    ++trafficVersion; clearTimeout(trafficTimer); trafficData=null; trafficEmpty=false; works=[];
    if (ready) map.getSource('traffic').setData(fc([]));
    if (sheet?.type==='traffic') close();
  }
};
$('lang').onclick = () => { dismissLegend(); lang = lang === 'en' ? 'it' : 'en'; try { localStorage.setItem('lang', lang); } catch {} close(); words(); };
$('stations').onclick = () => { if (sheet?.type === 'station') return close(); showStation('smn'); fly(STATIONS[0]); };
$('report').onclick = showReport;
$('view').onclick = () => { if (satellite.active()) satellite.set(false); flat = !flat; map.easeTo({ pitch: flat ? 0 : 58, bearing: flat ? 0 : -18, duration: 800 }); words(); };
map.on('click', e => {
  if (!ready || cinema || sheet?.type === 'history' || sheet?.type === 'report') return;
  const { x, y } = e.point;
  // 1. Check crisp HUD pill hitboxes (top-most drawn pill wins)
  for (let i = hudHits.length - 1; i >= 0; i--) {
    const h = hudHits[i];
    if (x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) {
      if (h.work) { if (showTraffic) return trafficPanel(h.work); continue; }
      return showVehicle(h.id);
    }
  }
  if (showBikes) {
    const bh = map.queryRenderedFeatures([[x - 10, y - 10], [x + 10, y + 10]], { layers: ['bike-hubs'] })[0];
    if (bh) return showBikeHub({ id: bh.properties.id, address: bh.properties.address, lon: bh.geometry.coordinates[0], lat: bh.geometry.coordinates[1] });
  }
  if (showTraffic) {
    const hit=map.queryRenderedFeatures([[x-5,y-5],[x+5,y+5]],{layers:['traffic-ribbon']})[0];
    const item=hit && trafficData?.features.find(f=>f.properties.key===hit.properties.key);
    if (item) return trafficPanel(item);
  }
  // 2. Check station / report pins and tram stops
  const hit = map.queryRenderedFeatures([[x - 14, y - 14], [x + 14, y + 14]], { layers: ['places', 'tram-stops','bus-stops',...(DEMO?[]:['landmarks'])] })[0]?.properties;
  if (hit) {
    if (hit.station) return showStation(hit.station);
    if (hit.report) return showWarning(hit.report);
    if (hit.id && (hit.mode === 'tram-stop' || hit.mode === 'bus-stop')) return showStop(hit.id,hit.name);
    const landmark = placesIndex.find(x=>x.kind==='landmark' && x.label===hit.name);
    if (landmark) return choose(landmark);
  }
  if (map.getZoom() >= 13.2) {
    for (const item of placesIndex) {
      if (item.kind !== 'landmark') continue;
      const p = map.project([item.lon,item.lat]);
      if (Math.hypot(p.x-x,p.y-y) < 24) return choose(item);
    }
  }
  // 3. Fast screen-space hit-test against the 60 FPS WebGL 3D vehicles
  let best = null, bestD = 26;
  for (const v of visibleCache) {
    const pt = map.project([v.lon, v.lat]), d = Math.hypot(pt.x - x, pt.y - y);
    if (d < bestD) { bestD = d; best = v.id; }
  }
  if (best) return showVehicle(best);
  close();
});
const tick = () => { $('clock').textContent = hhmm(Date.now() / 1000); }; tick(); setInterval(tick, 5000);
words();
}

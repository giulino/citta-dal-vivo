import {duration,radius} from './report-rules.js';
import {addStopRoutes,timetable} from './stop-routes.js';
import {busTiming,nearestStop} from './stop-board.js';
import {punctuality,statusColor,deviation} from './delay-summary.js';
import {historyPanel} from './punctuality.js';
import {landscape,pedestrianAreas} from './landscape.js';
import {prepareBridge} from './bridge-footprints.js';
import {accuracyText,accuracyPanel} from './accuracy.js';
import {barrierIcon,workSites,roads,distanceTo,nearCamera,trafficStatus} from './traffic.js';
import {campusPlaces,campusText,campusConditions,nearbyLiveLines,bikeReachTargets} from './campus.js';
import {COMMUNITY_CATEGORIES,communityText,categoryMeta,compressImageFile} from './community.js';
import { atmosphere } from './weather.js';
import {cityText,cameraUrl,cameras,trafficCameras,parkingSource} from './city-layers.js';
import {checkFavoriteAlerts,smartText} from './smart-alerts.js';
import {routeSections,fold, matches, suggestions, reserve, movedDue} from './planner.js';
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
  it: { bus: 'Bus', tram: 'Tram', train: 'Treni', stations: 'Stazioni', traffic: 'Traffico', report: 'Segnala', view: ['Vista 2D', 'Vista 3D'], filterPh: 'Filtra linea (14, T2, C1, SMN…)', follow: 'Segui', following: 'Non seguire',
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
    explore:'Explore Florence', play:'Play', pause:'Pause', pulse:'City pulse',
    near:'Nearby stops', none:'No stops found nearby.', noSaved:'Save a stop or line with ☆ to find it here.', station:'Station', landmark:'Landmark',
    liveBus:'Operator predictions · next hour', noBus:'No predicted arrivals in the next hour.', unavailable:'Predictions unavailable.', boardError:'Unable to load arrivals. Retrying…',
    timeline:'Upcoming stops', remind:'Remind me', cancel:'Cancel', minutes:'5 min before', reminder:'Reminder. It follows the live prediction when there is one. Keep this tab open and active.', due:'Coming up', alerts:'Reminders',
    expiredAlert:'That time has passed.', unavailableStorage:'Saved for this session only.', later:'No recorded frames yet.', replayInfo:'Minute snapshots · up to 24 hours since restart · excludes rider sightings',
    slow:'Slow traffic areas', lateCount:'Vehicles ≥ 5 min late', warnings:'Rider warnings', roadOff:'Roadworks data unavailable', sigOff:'Signal data unavailable', live:'Live', arrival:'Expected', historyError:'Replay unavailable', back:'Live map', walkMin:m=>`${m} min walk`, remMoved:(l,h)=>`Reminder shifted · ${l} now ${h}`,
    expiring:(f,d)=>f+' timetable valid through '+d.slice(6)+'/'+d.slice(4,6)+'.'
  },
  it: {
    search:'Linea, fermata o luogo', clear:'Cancella', empty:'Nessun risultato. Prova un’altra linea o fermata.', saved:'Preferiti', save:'☆ Salva', remove:'★ Salvato', recent:'Ricerche recenti',
    explore:'Menu della mappa', play:'Riproduci', pause:'Pausa', pulse:'La città ora',
    near:'Fermate vicine', none:'Nessuna fermata vicina.', noSaved:'Salva una fermata o linea con ☆ per ritrovarla qui.', station:'Stazione', landmark:'Luogo',
    liveBus:'Previsioni del gestore · prossima ora', noBus:'Nessun arrivo previsto nella prossima ora.', unavailable:'Previsioni non disponibili.', boardError:'Arrivi non disponibili. Nuovo tentativo in corso…',
    timeline:'Prossime fermate', remind:'Avvisami', cancel:'Annulla', minutes:'5 min prima', reminder:'Promemoria. Segue la previsione in tempo reale, se disponibile. Tieni questa scheda aperta e attiva.', due:'In arrivo', alerts:'Promemoria',
    expiredAlert:'Orario già passato.', unavailableStorage:'Salvato solo per questa sessione.', later:'Nessuna registrazione disponibile.', replayInfo:'Un’immagine al minuto · fino a 24 ore dal riavvio · avvistamenti esclusi',
    slow:'Zone di traffico lento', lateCount:'Mezzi con almeno 5 min di ritardo', warnings:'Segnalazioni', roadOff:'Dati cantieri non disponibili', sigOff:'Dati semafori non disponibili', live:'In tempo reale', arrival:'Previsto', historyError:'Registrazione non disponibile', back:'Mappa in diretta', walkMin:m=>`${m} min a piedi`, remMoved:(l,h)=>`Promemoria aggiornato · ${l} ora ${h}`,
    expiring:(f,d)=>'Orario '+f+' valido fino al '+d.slice(6)+'/'+d.slice(4,6)+'.'
  }
};
for (const code of ['en','it']) Object.assign(T[code], copy[code]);
Object.assign(T.en,{
  heat:'Delay heatmap', heatInfo:'Concentration of vehicles ≥ 5 min late', noCalendar:()=> 'No published tram service for today.', until:'Tram timetable through', pairs:'Buses running close together',
  closePair:'Another bus on this route is expected within one minute at the next stop.',
  batches:'GPS updates', p90:'90% of errors within', replayDay:'Service date',
  chart:'Median error by GPS update', replayInfo:'One frame per minute · up to seven days · rider sightings excluded',
  fresh:'Recent GPS', older:'Older GPS', scheduled:'Schedule only', liveDelay:'Live delay', observed:'Rider sighting'
});
Object.assign(T.it,{
  heat:'Mappa ritardi', heatInfo:'Concentrazione di mezzi con almeno 5 min di ritardo', noCalendar:()=> 'Servizio tram di oggi assente dal calendario pubblicato.', until:'Orario tram valido fino al', pairs:'Bus ravvicinati',
  closePair:'Alla prossima fermata è previsto un altro bus della stessa linea entro un minuto.',
  batches:'Aggiornamenti GPS', p90:'90% degli errori entro', replayDay:'Data del servizio',
  chart:'Errore mediano per aggiornamento GPS', replayInfo:'Un fotogramma al minuto · fino a sette giorni · avvistamenti esclusi',
  fresh:'GPS recente', older:'GPS meno recente', scheduled:'Solo orario', liveDelay:'Ritardo in tempo reale', observed:'Avvistamento'
});
T.it.factors.snow='Neve'; T.en.factors.snow='Snow';
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let tramCalendar=null;
const lang = 'it';
let t = T[lang];
const COLOR = { bus: '#2563eb', tram: '#9333ea', Trenitalia: '#0d9488', Italo: '#dc2626', report: '#d5092c' };
const colorOf = v => v.mode === 'train' ? COLOR[v.operator] || COLOR.Trenitalia : COLOR[v.mode];
const displayLine = v => v.mode === 'tram' && v.line ? v.line.replace(/^(T\d+)\..*$/, '$1') : (v.line || '');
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
    omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap contributors · OpenFreeMap · Regione Toscana (CC BY) · <a href="https://dati.toscana.it/dataset/tramvia-cantieri-321-odierna" target="_blank" rel="noopener">Comune di Firenze (CC BY 4.0)</a> · <a href="https://opendata.comune.fi.it/page_dataset_show?id=42cd1073-521f-4040-9491-e993d03663a4" target="_blank" rel="noopener">Alberi © Comune di Firenze (CC BY 4.0)</a> · BusOne (busone.app), Trenitalia, Italo' },
    landmarks: { type: 'geojson', data: { type: 'FeatureCollection', features: LANDMARKS.map(([name, lon, lat]) => ({ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [lon, lat] } })) } }
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': P.ground } },
    { id: 'urban', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'retail', 'suburb']]], paint: { 'fill-color': P.urban, 'fill-opacity': .65 } },
    { id: 'civic', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['hospital', 'school', 'stadium', 'cemetery', 'railway']]], paint: { 'fill-color': P.civic, 'fill-opacity': .75 } },
    { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland']]], paint: { 'fill-color': P.park, 'fill-opacity': .7 } },
    { id: 'wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': P.wood, 'fill-opacity': .75 } },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': P.park, 'fill-opacity': .78 } },
    { id: 'piazza', type: 'fill', source: 'omt', 'source-layer': 'transportation', filter: pedestrianAreas, paint: { 'fill-color': P.piazza, 'fill-opacity': .9 } },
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
    ...['streets','ferries'].map(id => ({
      id, type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 15,
      filter: [id === 'streets' ? '!=' : '==', ['get','class'], 'ferry'],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': id === 'streets' ? 250 : 900,
        'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5 },
      paint: { 'text-color': P.name, 'text-halo-color': P.halo, 'text-halo-width': 1.6 }
    })),
    { id: 'landmarks', type: 'symbol', source: 'landmarks', minzoom: 13.2, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13.2, 11, 16, 13], 'text-optional': true, 'text-padding': 6 },
      paint: { 'text-color': dark ? '#ffe1ad' : P.name, 'text-halo-color': P.halo, 'text-halo-width': 2, 'text-opacity': 1 } }
  ] }); };
const map = new maplibregl.Map({ container: 'map', fadeDuration: 0, style: DEMO ? DEMO.style(P) : real(), center: [11.2545, 43.7738], zoom: innerWidth < 600 ? 14.2 : 14.6, pitch: 58, bearing: -18, minZoom: 10, maxZoom: 20, maxPitch: 72,
  maxBounds: [[10.9, 43.6], [11.65, 43.98]], attributionControl: false, canvasContextAttributes: { antialias: true } });
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
window.map = map; window.fleetNow = () => [...fleet].map(([id, o]) => ({ id, mode: o.v.mode, source: o.v.source, track: o.track, far: o.far, ...pos(o, performance.now()) })); // for tests

const fc = f => ({ type: 'FeatureCollection', features: f });
const pills = new Set(), pillSprites = new Map();
function makePillCanvas(text, bg, round) {
  const key = `${text}|${bg}|${round ? 1 : 0}`;
  let s = pillSprites.get(key);
  if (s) return s;
  const r = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas'), g = c.getContext('2d'), font = '800 13px Figtree,system-ui,sans-serif';
  g.font = font; const w = Math.max(28, Math.ceil(g.measureText(text).width) + 14), h = 24;
  c.width = w * r; c.height = h * r; g.scale(r, r); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = bg; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, round ? 12 : 8); g.fill(); g.stroke();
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

const fleet = new Map();
let solo = null;
const shows = mode => solo ? solo === mode : mode !== 'bike';
let reports = [], picked = null, following = null, filterQ = '', showTraffic = false, bikesData = null, focusZone = null, placeFocus = null, everySec = DEMO ? 1 : 5, lastOk = 0, sheet = null, ready = false;
const matchesPlaceFocus = v => !placeFocus || !placeFocus.lines.size || placeFocus.lines.has(displayLine(v)) || placeFocus.lines.has(v.line);
const matchesFilter = v => {
  if (!matchesPlaceFocus(v)) return false;
  return selectedLine ? v.mode === selectedLine.mode && name(v) === selectedLine.label && v.dest === selectedLine.alias : matches(v, filterQ);
};
map.on('load', async () => {
  try { await document.fonts.load('700 13px Figtree'); } catch {}
  const src = id => map.addSource(id, { type: 'geojson', data: fc([]) });
  ['lines', 'traffic', 'bikes', 'selection', 'places','bus-stops'].forEach(src);
  const under = map.getLayer('buildings') ? 'buildings' : undefined;
  map.addLayer({ id: 'bike-lanes', type: 'line', source: 'bikes', filter: ['==', ['get', 'kind'], 'lane'], layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1d9b72', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.8, 16, 4], 'line-opacity': .8 } }, under);
  map.addLayer({ id: 'traffic-ribbon', type: 'line', source: 'traffic', filter: ['==', ['geometry-type'], 'LineString'], layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'tier'], 'jam', '#cf3a28', 'slow', '#e8b322', '#209a61'], 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 6.5], 'line-offset': ['interpolate', ['linear'], ['zoom'], 12, 2, 16, 4.5], 'line-opacity': ['case',['==',['get','samples'],1],.6,.96] } }, under);
  map.addLayer({ id: 'lines', type: 'line', source: 'lines', filter: ['==', ['get', 'mode'], 'tram'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': COLOR.tram, 'line-width': 3.5, 'line-opacity': .78 } }, under);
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
      map.addLayer(Florence3D.createDistrictLayer(()=>false),'neighbourhoods');
      map.addLayer(Florence3D.createMonumentsLayer(dark,()=>!!sheet?.fiesole));
      prepareBridge(map,P.water);
      landscape(map,dark);
    }
    map.addLayer(Florence3D.createFleetLayer(dark, visibleVehicles));
  }
  map.addLayer({id:'bus-stops',type:'circle',source:'bus-stops',minzoom:13.8,
    paint:{'circle-color':'#2473ed','circle-pitch-scale':'viewport',
      'circle-radius':['interpolate',['linear'],['zoom'],13.8,2.5,15,3.8,17,6],
      'circle-stroke-color':'#fff','circle-stroke-width':['interpolate',['linear'],['zoom'],14,1,17,2]}});
  map.addLayer({id:'selected-bus-stop',type:'circle',source:'bus-stops',filter:['==',['get','id'],''],
    paint:{'circle-color':'#2473ed','circle-opacity':.2,'circle-radius':11,
      'circle-stroke-color':'#2473ed','circle-stroke-width':2,'circle-pitch-scale':'viewport'}});
  map.on('mouseenter','bus-stops',()=>{map.getCanvas().style.cursor='pointer';});
  map.on('mouseleave','bus-stops',()=>{map.getCanvas().style.cursor='';});
  map.addLayer({ id: 'bike-hubs', type: 'circle', source: 'bikes', filter: ['==', ['get', 'kind'], 'hub'], layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3.5, 16, 7], 'circle-color': '#117952', 'circle-pitch-scale':'viewport', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'tram-stops', type: 'circle', source: 'lines', minzoom: 13.8, filter: ['==', ['get', 'mode'], 'tram-stop'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13.8, 3, 17, 6], 'circle-color': '#ffffff', 'circle-stroke-color': COLOR.tram, 'circle-stroke-width': 2.2 } });
  map.addLayer({id:'tram-stop-labels',type:'symbol',source:'lines',minzoom:15,
    filter:['==',['get','mode'],'tram-stop'],
    layout:{'text-field':['concat',['get','label'],'  ',['get','name']],
      'text-font':['Noto Sans Regular'],'text-size':12,'text-anchor':'bottom','text-offset':[0,-.85]},
    paint:{'text-color':'white','text-halo-color':'#271b38','text-halo-width':2}});
  addStopRoutes(map);
  map.addLayer({ id: 'places', type: 'symbol', source: 'places', layout: { 'icon-image': ['get', 'i'], 'icon-allow-overlap': true, 'icon-anchor': 'bottom' } });
  ready = true;
  if (bikesData) map.getSource('bikes').setData(bikesData);
  syncLayers();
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
      lastOk = Date.now(); take(s); note('');
      fast = !DEMO && !s.vehicles.length;
    }
  } catch { note(t.fail); }
  pollTimer = setTimeout(poll, (fast ? 1.5 : everySec) * 1000);
}
function note(message) {
  const status = $('connection-status');
  status.hidden = !message || !!historical;
  status.textContent = message;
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
  if (placeFocus) setPlaceFocus(placeFocus.place, true);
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
  try {
    const r = await fetch('/api/path/' + encodeURIComponent(id));
    if (!r.ok) throw 0;
    paths.set(id, await r.json());
    if (placeFocus) setPlaceFocus(placeFocus.place, true);
  } catch { setTimeout(() => paths.delete(id), 30000); }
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
  if (sheet?.comparing) return visibleCache=[];
  if (historical) { const bounds=map.getBounds(); return visibleCache=historical.filter(x=>shows(x.mode) && (sheet.filter==='all' || punctuality(x.v.delay)===sheet.filter) && bounds.contains([x.lon,x.lat])); }
  const now = performance.now(), b = map.getBounds(), out = [];
  for (const [id, o] of fleet) {
    const v = o.v; if (!shows(v.mode) || (id !== picked && !matchesFilter(v))) continue;
    const p = pos(o, now);
    if (!b.contains([p.lon, p.lat])) continue;
    if (v.path && !paths.has(v.path) && !document.hidden) loadPath(v.path);
    const rail=v.mode!=='bus' && p.d!=null && map.getZoom()>=17 && paths.get(v.path);
    const anchor=rail ? (offset,length)=>carAnchor(rail,p.d,offset,length) : null;
    out.push({ id, v, anchor, mode: v.mode, lon: p.lon, lat: p.lat, bearing: p.bearing, color: picked && picked !== id ? '#78919b' : colorOf(v), picked: id === picked, prio: id === picked ? 9 : v.mode === 'train' ? 3 : v.mode === 'tram' ? 2 : 1 });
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
  if (!historical && performance.now()-lastOkFrame<30000)
    atmosphere(hctx,W,H,conditions.weather,map.getBearing(),performance.now(),reduced.matches);
  if (sheet?.comparing) return;
  const list = visibleCache;
  const zoom = map.getZoom(), gap = zoom < 13 ? 20 : zoom < 14.5 ? 7 : 3;
  const order = list.slice().sort((a,b) => Number(b.id===sheet?.focus)-Number(a.id===sheet?.focus) || b.prio - a.prio);
  const placed = [];
  if (sheet?.type==='parking' || sheet?.type==='cameras') return;
  if (!picked) {
    if (shows('train')) for (const [,label,lon,lat] of STATIONS) {
      const p = map.project([lon,lat]), icon = makePillCanvas(label,'#1e1d27');
      placed.push([p.x-icon.w/2-4,p.y-icon.h-4,p.x+icon.w/2+4,p.y+4]);
    }
    if (innerWidth<800) placed.push([0,0,W-60,106],[W-60,0,W,60]);
  }
  if (showTraffic && !historical && !picked) drawWorks(placed,W,H,zoom);
  const mapBear = map.getBearing();
  // First pass: always draw crisp street-level anchor dots + heading cones for every visible vehicle
  for (let i = 0; i < order.length; i++) {
    const item = order[i], pt = map.project([item.lon, item.lat]);
    if (pt.x < -30 || pt.x > W + 30 || pt.y < -30 || pt.y > H + 30) continue;
    if (picked && !item.picked) continue;
    const rad = ((item.bearing || 0) - mapBear) * Math.PI / 180;
    hctx.save();
    hctx.translate(pt.x, pt.y);
    // Heading cone pointing in direction of travel
    hctx.save();
    hctx.rotate(rad);
    hctx.beginPath();
    hctx.moveTo(0, -12);
    hctx.lineTo(5, -4);
    hctx.lineTo(-5, -4);
    hctx.closePath();
    hctx.fillStyle = item.color;
    hctx.fill();
    hctx.lineWidth = 1.5;
    hctx.strokeStyle = '#ffffff';
    hctx.stroke();
    hctx.restore();
    // Exact ground position dot
    hctx.beginPath();
    hctx.arc(0, 0, item.picked ? 7.5 : 5.5, 0, Math.PI * 2);
    hctx.fillStyle = item.color;
    hctx.fill();
    hctx.lineWidth = 2.2;
    hctx.strokeStyle = '#ffffff';
    hctx.stroke();
    hctx.restore();
    hudHits.push({ id: item.id, x0: pt.x - 10, y0: pt.y - 10, x1: pt.x + 10, y1: pt.y + 10 });
  }
  // Second pass: draw non-overlapping line pills anchored cleanly by a stem to the exact dot
  for (let i = 0; i < order.length; i++) {
    const item = order[i], pt = map.project([item.lon, item.lat]);
    if (pt.x < -40 || pt.x > W + 40 || pt.y < -30 || pt.y > H + 30) continue;
    if (picked && !item.picked) continue;
    const label=historical && ['late','early'].includes(punctuality(item.v.delay))
      ? name(item.v)+' '+deviation(item.v.delay) : name(item.v);
    const sp = makePillCanvas(label, item.color, false);
    const x = Math.round(pt.x - sp.w / 2), y = Math.round(pt.y - sp.h - 13);
    if (x < 0 || x+sp.w > W || y < 0 || y+sp.h > H) continue;
    if (!reserve(placed,x,y,sp.w,sp.h,gap)) continue;
    hctx.strokeStyle = 'rgba(255,255,255,0.9)';
    hctx.lineWidth = 2;
    hctx.beginPath();
    hctx.moveTo(pt.x, pt.y - 6);
    hctx.lineTo(pt.x, y + sp.h - 1);
    hctx.stroke();
    hctx.drawImage(sp.c, x, y, sp.w, sp.h);
    hudHits.push({ id: item.id, x0: x - 4, y0: y - 4, x1: x + sp.w + 4, y1: y + sp.h + 14 });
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
  const interval = following ? 32 : innerWidth<800 ? 66 : 40;
  if (now-lastPaint<interval && !following && !picked && !hadSel) return;
  const moving=visibleCache.some(x=>{
    const o=fleet.get(x.id);
    return o && (o.v.lon!==o.a.lon || o.v.lat!==o.a.lat);
  });
  const precipitation=['rain','heavy-rain','snow'].includes(conditions.weather?.label);
  if (!reduced.matches && (moving || precipitation) && now-lastPaint >= interval && now-lastOkFrame < everySec*1350) {
    lastPaint = now; map.triggerRepaint();
  }
  if (following && fleet.has(following) && now - lastFollow >= 1100) {
    lastFollow = now;
    const p = pos(fleet.get(following), now);
    map.easeTo({ center: [p.lon, p.lat], duration: 1000, easing: x => x });
  }
  if ((picked || hadSel) && now - lastLabel >= 450) { lastLabel = now; updateSelection(now); }
}
const name = v => [displayLine(v), v.mode === 'train' ? v.number : ''].filter(Boolean).join(' ').slice(0, 14) || { bus: 'Bus', tram: 'Tram', train: t.train }[v.mode];
let renderedPlaces='';
function places() {
  if (!ready) return;
  const key=lang+'|'+shows('train')+'|'+(historical?'replay':JSON.stringify(reports.map(x=>[x.id,x.lon,x.lat,x.type])));
  if (key===renderedPlaces) return;
  renderedPlaces=key;
  const f = (!historical && shows('train') ? STATIONS : []).map(([id, n, lon, lat]) => ({ type: 'Feature', properties: { station: id, i: pill(n, '#1e1d27') }, geometry: { type: 'Point', coordinates: [lon, lat] } }));
  for (const r of historical ? [] : reports) f.push({ type: 'Feature', properties: { report: r.id, i: pill(({unsafe:'⚠️',crowded:'👥',delay:'⏱️',broken:'🔧',strike:'⛔'})[r.type] || '!', '#202020', true) }, geometry: { type: 'Point', coordinates: [r.lon, r.lat] } });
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
function placeMarker(lon, lat, text, cls, action, label=text) {
  if (!ready) return;
  const node = btn(text, e => { e.stopPropagation(); if (action) action(); }, 'map-pin ' + cls);
  node.setAttribute('aria-label', label);
  const placement=cls==='comm-pin'||cls==='safety-pin'?{anchor:'center'}:{anchor:'bottom',offset:[0,-6]};
  sourceMarkers.push(new maplibregl.Marker({element:node,...placement}).setLngLat([lon, lat]).addTo(map));
}
function collapsePanels() {
  if (!$('search-panel').hidden && !selectedLine && filterQ) applyQuery('');
  $('menu').hidden = $('search-panel').hidden = results.hidden = true;
  for (const id of ['explore','search-toggle']) $(id).setAttribute('aria-expanded', 'false');
  syncTrafficUi();
}
let reportPin;
function removePin() {
  reportPin?.remove();
  reportPin = null;
}
function markBusStop(id='') {
  if (ready) map.setFilter('selected-bus-stop',['==',['get','id'],id]);
}
function open(state, ...kids) {
  if (sheet !== state) sheet?.dispose?.();
  if (sheet?.type==='stop' || state.type==='stop') markBusStop(state.type==='stop' ? state.id : '');
  collapsePanels();
  if (!state.reporting) removePin();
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
  document.body.classList.add('sheet-open');
  syncTrafficUi();
  if (state.reporting && reportPin && state.type !== 'report') {
    const mobile = innerWidth < 800;
    const offset = mobile ? [0, (68 - s.offsetHeight - 10) / 2] : [195,0];
    map.easeTo({center:reportPin.getLngLat(),offset,padding:{left:0,right:0,top:0,bottom:0},duration:280});
  }
}
function clearPlaceFocus(repaint = true) {
  placeFocus = null;
  document.body.classList.remove('has-focus');
  if ($('focus-bar')) $('focus-bar').hidden = true;
  document.querySelectorAll('.rail-item[aria-current=true]').forEach(b => b.removeAttribute('aria-current'));
  if (repaint) { chips(); lastLabel = 0; map.triggerRepaint(); }
}
let backStack = [], restoring = false;
function pushBack(label, restore) {
  if (restoring) return;
  const top = backStack[backStack.length - 1];
  if (top?.label === label) return;
  backStack.push({ label, restore });
  if (backStack.length > 10) backStack.shift();
}
function goBack() {
  const prev = backStack.pop();
  if (!prev) return close();
  restoring = true;
  try { prev.restore(); } finally { restoring = false; }
}
function resetView() { sheet?.dispose?.(); if (sheet?.type==='stop') markBusStop(); if (selectedLine) applyQuery(''); collapsePanels(); removePin(); clearSourceMarkers(); clearPlaceFocus(false); if (historical) { historical = null; chips(); places(); poll(); } if (following) map.stop(); $('sheet').hidden = true; document.body.classList.remove('sheet-open'); sheet = null; picked = null; following = null; focusZone = null; lastLabel = 0; chips(); updateSelection(performance.now()); syncTrafficUi(); map.triggerRepaint(); if (map.getPadding().bottom || map.getPadding().left) map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 300 }); }
function close() { backStack = []; resetView(); }
const head = (title, tag, col) => {
  const h = el('div', 'head');
  if (backStack.length) {
    const prev = backStack[backStack.length - 1];
    const back = btn('‹', goBack, 'back-btn');
    back.title = 'Torna a ' + prev.label;
    back.setAttribute('aria-label', 'Torna a ' + prev.label);
    h.append(back);
  }
  if (tag) { const x = el('span', 'tag', tag); x.style.background = col; h.append(x); }
  h.append(el('h2', '', title), btn(t.close, close));
  return h;
};

const notices = new Map(); let openNotice = null, spotStatus = null;
function showVehicle(id) {
  const o = fleet.get(id); if (!o) return;
  if (following && following !== id) { map.stop(); following = null; }
  const v = o.v; revealMode(v.mode); picked = id; lastLabel = 0; map.triggerRepaint();
  if (v.path) loadPath(v.path);
  const kids = [head(v.dest ? `${t.to} ${v.dest}` : v.operator, name(v), colorOf(v))];
  const hero = el('div', 'veh-hero');
  const delayEl = v.delay == null ? el('p', 'big', t.noDelay) : el('p', 'big ' + (v.delay >= 60 ? 'late' : 'ok'), delayText(v.delay));
  const isLive = v.source === 'gps' || v.source === 'crowd' || v.source === 'predicted' || v.source === 'kinematic' || v.source === 'corridor';
  const liveBadge = el('span', 'badge' + (isLive ? '' : ' est'));
  liveBadge.append(el('i'), document.createTextNode(isLive ? `Live · ${ago(o.age)}` : 'Da orario'));
  hero.append(delayEl, liveBadge);
  kids.push(hero);
  if (v.stationary || v.offRoute) kids.push(el('p', 'late', v.offRoute ? roads[lang].detour : roads[lang].stopped));
  if (v.next) kids.push(el('div', 'veh-next', `Prossima fermata: ${v.next}${v.nextAt ? ' · ' + hhmm(v.nextAt) : ''}`));
  const save = saveButton(lineItem(v));
  const actions = el('div', 'spot-actions');
  if (!DEMO && v.path) {
    const followBtn = btn(following === id ? t.following : t.follow, () => {
      following = following === id ? null : id;
      lastFollow = 0;
      if (following) { const p = pos(o, performance.now()); focusAt(p.lon, p.lat, Math.max(map.getZoom(), 15.8)); lastFollow = performance.now(); }
      showVehicle(id);
    });
    followBtn.setAttribute('aria-pressed', following === id);
    actions.append(followBtn);
  }
  actions.append(save);
  if (!DEMO) actions.append(btn('Segnala', () => {
    const p = pos(o, performance.now());
    pushBack(name(v), () => showVehicle(id));
    openComposer({ key: `line:${v.mode}:${name(v)}`, label: `Linea ${name(v)}`, lat: p.lat, lon: p.lon }, 'pulse');
  }));
  kids.push(actions);
  if (v.upcoming?.length) {
    const timeline = el('ul', 'timeline');
    for (const x of v.upcoming) {
      const li = el('li'), when = el('span');
      when.append(el('time', '', hhmm(x.expected)), alarmButton(name(v) + ' · ' + x.name, x.expected, { vehicleId: id, stopName: x.name }));
      li.append(el('strong', '', x.name), when); timeline.append(li);
    }
    kids.push(el('h3', '', t.timeline), timeline);
  }
  if (v.notices) {
    const box = el('div', 'notices'), got = notices.get(v.notices);
    if (got) for (const n of got) { const d = el('details'); d.open = openNotice === n.id; d.append(el('summary', '', n.title.it || Object.values(n.title)[0]), el('p', 'soft', n.text.it || Object.values(n.text)[0] || '')); d.firstChild.onclick = () => { openNotice = d.open ? null : n.id; }; box.append(d); }
    else json('/api/notices/' + v.notices).then(l => { if (!Array.isArray(l)) return; notices.set(v.notices, l); setTimeout(() => notices.delete(v.notices), 300000); if (picked === id) showVehicle(id); }).catch(() => {});
    if (got?.length) kids.push(el('h3', '', t.official), box);
  }
  open({ type: 'vehicle', id }, ...kids);
}
function busArrival(x,now,stopName,stopId) {
  const li=el('li','bus-arrival');
  const {wait,status}=busTiming(x,now);
  const label=x.source==='timetable'?'Da orario':x.source==='crowd'?'Avvistamento · '+status:status;
  const linked=fleet.has(x.vehicleId);
  const route=linked ? btn('',()=>{
    const v=fleet.get(x.vehicleId)?.v;
    if (v) { pushBack(stopName,()=>showStop(stopId,stopName)); applyQuery(''); showVehicle(v.id); focusAt(v.lon,v.lat); }
    else toast('Posizione non più disponibile');
  },'bus-route') : el('div','bus-route');
  const detail=el('span','bus-direction');
  detail.append(el('strong','',x.dest || 'Direzione non disponibile'),el('small','',label));
  route.append(el('b','bus-line',x.line?.replace(/^(T\d+)\..*$/,'$1') || 'Bus'),detail);
  const when=el('span','bus-when');
  when.append(el('time','',hhmm(x.expected)),el('small','',wait));
  li.append(route,when,alarmButton(x.line+' · '+stopName,x.expected,{vehicleId:x.vehicleId,stopName},true));
  return li;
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
  revealMode(mode);
  const item = stops.find(x=>x.id===stopId) || stopItem(stopId,stopName,mode,...map.getCenter().toArray());
  const heading=head(stopName);
  heading.lastChild.before(saveButton(item,true));
  const live=el('details','imminent');
  const arrivalsInfo=el('summary','',t.loading);
  live.append(arrivalsInfo,body);
  if (!bus) live.append(row);
  body.className='bus-board';
  const panel=timetable({map,item,el,btn,json,hhmm,live,state});
  open(state,heading,panel);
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
      row.hidden=d.active===false && !d.arrivals.length;
      const next=d.arrivals[0];
      const empty=bus ? d.live ? 'Nessuna previsione nei prossimi 60 min' : 'Previsioni non disponibili'
        : d.active===false ? 'Orario tram non disponibile' : 'Nessun passaggio nei prossimi 60 min';
      arrivalsInfo.textContent=next ? 'Prossimi 60 min · '+hhmm(next.expected)+' '+(next.line||'').replace(/^(T\d+)\..*$/,'$1')+' → '+next.dest : empty;
      if (!state.loaded) live.open=!!next && d.arrivals.length<=2;
      state.loaded=true;
      const arrivals=d.arrivals.map(x=>busArrival(x,d.now,stopName,stopId));
      if (bus && d.updatedAt && next) arrivals.push(el('p','soft','Previsioni del gestore · '+hhmm(d.updatedAt)));
      body.replaceChildren(...arrivals);
    } catch {
      arrivalsInfo.textContent=t.boardError;
      body.replaceChildren();
    }
    if (sheet !== state) return;
    state.busy = false; state.timer = setTimeout(fill, 20000);
  };
  fill();
}
async function showStation(id = 'smn') {
  revealMode('train');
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
function pointLabel(point) {
  return point.label || point.lat.toFixed(5) + ', ' + point.lon.toFixed(5);
}
function showReport(previous = null, onConfirm = chooseReportType) {
  map.stop();
  if (selectedLine) applyQuery('');
  removePin();
  const hint = el('p','soft','Tocca la mappa per mettere il segnaposto. Puoi poi trascinarlo.');
  const state = {type:'report', reporting:true};
  const confirm = btn('Conferma punto', () => {
    const {lng:lon,lat} = reportPin.getLngLat();
    reportPin.setDraggable(false);
    pushBack('Punto segnalazione', () => showReport({lon,lat}, onConfirm));
    onConfirm({lon,lat});
  },'main action');
  confirm.disabled = true;
  function update() {
    const {lng:lon,lat} = reportPin.getLngLat();
    hint.textContent = pointLabel({lat,lon}) + ' · Trascina per correggere';
    confirm.disabled = false;
  }
  state.select = lngLat => {
    if (!reportPin) {
      const pin = el('div','report-pin');
      pin.setAttribute('aria-label','Punto della segnalazione');
      reportPin = new maplibregl.Marker({element:pin,anchor:'bottom',draggable:true})
        .setLngLat(lngLat).addTo(map);
      reportPin.on('dragend',update);
    } else reportPin.setLngLat(lngLat);
    update();
  };
  open(state,head('Dove vuoi segnalare?'),hint,confirm);
  if (previous) {
    state.select([previous.lon,previous.lat]);
    map.easeTo({center:[previous.lon,previous.lat],duration:250});
  }
}
function chooseReportType(point) {
  const list = el('div','report-list');
  for (const c of COMMUNITY_CATEGORIES) {
    const b=btn('',()=>{
      pushBack('Categoria', () => chooseReportType(point));
      openComposer(point,c.id);
    });
    b.append(el('span','report-icon',c.icon),el('span','',communityText[lang].categories[c.id]));
    list.append(b);
  }
  const emergency = el('a','external','Pericolo immediato? Chiama il 112');
  emergency.href = 'tel:112';
  open({type:'category',reporting:true},head('Cosa vuoi segnalare?'),
    btn('Modifica punto · '+pointLabel(point),()=>goBack(),'edit-point'),list,emergency);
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

// A single filter drives the 3D fleet, HUD, stops, route lines and station labels.
function syncLayers(history=sheet?.type==='history') {
  if (!ready) return;
  for (const [mode, ids] of Object.entries({
    bus:['bus-stops','selected-bus-stop'], tram:['lines','tram-stops','tram-stop-labels'], train:['rail','rail-bed'], bike:['bike-hubs','bike-lanes']
  })) {
    const visible = shows(mode);
    for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id,'visibility',visible && !(history && id.includes('stop'))?'visible':'none');
  }
  places();
}
function setMode(mode) {
  solo = mode;
  visibleCache = []; hudHits = []; lastLabel = 0;
  syncLayers(); chips(); sheet?.refresh?.(); map.triggerRepaint();
  if (mode === 'bike') ensureBikes().then(data => {
    if (solo === 'bike' && !data?.features?.length) toast(campusText[lang].bikesNone);
  });
}
function revealMode(mode) {
  if (solo && ['bus','tram','train'].includes(mode) && !shows(mode)) setMode(mode);
}
function chips() {
  const n = { bus: 0, tram: 0, train: 0 };
  for (const o of historical || fleet.values()) if (matchesFilter(o.v)) n[o.v.mode]++;
  const box = $('chips');
  if (!box.children.length) for (const mode of [...Object.keys(n), ...(!DEMO ? ['bike'] : [])]) {
    const b = btn('', () => {
      if (sheet?.type !== 'history' || mode === 'bike') close();
      setMode(solo === mode ? null : mode);
    });
    b.dataset.m = mode;
    b.append(el('span'),el('b'));
    box.append(b);
  }
  for (const b of box.children) {
    const mode = b.dataset.m, bike = mode === 'bike';
    const count = bike ? '' : lastOk || historical ? n[mode] : '–';
    const label = bike ? 'Bici' : t[mode];
    b.setAttribute('aria-pressed', solo === mode);
    b.children[0].textContent = label;
    b.children[1].textContent = count;
    const title = bike ? campusText[lang].bikesBtn : mode === 'tram' ? 'Tram stimati da orario' : label;
    b.title = solo === mode ? 'Torna alla vista iniziale' : 'Solo ' + title;
    b.setAttribute('aria-label', title + ' ' + count + ' · ' + b.title);
  }
}
const planView = $('plan-view'), tiltedView = $('tilted-view');
function syncView() {
  const flat = map.getPitch() < 0.1;
  planView.setAttribute('aria-pressed', flat);
  tiltedView.setAttribute('aria-pressed', !flat);
}
map.on('pitchend', syncView);
syncView();
function changeView(pitch, bearing) {
  collapsePanels();
  map.easeTo({pitch, bearing, duration: reduced.matches ? 0 : 550});
}
planView.onclick = () => changeView(0, 0);
tiltedView.onclick = () => changeView(58, -18);
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--sheet-height', $('sheet').offsetHeight + 'px');
}).observe($('sheet'));
function words() {
  t = T[lang]; document.documentElement.lang = 'it';

  query.placeholder = 'Cerca una linea o un luogo';
  for (const [id,key] of [['q','search'],['qclear','clear'],['explore','explore']]) {
    if ($(id)) { $(id).title = t[key]; $(id).setAttribute('aria-label',t[key]); }
  }
  results.hidden = true;
  syncTrafficUi();
  chips(); places();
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
function setTrafficVisible(on, showToast=false) {
  if (showTraffic === on) { syncTrafficUi(); return; }
  showTraffic = on;
  syncTrafficUi();
  const vis = showTraffic ? 'visible' : 'none';
  map.triggerRepaint();
  if (ready) map.setLayoutProperty('traffic-ribbon','visibility',vis);
  if (showTraffic) {
    loadTraffic();
    if (showToast && sheet?.type!=='traffic') {
      toast('');
      $('toast').append(trafficLegend(true));
    }
  } else {
    dismissLegend();
    ++trafficVersion; clearTimeout(trafficTimer); trafficData=null; trafficEmpty=false; works=[];
    if (ready) map.getSource('traffic').setData(fc([]));
    if (sheet?.type==='traffic') close();
  }
}
function trafficPanel(feature) {
  dismissLegend();
  if (!ready) return toast(t.wait);
  const body=el('div','',t.loading);
  const state={type:'traffic',body,feature};
  open(state,head(roads[lang].title),body);
  if (!showTraffic) setTrafficVisible(true, false);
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
    if (!current) return body.append(el('p','soft',r.gone));
    const x=current.properties;
    if (x.roadwork) {
      const heading=el('h3','work-heading',r.works);
      heading.prepend(workIcon());
      body.append(heading,el('p','big',x.title),el('p','soft',r.siteNote));
    } else {
      body.append(el('h3','',x.tier==='smooth'?r.smooth:x.jam?r.heavy:r.light),
        el('p','',Math.round(x.speed*3.6)+' km/h · '+x.samples+' '+(x.samples===1?r.sample:r.samples)+' · '+hhmm(x.at)),
        el('h3','',r.forecast));
      const grid=el('div','speed-grid');
      for (const m of [15,30,60]) {
        const cell=el('div','', '+'+m+' min');
        cell.append(el('strong','',x['kmh'+m]!=null?x['kmh'+m]+' km/h':'—'));
        grid.append(cell);
      }
      body.append(grid,el('p','soft',r.detail));
    }
    for (const view of placesIndex.filter(i=>cameras.has(i.label) && distanceTo(i,trafficCenter(current))<=800))
      body.append(external(c.camera+' · '+view.label,cameraUrl(view.label,lang)));
  } else {
    const slow=list.filter(f=>f.geometry.type==='LineString' && f.properties.tier!=='smooth').sort((a,b)=>b.properties.jam-a.properties.jam || a.properties.speed-b.properties.speed);
    const works=workSites(list);
    const out=data.outlook;
    const activeCount=list.filter(f=>f.geometry.type==='LineString').length;
    const statusText=out?.level ? (out.level==='heavy' ? r.congested : out.level==='moderate' ? r.moderate : r.smooth)
      : (activeCount ? r.smooth : r.waiting);
    const topBar=el('div','traffic-top-bar'), topCopy=el('div','traffic-top-copy');
    const subParts=[];
    if (out?.medianKmh!=null) subParts.push(out.medianKmh+' km/h medi');
    if (out?.activeCells) subParts.push(out.slowCells+'/'+out.activeCells+' zone lente');
    topCopy.append(el('strong','',statusText), ...(subParts.length ? [el('small','',subParts.join(' · '))] : []));
    const offBtn=btn('Spegni',()=>setTrafficVisible(false),'traffic-off-btn');
    offBtn.setAttribute('aria-label','Spegni traffico sulla mappa');
    topBar.append(topCopy,offBtn);
    body.append(topBar,trafficLegend());

    body.append(el('h3','',r.slow+' ('+slow.length+')'));
    const status=trafficStatus({activeCells:activeCount,slowCells:slow.length},lang);
    if (status) body.append(el('p','soft',status));
    for (const f of slow.slice(0,6)) {
      const coords=trafficCenter(f), x=f.properties;
      let label=coords.slice().reverse().map(n=>n.toFixed(3)).join(', '), min=500;
      for (const s of stops) {
        const d=distanceTo(s,coords);
        if (d<min) { label=r.near+' '+s.label; min=d; }
      }
      body.append(btn(label+' · '+Math.round(x.speed*3.6)+' km/h',()=>{
        pushBack(r.title,()=>trafficPanel());
        trafficPanel(f);
      },'road-item '+(x.jam?'heavy':'')));
    }

    if (works.length) {
      const workHeading=el('h3','work-heading',r.works+' ('+works.length+')');
      workHeading.prepend(workIcon());
      body.append(workHeading);
      for (const f of works) body.append(btn(f.properties.title || r.works,()=>{
        pushBack(r.title,()=>trafficPanel());
        trafficPanel(f);
      },'road-item work'));
    }

    const incs = Array.isArray(data.incidents) ? data.incidents : [];
    if (incs.length) {
      body.append(el('h3','',r.incidents+' ('+incs.length+')'));
      for (const inc of incs) {
        if (inc.source==='operator') {
          const title = inc.title?.[lang] || inc.title?.it || Object.values(inc.title || {})[0] || inc.kind;
          body.append(el('p','soft',`${inc.line} · ${title}`));
        } else {
          const label = t.types[inc.kind] || inc.kind;
          body.append(btn(`${label} (${inc.confirms})`,()=>focusAt(inc.lon,inc.lat),'road-item heavy'));
        }
      }
    }

    const more=el('details','traffic-more');
    more.append(el('summary','','Stime, fonti e come funziona'));
    if (out?.forecast && (out.forecast.kmh15!=null || out.forecast.kmh30!=null || out.forecast.kmh60!=null)) {
      const grid=el('div','speed-grid');
      for (const m of [15,30,60]) {
        const cell=el('div','','+'+m+' min');
        cell.append(el('strong','',out.forecast['kmh'+m]!=null ? out.forecast['kmh'+m]+' km/h' : '—'));
        grid.append(cell);
      }
      more.append(el('p','soft',r.forecast),grid,el('p','soft',r.detail));
    }
    more.append(el('p','soft',r.note),
      external(r.official,'https://mobilita.comune.firenze.it/muoversi/muoversi/viabilita.html'),
      external(c.roads,trafficCameras));
    body.append(more);
  }
}
let stops = [], conditions = {}, historical = null, toastTimer;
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
function saveButton(item,compact=false) {
  const saved = () => favorites.some(x => x.key === item.key);
  const b = btn('', () => {
    favorites = saved() ? favorites.filter(x => x.key !== item.key) : [item, ...favorites];
    persist('favorites', favorites);
    if (sheet?.type === 'saved') showSaved();
    refresh();
  }, 'action');
  function refresh() {
    const label = saved() ? t.remove : t.save;
    if (compact) {
      b.className='save-stop';
      b.title=label; b.setAttribute('aria-label',label);
      b.textContent=saved()?'★':'☆';
    } else b.textContent=label;
    b.setAttribute('aria-pressed', saved());
  }
  refresh(); return b;
}
function alarmButton(label, expected, meta = {}, compact=false) {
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
    if (compact) {
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 10a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7ZM10 20a2.4 2.4 0 0 0 4 0"/></svg>';
    }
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
  const kids = [head(t.saved), ...favorites.map(item => resultRow(item, () => pushBack(t.saved, showSaved)))];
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
function resultRow(item, onBeforeChoose) {
  const row = btn('', () => { onBeforeChoose?.(); choose(item); }, 'result');
  const dot = el('i');
  dot.style.background = COLOR[item.mode] || (item.mode === 'train' ? COLOR.Trenitalia : '#aaa');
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
  const backToSearch = () => pushBack('Cerca', openSearch);
  if (!filterQ) {
    if (recent.length) results.append(el('p','soft',t.recent), ...recent.map(item => resultRow(item, backToSearch)));
  } else {
    const lines = new Map();
    for (const {v} of fleet.values()) {
      const item = lineItem(v);
      if (v.line || v.number) lines.set(item.key,item);
    }
    const items = suggestions([...lines.values(), ...placesIndex, ...stops], filterQ);
    results.append(...items.map(item => resultRow(item, backToSearch)));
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
const LANDMARK_INFO = {
  'Duomo': { arch: 'Cattedrale di Santa Maria del Fiore · Cupola di Filippo Brunelleschi (1420–1436).', tip: 'Area pedonale: bus e tram arrivano su Via Cerretani, Piazza San Marco e Via del Proconsolo.' },
  'Ponte Vecchio': { arch: 'Ponte trecentesco (1345) con le storiche botteghe orafe e il Corridoio Vasariano.', tip: 'Collegamento pedonale tra centro e Oltrarno; linee C3, C4 e D fermano sui lungarni.' },
  'Palazzo Vecchio': { arch: 'Sede del Comune dal 1299, progettato da Arnolfo di Cambio con la Torre di Arnolfo (94 m).', tip: 'Fermate bus elettrici C1, C2 e C3 a 2–4 minuti a piedi su Via Vacchereccia e Lungarno.' },
  'Santa Croce': { arch: 'Basilica francescana (1294) di Arnolfo di Cambio, Pantheon delle glorie italiane.', tip: 'Servita dai bus C1, C2, C3 e dalle linee su Corso Tintori e Viale Giovine Italia.' },
  'Palazzo Pitti': { arch: 'Palazzo rinascimentale (1458) ampliato dai Medici con il Giardino di Boboli.', tip: 'Comodo con le linee 11, 36, 37, C3, C4 e D lungo Via Romana e Via Maggio.' },
  'Piazzale Michelangelo': { arch: 'Terrazza panoramica progettata da Giuseppe Poggi (1869) con vista completa sulla città.', tip: 'Raggiungibile direttamente con i bus 12 e 13 da SMN e dai viali.' },
  'Basilica di Santa Maria Novella': { arch: 'Facciata rinascimentale in marmo di Leon Battista Alberti (1470).', tip: 'A 2 minuti dalla stazione SMN e dal nodo centrale di Tramvia T1/T2 e bus.' },
  'Stadio Artemio Franchi': { arch: 'Capolavoro razionalista di Pier Luigi Nervi (1931), in riqualificazione nel 2026.', tip: 'Servito dalla stazione Campo di Marte e dai bus 10, 17, 20 e 3.' },
  'Fortezza da Basso': { arch: 'Fortezza cinquecentesca di Antonio da Sangallo il Giovane, polo fieristico.', tip: 'Fermata diretta Tramvia T1 (Fortezza) e numerose linee sui viali di circonvallazione.' }
};
async function appendPlaceCommunity(body, place) {
  if (DEMO) return;
  try {
    const { posts } = await json('/api/community/posts?limit=50');
    if (!body.isConnected) return;
    const local = (posts || []).filter(p => p.anchorKey === place.key || distanceTo(place, [p.lon, p.lat]) <= 450).slice(0, 4);
    if (!local.length) return;
    body.append(el('h3', '', `Segnalazioni in zona (${local.length})`));
    for (const p of local) {
      const meta = categoryMeta(p.category);
      const card = el('div', 'comm-card');
      card.append(btn(`${meta.icon} ${communityText[lang].categories[p.category]}${p.text?' · '+p.text.slice(0,56):''}`, () => {
        pushBack(place.label, () => choose(place));
        openPostDetail(p);
      }, 'road-item'));
      body.append(card);
    }
  } catch {}
}
function linesForPlace(place, prefetch = false) {
  const nearStopNames = new Set(stops.filter(s => distanceTo(place, [s.lon, s.lat]) <= 450).map(s => fold(s.label)));
  const matched = new Map();
  let fetched = 0;
  for (const [id, o] of fleet) {
    const v = o.v;
    if (v.mode !== 'bus' && v.mode !== 'tram') continue;
    const ln = displayLine(v);
    if (!ln) continue;
    let d = Math.round(distanceTo(place, [v.lon, v.lat]));
    let passes = d <= 750;
    if (!passes && v.upcoming?.length && nearStopNames.size) {
      passes = v.upcoming.some(u => nearStopNames.has(fold(u.name)));
    }
    if (!passes && v.path) {
      const pathObj = paths.get(v.path);
      if (pathObj?.points) {
        const pts = pathObj.points;
        for (let i = 0; i < pts.length; i += 3) {
          if (distanceTo(place, pts[i]) <= 380) { passes = true; break; }
        }
      } else if (prefetch && !paths.has(v.path) && fetched < 25) {
        fetched++;
        loadPath(v.path);
      }
    }
    if (passes) {
      const prev = matched.get(ln);
      if (!prev || d < prev.d) matched.set(ln, { line: ln, mode: v.mode, d, id, color: colorOf(v) });
    }
  }
  return [...matched.values()].sort((a, b) => a.d - b.d);
}
function setPlaceFocus(place, silent = false) {
  const lines = linesForPlace(place, !silent);
  placeFocus = { place, lines: new Set(lines.map(x => x.line)) };
  document.body.classList.add('has-focus');
  const bar = $('focus-bar');
  if (bar) {
    $('focus-text').textContent = lines.length
      ? `${place.label} · ${lines.map(x => x.line).slice(0, 6).join(', ')}`
      : `${place.label} · nessun bus/tram attivo ora`;
    bar.hidden = false;
  }
  document.querySelectorAll('.rail-item').forEach(b => {
    if (b.dataset.key === place.key) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
  if (!silent) { chips(); lastLabel = 0; map.triggerRepaint(); }
  return lines;
}
function choose(item) {
  recent = [item,...recent.filter(x => x.key !== item.key)].slice(0,5); persist('recent',recent);
  results.hidden = true; query.blur(); resetView();
  item = stops.find(x=>x.key===item.key) || item;
  revealMode(item.kind === 'station' ? 'train' : item.mode);
  if (item.kind === 'line') {
    applyQuery(item.label,item);
    const vehicles = [...fleet.values()].filter(o=>matchesFilter(o.v));
    const rows = vehicles.map(({v})=>btn(t.to+' '+v.dest+' · '+(v.next || v.operator),()=>{
      pushBack(item.label, () => choose(item));
      showVehicle(v.id); focusAt(v.lon,v.lat);
    },'result'));
    open({type:'line'},head(item.label+' · '+(item.alias || t[item.mode])),saveButton(item),...(rows.length ? rows : [el('p','soft',t.empty)]));
    if (vehicles.length) {
      const bounds = new maplibregl.LngLatBounds();
      for (const {v} of vehicles) bounds.extend([v.lon,v.lat]);
      map.fitBounds(bounds,{maxZoom:16,padding:{top:50,right:45,bottom:innerWidth<800?Math.min(260,innerHeight*.3):50,left:innerWidth>=800?410:45},duration:900});
    }
    return;
  }
  applyQuery('');
  if (item.kind === 'station') showStation(item.id);
  else if (item.kind === 'stop') showStop(item.id,item.label);
  else if (item.kind === 'university' || item.kind === 'school') return showCampus(item);
  else {
    const activeLines = setPlaceFocus(item);
    focusZone = { lon: item.lon, lat: item.lat, radiusM: 400, color: '#f0b429' };
    updateSelection(performance.now());
    const near = stops.map(x=>({x,d:Math.hypot((x.lon-item.lon)*80400,(x.lat-item.lat)*111320)}))
      .filter(a=>a.d<=500).sort((a,b)=>a.d-b.d).slice(0,6);
    const extra = [];
    const info = LANDMARK_INFO[item.label];
    if (info) {
      const ac = el('div', 'arch-card', info.arch);
      ac.append(el('small', '', info.tip));
      extra.push(ac);
    }
    if (activeLines.length) {
      extra.push(el('h3', '', `Mezzi illuminati sulla mappa (${activeLines.length})`));
      const row = el('div', 'meta');
      for (const l of activeLines.slice(0, 10)) {
        const b = btn(`${l.line} · ${l.d} m`, () => { pushBack(item.label, () => choose(item)); showVehicle(l.id); }, 'badge');
        b.style.borderColor = l.color;
        row.append(b);
      }
      extra.push(row);
    } else {
      extra.push(el('p', 'soft', 'Nessun bus o tram attivo vicino a questo punto in questo momento.'));
    }
    if (!DEMO) extra.push(btn(communityText[lang].postHere, () => {
      pushBack(item.label, () => choose(item));
      openComposer({ key: item.key, label: item.label, lat: item.lat, lon: item.lon }, 'tip');
    }, 'action'));
    if(item.key==='landmark:Stadio Artemio Franchi') {
      const reveal='Vedi la nuova Fiesole senza tetto';
      const restore='Torna allo stadio coperto';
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
    const asyncBox = el('div', '');
    const backToPlace = () => pushBack(item.label, () => choose(item));
    open({type:'landmark',id:item.key,monument:item.kind==='landmark' && monumentViews.has(item.label)},head(item.label, 'Luogo', '#d48806'),saveButton(item),...extra,el('h3','',t.near),
      ...(near.length?near.map(({x,d})=>{const row=resultRow(x, backToPlace); row.lastChild.append(' · '+Math.round(d)+' m'); return row;}):[el('p','soft',t.none)]), asyncBox);
    placeMarker(item.lon, item.lat, '⭐ ' + item.label, 'landmark-pin');
    for (const { x, d } of near.slice(0, 4)) {
      if (!shows(x.mode)) continue;
      const prefix = x.mode === 'tram' ? '🚊 ' : '🚌 ';
      placeMarker(x.lon, x.lat, `${prefix}${x.label.slice(0, 16)} · ${Math.round(d)}m`, x.mode === 'tram' ? 'tram-pin' : 'stop-pin', () => { backToPlace(); focusAt(x.lon, x.lat); showStop(x.id, x.label); });
    }
    appendPlaceCommunity(asyncBox, item);
    ensureBikes().then(bdata => {
      if (!asyncBox.isConnected) return;
      const nearHubs = (bdata?.features || [])
        .filter(f => f.properties?.kind === 'hub')
        .map(f => ({ id: f.properties.id, address: f.properties.address, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], d: Math.round(distanceTo(item, f.geometry.coordinates)) }))
        .filter(x => x.d <= 450).sort((a, b) => a.d - b.d).slice(0, 3);
      if (!nearHubs.length) return;
      asyncBox.append(el('h3', '', campusText[lang].bikeBays));
      for (const h of nearHubs) {
        asyncBox.append(btn(`${h.address} · ${h.d} m`, () => { backToPlace(); showBikeHub(h); }, 'road-item'));
        if (shows('bike')) placeMarker(h.lon, h.lat, `🚲 ${h.address.slice(0, 16)} · ${h.d}m`, 'bike-pin', () => { backToPlace(); showBikeHub(h); });
      }
    });
  }
  focusAt(item.lon,item.lat,15.8,item.kind==='landmark' && !DEMO ? monumentViews.get(item.label) : undefined);
}
function openSearch(focusInput = true) {
  resetView();
  $('search-panel').hidden = false;
  $('search-toggle').setAttribute('aria-expanded','true');
  if (focusInput && innerWidth >= 800) query.focus();
}
$('search-toggle').onclick = () => {
  const show = $('search-panel').hidden;
  close();
  if (!show) return;
  openSearch(true);
};
$('search-close').onclick = () => { close(); $('search-toggle').focus(); };
query.oninput = () => { applyQuery(query.value); suggest(); };
query.onfocus = () => { if (sheet) close(); suggest(); };
query.onkeydown = e => {
  if (e.key === 'Enter' && !results.hidden) results.querySelector('button')?.click();
  if (e.key === 'ArrowDown' && !results.hidden) { e.preventDefault(); results.querySelector('button')?.focus(); }
};
document.addEventListener('pointerdown', e => { if (!results.contains(e.target) && e.target !== query && e.target !== $('qclear')) results.hidden = true; });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('search-panel').hidden) { collapsePanels(); $('search-toggle').focus(); }
  else if (!$('menu').hidden) { collapsePanels(); $('explore').focus(); }
  else close();
});
$('qclear').onclick = () => { applyQuery(''); query.focus(); suggest(); };
function external(label,url) {
  const a = el('a','external',label+' ↗');
  a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}
function frameSources(items) {
  if (!items.length || !ready) return;
  const bounds = new maplibregl.LngLatBounds();
  for (const item of items) bounds.extend([item.lon,item.lat]);
  const mobile = innerWidth < 800, height = $('map').clientHeight;
  const overlap = $('map').getBoundingClientRect().bottom - $('sheet').getBoundingClientRect().top;
  const bottom = mobile ? Math.min(overlap+76, Math.max(0,height-145)) : 48;
  map.jumpTo({pitch:0,bearing:0,padding:{top:0,left:0,right:0,bottom:0}});
  map.fitBounds(bounds,{pitch:0,bearing:0,duration:750,maxZoom:15,
    padding:{top:mobile?76:48,right:58,left:mobile?46:445,bottom}});
}
function cameraPanel() {
  const c = cityText[lang];
  const views = placesIndex.filter(p=>cameras.has(p.label));
  const openPlace = item => { pushBack(c.cameras, cameraPanel); choose(item); };
  const rows = views.map(item=>{
    const row = el('div','camera-row');
    row.append(btn(item.label,()=>openPlace(item)),external('Apri diretta',cameraUrl(item.label,lang)));
    return row;
  });
  open({type:'cameras'},head(c.cameras),el('p','soft','Scegli una piazza per vederla sulla mappa o apri la diretta.'),
    ...rows,external(c.roads,trafficCameras));
  for (const item of views) sourceMarker(item,item.label === 'Piazzale Michelangelo' ? 'Michelangelo' : item.label,()=>openPlace(item));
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
  open({type:'parking'},head(c.parking),el('p','soft',c.parkingNote),list,external('Firenze Parcheggi · Comune di Firenze',parkingSource));
  let framed = false;
  async function refresh() {
    if (!list.isConnected) return;
    if (document.hidden) { setTimeout(refresh,30000); return; }
    try {
      const {lots} = await cityInfo();
      if (!list.isConnected) return;
      clearSourceMarkers();
      const backToParking = () => pushBack(c.parking, parkingPanel);
      const rows = lots.map(lot=>{
        const item = {key:'parking:'+lot.id,kind:'parking',label:lot.name,lon:lot.lon,lat:lot.lat};
        sourceMarker(item,'P',()=>{ backToParking(); choose(item); });
        const b = resultRow(item, backToParking);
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
async function postJson(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ...data };
}
function openComposer(anchor, initialCategory) {
  const cm = communityText[lang];
  const form = el('div', 'comm-form');
  const catSel = el('select');
  catSel.setAttribute('aria-label','Tipo di segnalazione');
  for (const c of COMMUNITY_CATEGORIES) catSel.append(new Option(c.icon+'  '+cm.categories[c.id], c.id));
  if (initialCategory && COMMUNITY_CATEGORIES.some(c => c.id === initialCategory)) catSel.value = initialCategory;
  const dangerBox = el('div', 'comm-danger'); dangerBox.hidden = !categoryMeta(catSel.value).safety;
  const callLink = el('a', 'external', cm.call112); callLink.href = 'tel:112';
  dangerBox.append(el('p', '', cm.emergency112), callLink);
  const policy=el('p','soft report-policy');
  catSel.onchange = () => {
    dangerBox.hidden = !categoryMeta(catSel.value).safety;
    const ttl=duration(catSel.value,lang);
    policy.textContent=lang==='it'
      ? `Visibile dopo 2 invii indipendenti della stessa categoria entro ${radius} m. Durata dal primo invio · ${ttl}. Se il punto esiste già, lo confermi senza aggiungere testo o foto.`
      : `Visible after 2 independent reports of the same type within ${radius} m. Expires ${ttl} after the first report. Matching reports count as confirmations without adding text or photos.`;
  };
  catSel.onchange();
  const txt = el('textarea'); txt.rows = 2; txt.maxLength = 320; txt.placeholder = cm.textPh; txt.setAttribute('aria-label',cm.textPh);
  const fileInput = el('input');
  fileInput.type = 'file'; fileInput.accept = 'image/*'; fileInput.hidden = true;
  const preview = el('img', 'comm-photo'); preview.hidden = true;
  let photoDataUrl = null, cameraFresh = false;
  const attach = btn(cm.photoLabel, () => {
    if (!photoDataUrl) return fileInput.click();
    photoDataUrl = null; cameraFresh = false;
    preview.hidden = true; preview.removeAttribute('src');
    fileInput.value = ''; attach.textContent = cm.photoLabel;
  });
  fileInput.onchange = async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    attach.disabled = submitBtn.disabled = true;
    attach.textContent = t.loading;
    try {
      photoDataUrl = await compressImageFile(f);
      cameraFresh = Date.now() - (f.lastModified || 0) < 15 * 60 * 1000;
      preview.src = photoDataUrl; preview.hidden = false;
    } catch {
      fileInput.value = ''; toast(cm.errGeneric);
    } finally {
      attach.textContent = photoDataUrl ? cm.removePhoto : cm.photoLabel;
      attach.disabled = submitBtn.disabled = false;
    }
  };
  const status = el('p', 'soft', '');
  const submitBtn = btn(cm.publish, async () => {
    submitBtn.disabled = true; submitBtn.textContent = cm.publishing; status.textContent = '';
    const {lat,lon} = anchor;
    attach.disabled = edit.disabled = true;
    const r = await postJson('/api/community/posts', {
      category: catSel.value,
      lat, lon,
      anchorKey: anchor?.key || null,
      anchorLabel: anchor?.label || null,
      text: txt.value.trim(),
      photo: photoDataUrl,
      cameraFresh
    }).catch(()=>({status:0,error:cm.errGeneric}));
    attach.disabled = edit.disabled = submitBtn.disabled = false; submitBtn.textContent = cm.publish;
    if (!submitBtn.isConnected) return;
    if (r.status !== 201) { status.textContent = r.error || cm.errGeneric; return; }
    if (r.post.status==='pending') {
      const msg=lang==='it'?'In attesa di conferma':'Awaiting confirmation';
      open({type:'pending'},head(msg),el('p','',lang==='it'
        ? 'La segnalazione non è pubblica. Serve un altro invio indipendente nella stessa zona.'
        : 'This report is private until someone else reports the same event nearby.'),
        el('p','soft',expiry(r.post)),btn(t.close,close,'main action'));
      return;
    }
    toast(cm.published);
    openPostDetail(r.post);
  }, 'main');
  form.append(catSel, policy, dangerBox, txt, fileInput, preview, attach, el('p', 'soft', cm.privacyNote), submitBtn, status);
  const edit = btn('', () => showReport(anchor, point => {
    anchor = point;
    display();
  }), 'edit-point');
  function display() {
    edit.textContent = 'Modifica punto · '+pointLabel(anchor);
    open({ type:'compose-anchor', reporting:true },head('Nuova segnalazione'),edit,form);
  }
  display();
}
function expiry(post) {
  return (lang==='it'?'Scade il ':'Expires ')+new Date(post.expiresAt).toLocaleString(lang==='it'?'it-IT':'en-GB',
    {timeZone:'Europe/Rome',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
}
function watchExpiry(posts,refresh) {
  if (!posts.length) return;
  const timer=setTimeout(refresh,Math.max(1000,Math.min(...posts.map(p=>p.expiresAt))-Date.now()+100));
  sheet.dispose=()=>clearTimeout(timer);
}
function reportMarker(p, onBeforeOpen) {
  const meta=categoryMeta(p.category);
  placeMarker(p.lon,p.lat,meta.icon,meta.safety?'safety-pin':'comm-pin',()=>{ onBeforeOpen?.(); openPostDetail(p); },communityText[lang].categories[p.category]);
}
async function openPostDetail(post) {
  if (post.expiresAt<=Date.now()) return openCommunity();
  const cm = communityText[lang];
  const meta = categoryMeta(post.category);
  const body = el('div', '');
  open({ type: 'community-post', id: post.id }, head(meta.icon+' '+cm.categories[post.category]), body);
  focusAt(post.lon, post.lat, 16);
  reportMarker(post);
  watchExpiry([post],()=>openCommunity());
  const badges = el('div', 'meta');
  badges.append(
    el('span', 'badge' + (post.status === 'confirmed' ? '' : ' est'), post.status === 'confirmed' ? cm.confirmed(post.confirms) : cm.pending(post.confirms)),
    ...(post.onSite ? [el('span', 'badge', cm.onSite)] : []),
    ...(post.authorTrusted ? [el('span', 'badge', cm.trusted)] : [])
  );
  body.append(badges,el('p','soft',expiry(post)));
  const place=nearbyLabel(post);
  if (place) body.append(el('p','soft',place));
  if (post.text) body.append(el('p', 'big', post.text));
  if (post.photoUrl) {
    const img = el('img', 'comm-photo'); img.src = post.photoUrl; img.alt = cm.categories[post.category]; img.loading = 'lazy';
    body.append(img);
  }
  body.append(el('p', 'soft', `${post.author} · ${ago((Date.now() - post.createdAt) / 1000)}`));
  if (meta.safety) {
    const dbox = el('div', 'comm-danger');
    const a = el('a', 'external', cm.call112); a.href = 'tel:112';
    dbox.append(el('p', '', cm.emergency112), a);
    body.append(dbox);
  }
  const actions = el('div', 'comm-actions');
  const act = async kind => {
    const r = await postJson(`/api/community/posts/${post.id}/interact`, { kind });
    if (r.hidden) { toast(cm.flaggedHidden); return openCommunity(); }
    if (r.cleared) { toast(cm.clearedMsg); return openCommunity(); }
    if (r.already) return toast(cm.alreadyVoted);
    if (r.post) { openPostDetail(r.post); }
  };
  actions.append(
    btn(`✓ ${cm.confirmBtn} (${post.confirms})`, () => act('confirm')),
    btn(`👍 ${cm.helpfulBtn} (${post.helpful})`, () => act('helpful')),
    btn(cm.clearBtn, () => act('clear')),
    btn(cm.flagBtn, () => act('flag'))
  );
  body.append(actions);

  // Comments thread
  const cHead = el('h3', '', cm.comments);
  const cList = el('div', '', t.loading);
  const cForm = el('div', 'comm-form');
  const cInput = el('input'); cInput.type = 'text'; cInput.maxLength = 240; cInput.placeholder = cm.commentPh;
  const cBtn = btn(cm.sendComment, async () => {
    if (!cInput.value.trim()) return;
    cBtn.disabled = true;
    const r = await postJson(`/api/community/posts/${post.id}/comments`, { text: cInput.value });
    cBtn.disabled = false;
    if (r.status === 201) { cInput.value = ''; loadComments(); }
    else toast(r.error || cm.errGeneric);
  });
  cForm.append(cInput, cBtn);
  body.append(cHead, cList, cForm);
  async function loadComments() {
    try {
      const { comments } = await json(`/api/community/posts/${post.id}/comments`);
      if (!cList.isConnected) return;
      cList.replaceChildren(...(comments.length ? comments.map(c => {
        const card = el('div', 'comm-card');
        card.append(el('p', '', c.text), el('p', 'soft', `${c.author}${c.authorTrusted ? ' · ' + cm.trusted : ''} · ${ago((Date.now() - c.createdAt) / 1000)}`));
        return card;
      }) : [el('p', 'soft', cm.noComments)]));
    } catch { cList.textContent = cm.errGeneric; }
  }
  loadComments();
}
function nearbyLabel(post) {
  if (post.anchorLabel) return post.anchorLabel;
  let nearest='',distance=250;
  const point=[post.lon,post.lat];
  for (const stop of stops) {
    const d=distanceTo(stop,point);
    if (d<distance) { nearest=stop.label; distance=d; }
  }
  return nearest?'Vicino a '+nearest:'';
}
const reportDate=ms=>new Date(ms).toLocaleString('it-IT',{
  timeZone:'Europe/Rome',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'
});
async function openCommunity(filter='active') {
  const cm=communityText[lang], past=filter==='past';
  const body=el('div','report-log',t.loading);
  const tabs=el('div','tabs');
  for (const [key,label] of [['active','Attive'],['past','Concluse']]) {
    const b=btn(label,()=>openCommunity(key));
    b.setAttribute('aria-pressed',filter===key);
    tabs.append(b);
  }
  open({type:'community',filter},head(cm.title),tabs,body);
  $('sheet').scrollTop=0;
  try {
    const {posts}=await json(past?'/api/community/history':'/api/community/posts?limit=120');
    if (!body.isConnected) return;
    body.replaceChildren();
    if (!posts.length) {
      body.append(el('p','soft',past?'Nessuna segnalazione conclusa negli ultimi 7 giorni.':cm.empty));
      return;
    }
    if (past) body.append(el('p','soft','Ultimi 7 giorni · in ordine di chiusura'));
    else watchExpiry(posts,()=>openCommunity());
    for (const p of posts) {
      const meta=categoryMeta(p.category);
      const row=past?el('div','log-row'):btn('',()=>{
        pushBack('Segnalazioni',()=>openCommunity(filter));
        openPostDetail(p);
      },'log-row');
      const details=el('span','log-details');
      details.append(el('strong','',cm.categories[p.category]));
      if (!past) {
        const place=nearbyLabel(p);
        if (place) details.append(el('span','',place));
        if (p.text) details.append(el('span','log-text',p.text));
        if (p.photoUrl) details.append(el('small','soft','Foto allegata'));
        reportMarker(p, () => pushBack('Segnalazioni', () => openCommunity(filter)));
      }
      const end=past?(p.reason==='cleared'?'Risolta':'Scaduta')+' il '+reportDate(p.endedAt):expiry(p);
      details.append(el('small','soft',reportDate(p.createdAt)+' · '+p.confirms+' conferme'),el('small','soft',end));
      row.append(el('span','report-icon',meta.icon),details);
      body.append(row);
    }
  } catch { body.textContent=cm.errGeneric; }
}
async function ensureBikes() {
  if (bikesData || DEMO) return bikesData;
  try {
    const d = await json('/api/bikes');
    if (Array.isArray(d?.features) && d.features.length) { bikesData = d; if (ready) map.getSource('bikes').setData(d); }
  } catch {}
  return bikesData;
}
function bikeDirectory() {
  const data = bikesData, ct = campusText[lang];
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
    for (const h of nearHubs) body.append(btn(`${h.address} · ${h.d} m`, () => { pushBack('Bici', bikeDirectory); showBikeHub(h); }, 'road-item'));
    body.append(external(ct.bikesSource, 'https://dati.toscana.it/dataset/be9ee992-0126-4b8d-afd7-16da15bfda71'));
  }
  open({ type: 'bikes' }, head(ct.bikesTitle), body);
}
function showBikeHub(hub) {
  if (solo !== 'bike') setMode('bike');
  const ct = campusText[lang];
  focusZone = { lon: hub.lon, lat: hub.lat, radiusM: 2000, color: '#1d9b72' };
  updateSelection(performance.now());
  const targets = bikeReachTargets(hub, STATIONS);
  const backToHub = () => pushBack(hub.address, () => showBikeHub(hub));
  const kids = [head(hub.address, lang === 'it' ? 'Bici' : 'Bike', '#127a58'), el('p', 'soft', ct.bikesReach), btn('Stalli vicini al centro della mappa', () => { backToHub(); bikeDirectory(); }, 'action')];
  if (targets.length) {
    kids.push(el('h3', '', ct.bikesReachList));
    for (const p of targets) {
      const mins = Math.max(1, Math.round(p.d / 200));
      kids.push(btn(`${p.label} · ${p.d} m (~${mins} min)`, () => {
        backToHub();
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
      backToHub();
      if (p.kind === 'station') { showStation(p.id); fly(STATIONS.find(s => s[0] === p.id)); }
      else showCampus(p);
    });
  }
}
async function showCampus(place) {
  const ct = campusText[lang];
  picked = null; following = null;
  setPlaceFocus(place);
  focusZone = { lon: place.lon, lat: place.lat, radiusM: 400, color: '#555b65' };
  updateSelection(performance.now());
  const tag = place.kind === 'university' ? ct.uniTag : ct.schoolTag;
  const tagCol = '#333';
  const body = el('div', '');
  const backToCampus = () => pushBack(place.label, () => showCampus(place));
  open({ type: 'campus', id: place.key }, head(place.label, tag, tagCol), saveButton(place),
    ...(!DEMO ? [btn(communityText[lang].postHere, () => { backToCampus(); openComposer({ key: place.key, label: place.label, lat: place.lat, lon: place.lon }, 'tip'); }, 'action')] : []),
    el('p', 'soft', ct.walkRadius), body);
  focusAt(place.lon, place.lat, 16.2);
  // Pin the university or school prominently above 3D buildings so it's immediately visible
  placeMarker(place.lon, place.lat, place.label, 'campus-pin');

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
      const b = btn(`${l.line} · ${l.d} m`, () => { backToCampus(); showVehicle(l.id); }, 'badge');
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
    body.append(btn(`${s.label} · ${d} m (${t.walkMin(mins)})`, () => { backToCampus(); focusAt(s.lon, s.lat); showStop(s.id, s.label); }, 'road-item'));
    if (!shows(s.mode)) continue;
    const prefix = s.mode === 'tram' ? '🚊 ' : '🚌 ';
    placeMarker(s.lon, s.lat, `${prefix}${s.label.slice(0, 18)} · ${d}m`, s.mode === 'tram' ? 'tram-pin' : 'stop-pin', () => { backToCampus(); focusAt(s.lon, s.lat); showStop(s.id, s.label); });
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
    body.append(btn(`${h.address} · ${h.d} m`, () => { backToCampus(); showBikeHub(h); }, 'road-item'));
    if (shows('bike')) placeMarker(h.lon, h.lat, `🚲 ${h.address.slice(0, 18)} · ${h.d}m`, 'bike-pin', () => { backToCampus(); showBikeHub(h); });
  }
  appendPlaceCommunity(body, place);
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
function syncTrafficUi() {
  const stateLabel = $('traffic-state');
  const bar = $('traffic-bar');
  const exploreBtn = $('explore');
  $('traffic')?.setAttribute('aria-pressed', String(showTraffic));
  if (stateLabel) stateLabel.hidden = !showTraffic;
  if (exploreBtn) exploreBtn.dataset.active = String(showTraffic);
  if (bar) bar.hidden = !showTraffic || sheet?.type === 'traffic' || !$('menu').hidden;
}
function syncMenuSummary() {
  const count = $('menu-saved-count');
  if (!count) return;
  const total = favorites.length + alarms.size;
  count.hidden = total === 0;
  count.textContent = String(total);
}
function openMenu() {
  resetView();
  $('menu').hidden = false;
  $('explore').setAttribute('aria-expanded','true');
  syncMenuSummary();
  syncTrafficUi();
}
function explore() {
  const show = $('menu').hidden;
  close();
  if (!show) return;
  openMenu();
}
const fromMenu = fn => () => { pushBack('Menu', openMenu); fn(); };
$('explore').onclick = explore;
$('menu-close').onclick = () => { close(); $('explore').focus(); };
$('delays').onclick = fromMenu(replay);
$('traffic').onclick = fromMenu(() => trafficPanel());
$('community-nav').onclick = fromMenu(() => openCommunity());
$('menu-parking').onclick = fromMenu(parkingPanel);
$('menu-cameras').onclick = fromMenu(cameraPanel);
$('menu-saved').onclick = fromMenu(showSaved);
$('traffic-bar-details').onclick = () => { backStack = []; trafficPanel(); };
$('traffic-bar-off').onclick = () => setTrafficVisible(false);
async function replay() {
  if (solo === 'bike') setMode(null);
  if (showTraffic) setTrafficVisible(false);
  const state={type:'history',filter:'all'}, body=el('div','delay-panel',t.loading);
  open(state,head('Puntualità'),body);
  syncLayers(true);
  state.dispose=()=>syncLayers(false);
  applyQuery('');
  try {
    await historyPanel({state,body,el,btn,json,hhmm,active:()=>sheet===state,getMode:()=>solo,
      apply:records=>{
        if (hadSel) { map.getSource('selection').setData(fc([])); hadSel=false; }
        historical=records;
        for (const item of records) item.color=statusColor[punctuality(item.v.delay)];
        chips(); places(); map.triggerRepaint();
      },
      locate:item=>{
        const mobile=innerWidth<800;
        map.easeTo({center:[item.lon,item.lat],zoom:Math.max(map.getZoom(),16),
          offset:mobile?[0,(110-$('sheet').offsetHeight)/2]:[190,0],duration:500});
        map.triggerRepaint();
      }
    });
  } catch { body.textContent=t.historyError; }
}
$('report').onclick = () => { backStack = []; showReport(); };

$('focus-clear').onclick = () => clearPlaceFocus(true);

// --- Left scrollable "Luoghi di Firenze" rail ---
const RAIL_MONUMENTS = ['Duomo', 'Ponte Vecchio', 'Palazzo Vecchio', 'Santa Croce', 'Palazzo Pitti', 'Piazzale Michelangelo', 'Basilica di Santa Maria Novella', 'Stadio Artemio Franchi', 'Fortezza da Basso'];
let railTab = 'monuments';
function renderPlacesRail(tab = railTab) {
  railTab = tab;
  const list = $('rail-list');
  if (!list) return;
  document.querySelectorAll('#rail-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  const items = tab === 'stations'
    ? STATIONS.map(([id]) => placesIndex.find(p => p.kind === 'station' && p.id === id)).filter(Boolean)
    : tab === 'monuments'
      ? RAIL_MONUMENTS.map(lbl => placesIndex.find(p => p.kind === 'landmark' && p.label === lbl)).filter(Boolean)
      : tab === 'uni'
        ? campusPlaces.filter(p => p.kind === 'university')
        : campusPlaces.filter(p => p.kind === 'school');
  list.replaceChildren(...items.map(item => {
    const b = el('button', 'rail-item');
    b.dataset.key = item.key;
    if (placeFocus?.place?.key === item.key) b.setAttribute('aria-current', 'true');
    const shortName = item.label.replace(/^UniFi · /, '').replace(/^Liceo /, '');
    b.append(el('span', '', shortName), el('small', '', '→'));
    b.onclick = () => { pushBack('Cerca', () => openSearch(false)); choose(item); };
    return b;
  }));
}
document.querySelectorAll('#rail-tabs button').forEach(b => { b.onclick = () => renderPlacesRail(b.dataset.tab); });
renderPlacesRail('monuments');

map.on('click', e => {
  if (sheet?.type === 'report') return sheet.select(e.lngLat);
  if (sheet?.reporting || !ready) return;
  if (sheet?.type==='history') {
    const hit=hudHits.find(h=>e.point.x>=h.x0 && e.point.x<=h.x1 && e.point.y>=h.y0 && e.point.y<=h.y1);
    if (hit) sheet.pick?.(hit.id);
    return;
  }
  collapsePanels();
  backStack = [];
  const { x, y } = e.point;
  // 1. Check crisp HUD pill hitboxes (top-most drawn pill wins)
  for (let i = hudHits.length - 1; i >= 0; i--) {
    const h = hudHits[i];
    if (x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) {
      if (h.work) { if (showTraffic) return trafficPanel(h.work); continue; }
      return showVehicle(h.id);
    }
  }
  const stop = nearestStop(map.queryRenderedFeatures([[x-14,y-14],[x+14,y+14]],
    {layers:['bus-stops','tram-stops']}),e.point,coord=>map.project(coord),14);
  if (stop) return showStop(stop.id,stop.name);
  const stopLabel=map.queryRenderedFeatures(e.point,{layers:['tram-stop-labels']})[0]?.properties;
  if (stopLabel) return showStop(stopLabel.id,stopLabel.name);
  if (solo === 'bike') {
    const bh = map.queryRenderedFeatures([[x - 10, y - 10], [x + 10, y + 10]], { layers: ['bike-hubs'] })[0];
    if (bh) return showBikeHub({ id: bh.properties.id, address: bh.properties.address, lon: bh.geometry.coordinates[0], lat: bh.geometry.coordinates[1] });
  }
  if (showTraffic) {
    const hit=map.queryRenderedFeatures([[x-5,y-5],[x+5,y+5]],{layers:['traffic-ribbon']})[0];
    const item=hit && trafficData?.features.find(f=>f.properties.key===hit.properties.key);
    if (item) return trafficPanel(item);
  }
  // 2. Check station / report pins and tram stops
  const hit = map.queryRenderedFeatures([[x - 14, y - 14], [x + 14, y + 14]], { layers: ['places',...(DEMO?[]:['landmarks'])] })[0]?.properties;
  if (hit) {
    if (hit.station) return showStation(hit.station);
    if (hit.report) return showWarning(hit.report);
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

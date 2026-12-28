// Provider-hosted views. Coordinates identify the landmark in view.
export const cameras = new Map([
  ['Palazzo Vecchio','piazza-signoria'],
  ['Duomo','piazza-duomo-firenze'],
  ['Ponte Vecchio','ponte-vecchio'],
  ['Piazzale Michelangelo','firenze-piazzale-michelangelo']
]);
export const trafficCameras = 'https://www.muoversintoscana.it/telecamere';
export const parkingSource = 'https://dati.toscana.it/dataset/dati-in-tempo-reale-sui-posti-liberi-nei-parcheggi-di-firenze-posti-liberi';
export function cameraUrl(label,lang) {
  const slug = cameras.get(label);
  return slug && 'https://www.skylinewebcams.com/'+lang+'/webcam/italia/toscana/firenze/'+slug+'.html';
}
export const cityText = {
  en: {
    satellite:'Satellite · 2025', satelliteInfo:'Sentinel-2 mosaic · best at city scale', unavailable:'Satellite tiles unavailable. Street map restored.',
    cameras:'Cameras', camera:'Live webcam', cameraNote:'Open a live view on SkylineWebcams. Select a landmark to see nearby stops.',
    roads:'Regional traffic cameras', parking:'Parking', spaces:'spaces free', stale:'No recent reading', inconsistent:'Check with operator',
    empty:'No parking data available', loading:'Loading…', data:'City data unavailable. Retrying…',
    score:'Bus position accuracy', collecting:'GPS comparisons collected', detail:'Median error vs. holding the last position',
    sample:'Up to 5,000 matched samples over seven days. GPS fixes can follow estimates by up to 20 seconds.', map:'Map',
    weather:'Weather', clear:'Dry', recent:'Updated', parkingNote:'Select a facility for nearby stops.'
  },
  it: {
    satellite:'Satellite · 2025', satelliteInfo:'Mosaico Sentinel-2 · vista consigliata a scala urbana', unavailable:'Immagini non disponibili. Mappa stradale ripristinata.',
    cameras:'Webcam', camera:'Webcam in diretta', cameraNote:'Apri la diretta su SkylineWebcams. Seleziona un luogo per le fermate vicine.',
    roads:'Telecamere del traffico regionale', parking:'Parcheggi', spaces:'posti liberi', stale:'Dato non aggiornato', inconsistent:'Verifica con il gestore',
    empty:'Dati sui parcheggi non disponibili', loading:'Caricamento…', data:'Dati non disponibili. Nuovo tentativo in corso…',
    score:'Precisione posizione bus', collecting:'Confronti GPS raccolti', detail:'Errore mediano rispetto all’ultima posizione fissa',
    sample:'Fino a 5.000 confronti in sette giorni. Il punto GPS può seguire la stima di 20 secondi.', map:'Mappa',
    weather:'Meteo', clear:'Asciutto', recent:'Aggiornato', parkingNote:'Seleziona un parcheggio per le fermate vicine.'
  }
};

export const satelliteYears = [2025, 2024, 2023, 2021];
export function satelliteLayer(map,onFailure,onChange=()=>{}) {
  let enabled = false, year = 2025;
  const streets = ['road-casing','road','rail-bed','rail','bridge-casing','bridge','bridge-water','bridge-light','bridge-neighbours','buildings','monuments-3d'];
  const srcOf = y => 'sentinel-' + y;
  const visibility = (id,show) => {
    if (map.getLayer(id)) map.setLayoutProperty(id,'visibility',show?'visible':'none');
  };
  function ensureYear(y) {
    const source = srcOf(y);
    if (map.getSource(source)) return source;
    map.addSource(source,{
      type:'raster',tileSize:256,maxzoom:13,
      tiles:[`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${y}_3857/default/g/{z}/{y}/{x}.jpg`],
      attribution:`EOxCloudless <a href="https://cloudless.eox.at">https://cloudless.eox.at</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data ${y}) · <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>`
    });
    map.addLayer({id:source,type:'raster',source,paint:{'raster-opacity':.94}},'road-casing');
    return source;
  }
  function set(active, nextYear = year) {
    const y = satelliteYears.includes(nextYear) ? nextYear : year;
    if (active === enabled && (!active || y === year)) return;
    const wasEnabled = enabled;
    enabled = active;
    year = y;
    if (active) ensureYear(year);
    for (const k of satelliteYears) visibility(srcOf(k), active && k === year);
    for (const id of streets) visibility(id,!active);
    if (active && !wasEnabled) map.easeTo({pitch:0,bearing:0,zoom:Math.min(map.getZoom(),12.5),
      padding:{left:0,right:0,top:0,bottom:0},duration:650});
    onChange();
  }
  map.on('error',e=>{
    if (enabled && e.sourceId === srcOf(year)) { set(false); onFailure(); }
  });
  return {set,active:()=>enabled,year:()=>year};
}

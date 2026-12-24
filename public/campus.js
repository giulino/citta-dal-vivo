// Curated directory of Florence universities (UniFi + independent academies & international campuses)
// and high schools (licei & istituti superiori), kept off the map until searched or selected.
import { distanceTo } from './traffic.js';

export const campusPlaces = [
  // --- Università degli Studi di Firenze (UniFi) ---
  { key: 'campus:unifi-san-marco', kind: 'university', label: 'UniFi · Rettorato (San Marco)', alias: 'Università di Firenze Piazza San Marco Rettorato', lon: 11.25968, lat: 43.77772 },
  { key: 'campus:unifi-novoli', kind: 'university', label: 'UniFi · Polo di Novoli', alias: 'Università di Firenze Scienze Sociali Economia Giurisprudenza Via delle Pandette', lon: 11.23076, lat: 43.79289 },
  { key: 'campus:unifi-careggi', kind: 'university', label: 'UniFi · Careggi (Biomedico)', alias: 'Università di Firenze Medicina Infermieristica Largo Brambilla NIC', lon: 11.24764, lat: 43.80780 },
  { key: 'campus:unifi-morgagni', kind: 'university', label: 'UniFi · Centro Didattico Morgagni', alias: 'Università di Firenze Viale Morgagni Scienze Ingegneria', lon: 11.24540, lat: 43.80078 },
  { key: 'campus:unifi-santa-marta', kind: 'university', label: 'UniFi · Ingegneria (Santa Marta)', alias: 'Università di Firenze Via di Santa Marta DINFO DIEF', lon: 11.25390, lat: 43.79766 },
  { key: 'campus:unifi-santa-verdiana', kind: 'university', label: 'UniFi · Architettura (Santa Verdiana)', alias: 'Università di Firenze Piazza Ghiberti DIDA', lon: 11.26721, lat: 43.77011 },
  { key: 'campus:unifi-via-laura', kind: 'university', label: 'UniFi · Via Laura (Lettere / Formazione)', alias: 'Università di Firenze Scienze della Formazione Psicologia', lon: 11.26306, lat: 43.77615 },
  { key: 'campus:unifi-capponi', kind: 'university', label: 'UniFi · Via Gino Capponi (Lettere)', alias: 'Università di Firenze Chimica Filosofia Storia', lon: 11.26201, lat: 43.77801 },
  { key: 'campus:unifi-cascine', kind: 'university', label: 'UniFi · Agraria (Cascine)', alias: 'Università di Firenze Piazzale delle Cascine DAGRI', lon: 11.21992, lat: 43.78246 },
  { key: 'campus:unifi-sesto', kind: 'university', label: 'UniFi · Polo Scientifico (Sesto)', alias: 'Università di Firenze Fisica Chimica Biologia Via Sansone Via Madonna del Piano', lon: 11.20263, lat: 43.81667 },

  // --- Altri poli universitari, accademie e campus internazionali a Firenze ---
  { key: 'campus:accademia', kind: 'university', label: 'Accademia di Belle Arti', alias: 'Via Ricasoli Arte Design', lon: 11.25906, lat: 43.77732 },
  { key: 'campus:conservatorio', kind: 'university', label: 'Conservatorio Luigi Cherubini', alias: 'Piazza delle Belle Arti Musica', lon: 11.25846, lat: 43.77640 },
  { key: 'campus:isia', kind: 'university', label: 'ISIA Firenze (Villa Strozzi)', alias: 'Design Comunicazione Via Pisana', lon: 11.22738, lat: 43.77102 },
  { key: 'campus:polimoda-favard', kind: 'university', label: 'Polimoda · Villa Favard', alias: 'Moda Fashion Via Curtatone', lon: 11.24218, lat: 43.77401 },
  { key: 'campus:polimoda-tabacchi', kind: 'university', label: 'Polimoda · Manifattura Tabacchi', alias: 'Moda Fashion Via delle Cascine', lon: 11.22460, lat: 43.78533 },
  { key: 'campus:ied', kind: 'university', label: 'IED Firenze', alias: 'Istituto Europeo di Design Via Bufalini', lon: 11.25880, lat: 43.77365 },
  { key: 'campus:eui', kind: 'university', label: 'Istituto Universitario Europeo (EUI)', alias: 'Badia Fiesolana San Domenico', lon: 11.28284, lat: 43.80330 },
  { key: 'campus:nyu', kind: 'university', label: 'NYU Florence (Villa La Pietra)', alias: 'New York University Via Bolognese', lon: 11.26229, lat: 43.79787 },
  { key: 'campus:syracuse', kind: 'university', label: 'Syracuse University Florence', alias: 'Piazza Savonarola', lon: 11.26737, lat: 43.78126 },
  { key: 'campus:ldm', kind: 'university', label: "Istituto Lorenzo de' Medici (LdM)", alias: 'Via Faenza', lon: 11.25216, lat: 43.77580 },
  { key: 'campus:fua', kind: 'university', label: 'Florence University of the Arts (FUA)', alias: 'Corso Tintori', lon: 11.26090, lat: 43.76717 },

  // --- Principali Licei e Istituti Superiori di Firenze ---
  { key: 'school:galileo', kind: 'school', label: 'Liceo Classico Galileo', alias: 'Via Martelli Liceo', lon: 11.25545, lat: 43.77447 },
  { key: 'school:michelangiolo', kind: 'school', label: 'Liceo Classico Michelangiolo', alias: 'Via della Colonna Liceo', lon: 11.26519, lat: 43.77446 },
  { key: 'school:dante', kind: 'school', label: 'Liceo Dante', alias: 'Via Puccinotti Liceo Classico Musicale', lon: 11.25548, lat: 43.78537 },
  { key: 'school:machiavelli', kind: 'school', label: 'Liceo Machiavelli (Palazzo Rinuccini)', alias: 'Via Santo Spirito Oltrarno Liceo', lon: 11.24697, lat: 43.76893 },
  { key: 'school:davinci', kind: 'school', label: 'Liceo Scientifico Leonardo da Vinci', alias: 'Via Giovanni dei Marignolli Rifredi', lon: 11.23455, lat: 43.78920 },
  { key: 'school:castelnuovo', kind: 'school', label: 'Liceo Scientifico Castelnuovo', alias: 'Via La Marmora Via Venezia Via della Colonna Liceo', lon: 11.26174, lat: 43.78048 },
  { key: 'school:gramsci', kind: 'school', label: 'Liceo Scientifico Gramsci', alias: 'Via del Mezzetta Campo di Marte', lon: 11.29390, lat: 43.77258 },
  { key: 'school:rodolico', kind: 'school', label: 'Liceo Scientifico Rodolico', alias: 'Via Baldovinetti Isolotto', lon: 11.22305, lat: 43.76789 },
  { key: 'school:pascoli', kind: 'school', label: 'Liceo Pascoli', alias: 'Viale Don Minzoni Scienze Umane Linguistico', lon: 11.26751, lat: 43.78595 },
  { key: 'school:porta-romana', kind: 'school', label: 'Liceo Artistico di Porta Romana', alias: 'Piazzale di Porta Romana', lon: 11.24135, lat: 43.76067 },
  { key: 'school:alberti', kind: 'school', label: 'Liceo Artistico Alberti-Dante', alias: 'Via San Gallo', lon: 11.25925, lat: 43.78019 },
  { key: 'school:marco-polo', kind: 'school', label: 'I.T.T. Marco Polo', alias: 'Via San Bartolo a Cintoia Turismo', lon: 11.19706, lat: 43.77470 },
  { key: 'school:meucci', kind: 'school', label: 'I.T.I.S. Antonio Meucci', alias: 'Via del Filarete Soffiano Informatica', lon: 11.21427, lat: 43.76555 },
  { key: 'school:salvemini', kind: 'school', label: "I.T.E. Salvemini - Duca d'Aosta", alias: 'Via Giusti', lon: 11.26425, lat: 43.77708 },
  { key: 'school:sassetti', kind: 'school', label: 'I.I.S. Sassetti-Peruzzi', alias: 'Via San Donato Novoli', lon: 11.22526, lat: 43.78967 },
  { key: 'school:buontalenti', kind: 'school', label: 'I.P.S.S.E.O.A. Buontalenti', alias: 'Via dei Bruni Alberghiero', lon: 11.26595, lat: 43.79049 },
  { key: 'school:peano', kind: 'school', label: 'I.I.S. Peano', alias: 'Via Andrea del Sarto Campo di Marte', lon: 11.28807, lat: 43.77192 }
];

export const campusText = {
  en: {
    menu: 'Universities & Schools',
    universities: 'Universities & Academies',
    schools: 'High Schools (Licei)',
    uniTag: 'University',
    schoolTag: 'School',
    walkRadius: '5 min walk (~400 m) · live transit around this campus',
    nearbyStops: 'Nearest stops (≤ 400 m)',
    noStops: 'No stops within 400 m.',
    liveNearby: 'Active lines nearby right now',
    noLive: 'No live vehicles approaching right now.',
    stationLinks: 'Direct from Florence stations',
    bikeBays: 'Bike-sharing bays nearby',
    noBikeBays: 'No official bike-sharing bays within 450 m.',
    bikesBtn: 'Bikes & cycle lanes',
    bikesTitle: 'Bike sharing & cycle lanes',
    bikesNote: 'Official City of Florence bike-sharing parking bays and cycle lanes (CC BY 4.0). Tap any bay to see its 10 min cycling reach (~2 km).',
    bikesReach: '10 min by bike (~2 km) from this bay',
    bikesReachList: 'Stations, universities & schools within 10 min by bike',
    bikesNone: 'No bike-sharing data available right now.',
    bikesSource: 'Bike sharing bays · City of Florence (CC BY 4.0)',
    verdictUnknown: 'No recent bus speed readings around this campus.',
    verdictSmooth: 'Smooth traffic around this campus right now.',
    verdictSlow: 'Slow bus traffic nearby — allow an extra 5 min.',
    verdictRain: 'Rain in Florence — buses may run slower; consider leaving 5–10 min early.',
    verdictWorks: 'Tram 3.2.1 roadworks nearby — expect possible detours or slowdowns.',
    verdictRainSlow: 'Rain + slow traffic nearby — leave 5–10 min early or check tram/bike.'
  },
  it: {
    menu: 'Università e Scuole',
    universities: 'Università e Accademie',
    schools: 'Licei e Istituti Superiori',
    uniTag: 'Università',
    schoolTag: 'Scuola',
    walkRadius: '5 min a piedi (~400 m) · mezzi live attorno alla sede',
    nearbyStops: 'Fermate più vicine (≤ 400 m)',
    noStops: 'Nessuna fermata entro 400 m.',
    liveNearby: 'Linee attive in zona adesso',
    noLive: 'Nessun mezzo in avvicinamento in questo momento.',
    stationLinks: 'Collegamenti diretti dalle stazioni',
    bikeBays: 'Stalli bike sharing vicini',
    noBikeBays: 'Nessuno stallo ufficiale bike sharing entro 450 m.',
    bikesBtn: 'Bici e ciclabili',
    bikesTitle: 'Bike sharing e piste ciclabili',
    bikesNote: 'Stalli ufficiali di sosta bike sharing e rete ciclabile del Comune di Firenze (CC BY 4.0). Tocca uno stallo per vedere l’area raggiungibile in 10 min di bici (~2 km).',
    bikesReach: 'Raggio 10 min in bici (~2 km) da questo stallo',
    bikesReachList: 'Stazioni, università e scuole entro 10 min in bici',
    bikesNone: 'Dati bike sharing non disponibili al momento.',
    bikesSource: 'Aree sosta bike sharing · Comune di Firenze (CC BY 4.0)',
    verdictUnknown: 'Nessuna misura recente della velocità dei bus attorno alla sede.',
    verdictSmooth: 'Circolazione regolare attorno alla sede adesso.',
    verdictSlow: 'Traffico bus lento in zona — calcola 5 min di margine.',
    verdictRain: 'Pioggia a Firenze — i bus possono rallentare; conviene partire 5–10 min prima.',
    verdictWorks: 'Cantieri Tramvia 3.2.1 vicini — possibili rallentamenti o deviazioni.',
    verdictRainSlow: 'Pioggia e traffico lento in zona — parti 5–10 min prima o valuta tram/bici.'
  }
};

// Counts what the traffic response shows within 550 m. "Smooth" needs a bus speed measured there.
export function campusConditions(place, data, weather, lang = 'en') {
  const features = Array.isArray(data?.features) ? data.features : [];
  const near = c => distanceTo(place, c) <= 550;
  const point = f => f.geometry?.type === 'Point' && near(f.geometry.coordinates);
  const slow = features.filter(f => !f.properties?.roadwork && point(f)).length;
  const works = features.filter(f => f.properties?.roadwork && point(f)).length;
  const measured = slow > 0 || features.some(f => f.geometry?.type === 'LineString' && f.geometry.coordinates.some(near));
  return campusVerdict(slow, works, weather, lang, measured);
}

export function campusVerdict(slowNear, worksNear, weather, lang = 'en', measured = true) {
  const txt = campusText[lang] || campusText.en;
  const wet = weather && (weather.label === 'rain' || weather.label === 'heavy-rain' || weather.label === 'snow');
  if (wet && slowNear > 0) return { level: 'late', text: txt.verdictRainSlow };
  if (wet) return { level: 'late', text: txt.verdictRain };
  if (slowNear > 0) return { level: 'late', text: txt.verdictSlow };
  if (worksNear > 0) return { level: 'late', text: txt.verdictWorks };
  if (!measured) return { level: 'soft', text: txt.verdictUnknown };
  return { level: 'ok', text: txt.verdictSmooth };
}

// Find active lines passing near `place` (within 600 m) and flag which ones also serve a major train station.
export function nearbyLiveLines(place, vehicles, stations) {
  const nearLines = new Map();
  for (const v of vehicles || []) {
    if (!v.line || (v.mode !== 'bus' && v.mode !== 'tram')) continue;
    const d = distanceTo(place, [v.lon, v.lat]);
    if (d <= 650) {
      const prev = nearLines.get(v.line);
      if (!prev || d < prev.d) nearLines.set(v.line, { line: v.line, mode: v.mode, d: Math.round(d), delay: v.delay, id: v.id });
    }
  }
  const stationLines = new Map();
  for (const [sid, sname, slon, slat] of stations || []) {
    const matched = new Set();
    for (const v of vehicles || []) {
      if (!v.line || !nearLines.has(v.line)) continue;
      if (distanceTo({ lon: slon, lat: slat }, [v.lon, v.lat]) <= 550) matched.add(v.line);
    }
    if (matched.size) stationLines.set(sname, [...matched].sort());
  }
  return {
    lines: [...nearLines.values()].sort((a, b) => a.d - b.d).slice(0, 8),
    stationLinks: [...stationLines.entries()]
  };
}

// List stations, universities and schools reachable within 10 min by bike (~2,000 m) from a bike-sharing bay.
export function bikeReachTargets(hub, stations) {
  const stNear = (stations || [])
    .map(([id, label, lon, lat]) => ({ kind: 'station', id, label, lon, lat, d: Math.round(distanceTo(hub, [lon, lat])) }))
    .filter(p => p.d <= 2000)
    .sort((a, b) => a.d - b.d);
  const campNear = campusPlaces
    .map(p => ({ ...p, d: Math.round(distanceTo(hub, [p.lon, p.lat])) }))
    .filter(p => p.d <= 2000)
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.max(0, 10 - stNear.length));
  return [...stNear, ...campNear].sort((a, b) => a.d - b.d);
}

// Everything you may want to change lives here.
const env = process.env;
export const config = {
  port: Number(env.PORT) || 3000,
  // The area shown on the map: [west, south, east, north]
  bbox: [11.05, 43.68, 11.5, 43.9],
  // Tells feed owners who is calling. Set CONTACT to your email or site before launch.
  userAgent: `firenze-live/0.1 (nonprofit; ${env.CONTACT || 'contact not set'})`,
  // BusOne asks every app to say who it is and why it calls.
  busone: { 'X-BusOne-Client': `firenze-live; ${env.CONTACT || 'contact not set'}`, 'X-BusOne-Use': 'nonprofit' },
  bus: {
    static: env.BUS_GTFS || 'https://regionetoscana.smartregion.toscana.it/mobility/artifacts/gtfs',
    positions: env.BUS_POSITIONS || 'https://regionetoscana.smartregion.toscana.it/mobility/artifacts/gtfs-rt/vehicle-positions',
    positionsAlt: env.BUS_POSITIONS ? null : 'https://proxy.busone.app/toscana/gtfs-rt/vehicle-positions.pb',
    updates: env.BUS_UPDATES || 'https://regionetoscana.smartregion.toscana.it/mobility/artifacts/gtfs-rt/trip-updates',
    updatesAlt: env.BUS_UPDATES ? null : 'https://proxy.busone.app/toscana/gtfs-rt/trip-updates.pb',
    alerts: env.BUS_ALERTS || 'https://regionetoscana.smartregion.toscana.it/mobility/artifacts/gtfs-rt/alerts',
    everySec: 15,
    // Hide a bus that has not reported for this long. Measured 23 Dec 2026: the region publishes new positions
    // only every 3 to 6 minutes, so a shorter limit would empty the map between two updates.
    maxAgeSec: 600,
    offRouteM: 60 // further than this from its route, a bus is shown at its raw GPS point
  },
  // Intercity GPS-tracked coaches entering/leaving Florence (Villa Costanza, Piazzale Montelungo).
  flixbus: {
    positions: env.FLIXBUS_POSITIONS || 'https://proxy.busone.app/flixbus/gtfs-rt/vehicle-positions.pb',
    updates: env.FLIXBUS_UPDATES || 'https://proxy.busone.app/flixbus/gtfs-rt/trip-updates.pb',
    everySec: 30,
    maxAgeSec: 600
  },
  // "Scheduled" services: placed on the map by timetable, plus live delay when `updates` is set.
  scheduled: [
    { id: 'tram', mode: 'tram', operator: 'GEST', everySec: 0, tracks: 'tram-tracks.json',
      catalog: env.TRAM_GTFS ? null : 'https://dati.toscana.it/api/3/action/package_show?id=rt-oraritb',
      static: env.TRAM_GTFS || 'https://dati.toscana.it/dataset/8bb8f8fe-fe7d-41d0-90dc-49f2456180d1/resource/1f62d551-65f4-49f8-9a99-e19b02077be3/download/gest.gtfs' },
    { id: 'trenitalia', mode: 'train', operator: 'Trenitalia', everySec: 30,
      static: env.TRENITALIA_GTFS || 'https://proxy.busone.app/trenitalia/gtfs.zip',
      updates: env.TRENITALIA_UPDATES || 'https://proxy.busone.app/trenitalia/gtfs-rt/trip-updates.pb' },
    { id: 'italo', mode: 'train', operator: 'Italo', everySec: 30,
      static: env.ITALO_GTFS || 'https://proxy.busone.app/italo/gtfs.zip',
      updates: env.ITALO_UPDATES || 'https://proxy.busone.app/italo/gtfs-rt/trip-updates.pb' }
  ],
  // If live delays are older than this, trains fall back to the plain timetable.
  delayMaxAgeSec: 300,
  staticRefreshHours: 12,
  cacheDir: env.CACHE_DIR || './data/cache',
  stations: [
    { id: 'smn', name: 'Santa Maria Novella', lat: 43.7765, lon: 11.2480, radius: 500 },
    { id: 'campo-di-marte', name: 'Campo di Marte', lat: 43.7775, lon: 11.2765, radius: 500 },
    { id: 'rifredi', name: 'Rifredi', lat: 43.8003, lon: 11.2363, radius: 500 }
  ],
  reports: { file: env.REPORTS_FILE || './data/reports.json', ttlMin: 45, perIpPer10Min: 3,
    types: ['unsafe', 'crowded', 'delay', 'broken', 'strike'] }
};

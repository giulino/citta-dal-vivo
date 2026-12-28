// Everything you may want to change lives here and in cities/<CITY>/city.json.
import { loadCityConfig, publicCityConfig } from './city-config.js';

const env = process.env;
const city = loadCityConfig(env.CITY || 'firenze');
const busFeed = city.feeds.bus;
const flixFeed = city.feeds.flixbus;

const scheduled = (city.feeds.scheduled || []).map(item => {
  if (item.id === 'tram') {
    return {
      ...item,
      catalog: env.TRAM_GTFS ? null : item.catalog,
      static: env.TRAM_GTFS || item.static
    };
  }
  if (item.id === 'trenitalia') {
    return {
      ...item,
      static: env.TRENITALIA_GTFS || item.static,
      updates: env.TRENITALIA_UPDATES || item.updates
    };
  }
  if (item.id === 'italo') {
    return {
      ...item,
      static: env.ITALO_GTFS || item.static,
      updates: env.ITALO_UPDATES || item.updates
    };
  }
  return { ...item };
});

export const config = {
  city: publicCityConfig(city),
  port: Number(env.PORT) || 3000,
  // The area shown on the map: [west, south, east, north]
  bbox: city.bbox,
  // Tells feed owners who is calling. Set CONTACT to your email or site before launch.
  userAgent: `citta-dal-vivo/0.1 (${city.id}; nonprofit; ${env.CONTACT || 'contact not set'})`,
  // BusOne asks every app to say who it is and why it calls.
  busone: { 'X-BusOne-Client': `citta-dal-vivo; ${env.CONTACT || 'contact not set'}`, 'X-BusOne-Use': 'nonprofit' },
  bus: {
    static: env.BUS_GTFS || busFeed.static,
    positions: env.BUS_POSITIONS || busFeed.positions,
    positionsAlt: env.BUS_POSITIONS ? null : (busFeed.positionsAlt ?? null),
    updates: env.BUS_UPDATES || busFeed.updates,
    updatesAlt: env.BUS_UPDATES ? null : (busFeed.updatesAlt ?? null),
    alerts: env.BUS_ALERTS || busFeed.alerts,
    everySec: busFeed.everySec ?? 15,
    // Hide a bus that has not reported for this long. Measured 23 Dec 2026: the region publishes new positions
    // only every 3 to 6 minutes, so a shorter limit would empty the map between two updates.
    maxAgeSec: busFeed.maxAgeSec ?? 600,
    offRouteM: busFeed.offRouteM ?? 60 // further than this from its route, a bus is shown at its raw GPS point
  },
  // Intercity GPS-tracked coaches entering/leaving the city.
  flixbus: flixFeed ? {
    positions: env.FLIXBUS_POSITIONS || flixFeed.positions,
    updates: env.FLIXBUS_UPDATES || flixFeed.updates,
    everySec: flixFeed.everySec ?? 30,
    maxAgeSec: flixFeed.maxAgeSec ?? 600
  } : null,
  // "Scheduled" services: placed on the map by timetable, plus live delay when `updates` is set.
  scheduled,
  // If live delays are older than this, trains fall back to the plain timetable.
  delayMaxAgeSec: 300,
  staticRefreshHours: 12,
  cacheDir: env.CACHE_DIR || './data/cache',
  stations: city.stations,
  reports: {
    file: env.REPORTS_FILE || './data/reports.json',
    ttlMin: 45,
    perIpPer10Min: 3,
    types: ['unsafe', 'crowded', 'delay', 'broken', 'strike']
  }
};

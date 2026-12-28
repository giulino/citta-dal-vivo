# Città dal Vivo

[![CI](https://github.com/giulino/citta-dal-vivo/actions/workflows/ci.yml/badge.svg)](https://github.com/giulino/citta-dal-vivo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A free, non-profit, open-source live 3D civic map of public transit and urban life — buses, trams, trains, station boards, street traffic, parking, bikes, and citizen reports.

- **Official live deployment:** **[cittadalvivo.it](https://cittadalvivo.it)** (flagship city: **Firenze**)
- **Official repository:** **[github.com/giulino/citta-dal-vivo](https://github.com/giulino/citta-dal-vivo)**
- **License:** **[MIT](LICENSE)** · **Governance:** [GOVERNANCE.md](GOVERNANCE.md) · **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md) · **Code of Conduct:** [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · **Security:** [SECURITY.md](SECURITY.md)

> **Build on top of Città dal Vivo:** This repository is the official upstream project maintained by `@giulino`. Anyone is welcome to self-host it, add their own city under [`cities/`](cities/README.md), or build extensions and forks on top of it under the MIT License (see [GOVERNANCE.md](GOVERNANCE.md) for brand & attribution rules).

## Run it locally

You need **Node.js 22.13 or newer** (Node 24 LTS recommended, uses built-in `node:sqlite`).

```bash
npm install
npm run check
npm start
```

Then open http://localhost:3000 (privacy & data sources at `/privacy`, health check at `/health`, active city metadata at `/api/city-config`). `npm run check` tests every feed at the same time and says how fresh each one is. The first run takes about 7 minutes, because the regional server sends the 190 MB bus timetable slowly. After that a saved copy in `data/cache` is used for 12 hours.

See [.env.example](.env.example) for environment variables (`CITY`, `CONTACT`, `TRUST_PROXY`, `COMMUNITY_SECRET`, `CACHE_DIR`).

## Add your own city

City-specific metadata, bounds, stations, landmarks, feature flags, and transit feeds live in [`cities/<slug>/city.json`](cities/README.md) (default: [`cities/firenze/city.json`](cities/firenze/city.json)).

1. Copy [`cities/_template/`](cities/_template/city.json) to `cities/<your-city>/`.
2. Configure your open-data GTFS / GTFS-RT feeds and attributions.
3. Run `CITY=<your-city> npm test && CITY=<your-city> npm start`.
4. Open a PR using the **Add a New City** template!

## Explore Florence

- Search for a line, destination, station, stop or landmark. Choose a direction to see matching vehicles. Bus stops appear at street level. Bus boards show the next hour of available predictions and can be incomplete when the operator has no updates.
- Select a vehicle for up to five upcoming stops. The dark dashed line follows the travelled part of the trip and the bright solid line shows the route ahead. The split follows the displayed position, including timetable estimates. Follow keeps it centered. Ride along also turns the camera with it. Use Back to map or Escape to leave.
- The star opens favorites and active reminders. Favorites and recent searches use browser storage. Reminders stay in the current page and fire five minutes before the selected time, or at that time if less than five minutes remain. When a followed bus or tram's predicted arrival moves by two minutes or more, its reminder moves too, and fires right away if fewer than five minutes are left. Reminders set from a train station board stay fixed. Cancellations do not remove a reminder. Keep the tab active. Browser notifications are optional.
- The three-dot menu opens Cinema, Replay and City pulse. Replay samples the fleet once per minute, keeping up to seven days in compressed files under `CACHE_DIR/replay`. Select a Florence date and enable the heatmap to see concentrations of vehicles delayed at least five minutes. Gaps indicate missing snapshots. Reports and vehicles positioned from rider sightings are excluded.
- At street zoom (17+) outside battery saver mode, the fleet uses stylized white electric city buses, silver articulated trams with red cabs and regional or express trains. These represent families of vehicles. Live feeds do not identify the exact rolling stock for every trip.
- **Traffic** displays directional speed lines and separate tram construction markers. Green means flowing, yellow slower than expected and red requires two distinct slow trips and median speed below 2.6 m/s. A single observation is drawn faintly. Select a line to check its time and sample count. These are bus speeds, affected by stops, rather than measurements of all road traffic.
- The traffic estimate accepts map-matched intervals longer than 10 s and at most 180 s, 35–600 m of travel, speeds from 0.5 to 18 m/s and positions within 30 m of the route. Bins cover roughly 100 m. Observations expire after 15 minutes. Multiple readings from one trip do not count as separate confirmations on the same segment. City summaries and webcam context use larger directional cells.
- When GPS fixes remain within 15 m and progress along the route stays within 12 m for 30 seconds, the display holds the observed position for up to 90 seconds from the latest fix, unless new movement is observed. A fix outside the route tolerance clears the motion filter. Off-route GPS is not confirmation of an official diversion.
- **Traffic and works** marks sites with a white striped barrier inside a red circle. Tap the marker or label for the street and project. Closely spaced markers are hidden until you zoom in. Construction markers are independent of measured traffic speeds. The panel lists construction areas on [Tramvia 3.2.1](https://dati.toscana.it/dataset/tramvia-cantieri-321-odierna). Comune di Firenze, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The server converts the municipal polygons from EPSG:3003 and uses a representative point for focusing the map on each part. Coverage is limited to this tram project.

## Living City preview

Open the **•••** menu for the new sources. Run the updated Node server to enable the city endpoint.

- **Satellite · 2025** displays EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2021–2025), with a year switcher (`2021`, `2023`, `2024`, `2025`) to compare Florence over time. This is a city-scale mosaic under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Live vehicles are drawn separately. Enabling this layer sends map tile requests to EOX. Review [EOX terms](https://cloudless.eox.at/pricing) before any commercial use.
- **Cameras** shows the landmarks in view along with the count of nearby bus slowdown areas within 800 m. Choose a location for nearby transit and an external SkylineWebcams link, or open the [regional traffic map](https://www.muoversintoscana.it/telecamere). Playback stays on provider pages. The server never captures videos or tracks people.
- **Traffic and works** shows an aggregate citywide mobility outlook (smooth / moderate / heavy flow plus +15 / +30 / +60 min speed estimates), lists the six slowest highlighted segments from the last 15 minutes of bus GPS probes, operator notices on routes observed locally and rider warnings, and Tramvia 3.2.1 construction sites. Selecting a slow area shows its median speed, sample count, nearby webcams, and an experimental +15 / +30 / +60 minute bus speed estimate blending current speed with hourly route profiles (shown as `—` when data is insufficient). Each horizon requires at least two observations per directional cell and an hourly profile for every sampled route. Coverage counts contributing cells out of all observed cells. Notices expire after 15 minutes without a successful refresh. A diversion on a local route may affect a distant segment.
- **Smart favorite-line alerts** (toggleable in the `☆` Favorites panel) work while the app is open and use a 15-minute cooldown per direction and event type when a saved line hits ≥ 6 min delay, an operator disruption/diversion, or possible bus bunching. The Favorites panel lists recent alerts, including simultaneous events.
- **Universities, Academies & High Schools** (searchable in the search bar or via `•••` → *Universities & Schools*, hidden on the map until selected): covers UniFi campuses, independent academies (Accademia, Conservatorio, ISIA, Polimoda, IED, EUI, NYU, Syracuse, LdM, FUA), and Florence high schools. Selecting a campus shows a 5-minute walking radius (~400 m), live traffic/weather verdict, nearby stops, active lines, direct station connections, and nearby bike-sharing bays.
- **Bikes & cycle lanes** (`•••` → *Bikes & cycle lanes*): displays the 172 official Comune di Firenze bike-sharing parking bays and municipal cycle lanes (`CC BY 4.0`). Tapping any bay highlights its 10-minute cycling reach (~2 km) and reachable stations, universities, and schools.
- **Parking** uses [Comune di Firenze and Firenze Parcheggi](https://dati.toscana.it/dataset/dati-in-tempo-reale-sui-posti-liberi-nei-parcheggi-di-firenze-posti-liberi) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The server checks every two minutes. The app shows local update times and withholds counts older than 15 minutes, invalid readings and counts above the listed capacity. Tap a facility for nearby stops.
- **City pulse** displays [Open-Meteo](https://open-meteo.com/) conditions and a rolling accuracy check. On each bus poll, the server samples estimates with GPS anchors at least a minute old. When a newer fix arrives it compares the last estimate from at most 20 seconds before that fix against its raw coordinates. The baseline holds the previous route-matched position. Rider-calibrated positions are excluded. These checks cover matched observations only and do not measure arrival-time accuracy.
- **GPS accuracy** in Explore filters by public line and three-hour interval in Europe/Rome at prediction time. The detail view uses up to 100,000 matches from the last seven days. Each selection needs 30 observations across three or more check batches before showing medians, P90 and closer/tied/farther counts. This is a display threshold, not a statistical significance test. The City pulse overview still uses the latest 5,000 matches and a minimum of 100.
- Outside the long-leg trial, for each estimate where Kalman replaced the ordinary fallback, the server retains that fallback temporarily and scores both positions against the same later raw GPS fix. This measures the effect of that substitution only. Stop-based predictions are excluded from this comparison. Errors are rounded to metres before counting ties. The Kalman comparison is diagnostic only.
- **Long legs without live predictions** compare the current fallback (including a held GPS fix) against travel from the same fix at scheduled speed, capped at the next stop. Consecutive stops must be at least 2 km apart, match the route within 100 m and imply 4–32 m/s. The trial uses fixes aged 60–600 seconds on the matching service date. It applies the motion selection criteria per line across all hours and also rejects increases in errors over 1 km. The trial has its own comparison group, separate from motion and Kalman. Historical errors cannot be replayed as trial matches.
- **Departures and long legs** use the scheduled first departure from the regional stop timetable, preferring an explicit live departure. A hold requires the matching trip date and path, a fix within 80 m of the origin and at most 100 m along the route, and a departure within an hour after that fix. A skipped origin or a newer rider sighting bypasses the hold. Movement starts from the departure time. The GPS age still refers to the original observation.
- For interpolation intervals of at least 2 km along the route, travel from either endpoint is bounded by 35 m/s, the existing plausibility limit. The vehicle card flags these intervals and omits the generic historical accuracy estimate. GPS accuracy reports counts over 1 km separately for newly tagged long legs and origin holds. Older observations have no leg classification. These categories describe how the estimate was made and do not identify the cause of an error.
- **Stops and motion** compares two stop-based estimates against the same later GPS observation. The trial honors departures from stops within 30 m of a GPS fix taken during a dwell, adjusts acceleration and braking, and discounts expected signal waits when the scheduled interval is tight. Signal waits are estimates from mapped intersections. Traffic light phases are unknown.
- For each named line and three-hour local time interval the server chooses the trial for eligible stop predictions with GPS age of at least 60 seconds only after 30 paired observations and five refreshes. Median error must fall by both 5 m and 10%, wins must exceed losses, P90 must not rise, and the median paired error difference over the latest two refreshes must be nonpositive. The same tests control fallback. These are selection heuristics. Measure actual map performance on subsequent observations. The 100 m indicator counts displayed estimates within that distance of the raw GPS fix among all matches with breakdown metadata.
- `CACHE_DIR/prediction-errors.json` stores check time, map error, held-position error, public line, time slot and optional no-filter error. Paired stop comparisons append original error, trial error and a flag for the displayed choice. A trailing long or origin tag identifies eligible observations. Older three-field records still contribute to City pulse. They are excluded from the breakdown. Neither raw positions nor trip or vehicle identifiers are stored in this file. `/api/accuracy` serves grouped statistics only.

## Prediction, rendering and local storage

- GPS intervals entirely within one 500 m route section can contribute to a rolling speed estimate for that shape, three-hour Florence time band and weekday/weekend group. Long jumps across sections are excluded. Stop dwell uses paired observed arrival and departure events. The app waits for five samples before using either estimate. Dwell fills missing departures only. Stored aggregates in `CACHE_DIR/travel-memory.json` expire after 60 days. These heuristics still need a multi-day accuracy evaluation.
- The proximity flag identifies buses on the same path, line and destination, within 250 m along the route and forecast at the same next stop within 60 seconds. This can also occur on intentionally frequent service.
- City pulse reports the median, 90th percentile and recent batches of GPS errors. Peretola wind and visibility come from [NOAA Aviation Weather Center](https://aviationweather.gov/data/api/) observation LIRQ. The app hides readings older than 90 minutes. City weather effects use the Florence Open-Meteo feed separately.
- **Citywide buildings** use OpenFreeMap building outlines, interior rings and render heights. The same muted finish is used throughout the city. Roof pitch, chimneys, paving, plaster, shutters and window lighting are procedural illustrations. Their positions and appearance are not surveyed. Close views prioritise the nearest buildings and leave the original extrusions in place as a fallback. Satellite mode and battery saver hide the extra geometry.
- The Franchi model shows the historic stadium, including the cantilever, Maratona tower and spiral stairs. See [FAI](https://fondoambiente.it/luoghi/stadio-artemio-franchi). The December 2026 model adds a separate stepped Fiesole stand in front of the old curve, a panelled canopy and an unfinished steel return towards the Maratona tower. See [the municipal plans](https://www.comune.firenze.it/riscossioneonline/system/files/2024-11/Presentazione%20Stadio_2.pdf#page=25) and [7 December photographs](https://www.corrieredellosport.it/foto/calcio/serie-a/fiorentina/2026/12/07-153128478/fiorentina_lo_stadio_franchi_sta_prendendo_forma_tutte_le_immagini). Row count, dimensions and cladding limits are illustrative. The stadium card offers a cutaway view from the Ferrovia end. Update the model and stadium card together when new [construction reports](https://www.lanazione.it/firenze/cronaca/franchi-sprint-lavori-saggi-1a5bc6b1) confirm a change.
- The district worker handles grouped polygons individually. In the Florence z14 tiles, a buffered copy can have a clipped outline and a different longest wall. Keep the larger matching footprint across tile boundaries before generating roofs. Check via degli Speziali at zoom 18 and run `node --test test/district.test.js` after changing tile handling.
- Street-level detail starts at zoom 17. Battery saver uses simplified vehicles, a lower redraw rate, and disables weather effects. Reduced-motion settings suppress continuous weather and vehicle animation.
- Persist `CACHE_DIR` across deployments to retain history. Use a single server process per cache directory. Replay stores positions, mode, line, operator, heading and delay. It excludes vehicle IDs, reports and crowd-calibrated vehicles.

## How each vehicle is placed

| | Source | On the map |
|---|---|---|
| Buses | Regione Toscana open data fused with BusOne Toscana live mirror (every 15 s) + FlixBus GPS (every 30 s) | Takes the freshest GPS fix across both feeds, then predicts along the street shape using `trip-updates`, a 1D route-space Kalman filter, real OSM traffic lights, upstream jam shockwaves, live weather, and crowd sightings |
| Trains | BusOne: timetable plus live delay, every 30 s | Estimated, with real delay, damped delay-trend physics across observed stops, and mode-aware acceleration/braking. Not GPS |
| Trams | GEST timetable, Regione Toscana open data + optional rider sightings | Estimated from the timetable with realistic stop dwell, live-calibrated from on-board or stop-level sightings with single-rail headway coupling to trailing trams |

Known limits of the feeds, measured on 23 December 2026:

- The bus feed publishes new positions only every 3 to 6 minutes, so a GPS point can be 8 minutes old. Checked against the next real GPS point, the 33-minute sample in `accuracy.json` had a median error of 244 m and a 90th percentile error of 1,267 m.
- The bus feed gives no vehicle numbers. A bus is recognised by its trip and date.
- BusOne adds "provisional" dates to the train timetables, which duplicate trains. The app uses the operators' original calendars, included in the same file.
- The GEST timetable ends on 30 December 2026. The app checks the regional catalogue every three hours, hourly during the final week, and warns riders three days before expiry. A custom TRAM_GTFS URL takes precedence. A replacement needs service today and must preserve existing coverage over the coming week. Future-only files are retried on later checks. When it runs out, the app says so and shows no trams.
- BusOne states that its Trenitalia delays come from ViaggiaTreno observations.

If live delays stop for 5 minutes, trains fall back to the timetable and the app says so.

## Put it online

The server is 100% standard Node.js + Docker with zero vendor lock-in. Give it **2 GB of RAM** (~600 MB baseline + ~600 MB spike for ~10 s while reading the bus GTFS) and mount a persistent disk at `/app/data` so timetables, punctuality replay history, and `community.sqlite` survive restarts.

### Option A: Render (1-click Blueprint from GitHub)

This repository includes [`render.yaml`](render.yaml) preconfigured for Frankfurt (EU), 2 GB RAM (`standard` plan), a persistent `/app/data` disk, `/health` checks, `TRUST_PROXY=1`, and an auto-generated `COMMUNITY_SECRET`.

1. On [Render](https://dashboard.render.com), click **New → Blueprint** and connect `giulino/citta-dal-vivo` (or your fork).
2. Add your custom domain (e.g. `cittadalvivo.it` / `www.cittadalvivo.it`) in Render → **Settings → Custom Domains** and point Cloudflare DNS to Render.
3. Verify `/health` and `/api/status`.

### Option B: Self-host on any VPS with Docker Compose (~€4/mo, e.g. Hetzner)

```bash
cp .env.example .env   # set CONTACT and COMMUNITY_SECRET
docker compose up -d --build
```

Put Cloudflare (free tier) or Caddy/Nginx in front for HTTPS and caching.

### Option C: Cloudflare Workers + Containers (optional)

Static assets (`public/`) are served from Cloudflare's edge CDN, while `/api/*` and `/health` route to a singleton Cloudflare Container (`standard-1`, 4 GiB RAM) running `Dockerfile` via [worker.js](worker.js) and [wrangler.jsonc](wrangler.jsonc). Requires the Cloudflare Workers Paid plan.

```bash
npx wrangler login
npx wrangler secret put COMMUNITY_SECRET
npm run deploy
```

> **Persistence note:** Container local disk on Cloudflare Containers is ephemeral across rollouts/restarts. Timetables re-download automatically; durable D1/R2 sync is planned for future releases.

## Before you launch

- Ask BusOne where its Trenitalia live data comes from and confirm that your use is covered. Its terms allow personal and non-profit use, and the original source's licence still applies. If you ever take ads or payments, ask again.
- Keep the credits shown at the bottom right of the map. The licences require them.
- Write a short privacy page. The app stores no names, accounts or free text. IP addresses are kept hashed, in memory, for the time needed to limit spam. The map tiles, fonts and library load from OpenFreeMap, Google Fonts and jsDelivr, which see visitors' IP addresses.
- Warnings are not a way to call for help. The app tells people to call 112.

## Files

`config.js` settings and feed addresses · `gtfs.js` timetables and positions · `feeds.js` downloads · `prepare-bus.js` reads the large bus timetable · `reports.js` warnings · `server.js` web server · `public/` the map

### Checking rendering changes

Count MapLibre render events on a settled camera with the same visible fleet and viewport. In the December 2026 mobile Chrome check, continuous label placement kept rendering frames even between explicit redraws. Setting the map's fadeDuration to zero let the redraw limits take effect. Check actual device power usage separately.

### Public trees

[Alberi, Comune di Firenze, Direzione Ambiente](https://opendata.comune.fi.it/page_dataset_show?id=42cd1073-521f-4040-9491-e993d03663a4)
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), snapshot 2026-12-24.
Download [municipal GeoJSON](https://datigis.comune.fi.it/json/alberi_pubblici.json)
and run `node make-trees.js alberi_pubblici.json` to refresh the derived coordinates.
At 0.00001 degree precision 82,269 records yield 81,885 distinct positions.
Species and circumference inform illustrative shapes and sizes, with default sizes
for 4,103 points. The 3D view shows up to 420 nearby trees at zoom 15.5 and above.

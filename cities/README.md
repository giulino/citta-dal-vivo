# Cities in Città dal Vivo

Each city lives in its own folder under `cities/<slug>/city.json`, where `<slug>` is lowercase ASCII (`^[a-z0-9][a-z0-9-]{0,39}$`).

- **Official flagship city:** [`cities/firenze/city.json`](firenze/city.json) (default when `CITY` is unset).
- **Starter template:** [`cities/_template/city.json`](_template/city.json).

## How to add a new city

1. Copy `cities/_template/` to `cities/<your-city>/`.
2. Fill in `id`, `name`, `title`, `timezone`, `bbox` (`[west, south, east, north]`), `map.center`, `stations`, `landmarks`, and your open-data GTFS / GTFS-Realtime feed URLs under `feeds`.
3. Keep optional Florence-specific layers (`monuments3d`, `trees3d`, `parking`, `roadworks`, `bikes`, `webcams`, `campuses`) set to `false` unless you supply matching local open data.
4. List every data provider and licence under `attributions`.
5. Test locally:
   ```bash
   CITY=your-city npm test
   CITY=your-city npm start
   ```
6. Open a Pull Request using the **New City** issue/PR template! See [CONTRIBUTING.md](../CONTRIBUTING.md) and [GOVERNANCE.md](../GOVERNANCE.md).

## API

The running server exposes the active city's public metadata (without private/internal URLs) at `GET /api/city-config`.

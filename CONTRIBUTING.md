# Contributing to Città dal Vivo

Thank you for helping make open urban mobility maps better!

## Quick start

Requirements: **Node.js 22.13+** (Node 24 LTS recommended).

```bash
npm install
npm test
npm start
```

Open `http://localhost:3000`. The first run downloads the regional GTFS timetables into `data/cache` (reused for 12 hours).

## Guidelines

- **Run `npm test` before opening a PR.** Every bug fix or new rule should include a test covering both the main path and the refusal/edge-case path.
- **Keep test caches isolated:** use `fixture-config.js` and temporary directories so tests never touch a running server's `data/cache`.
- **Keep attributions intact:** open-data licences require visible attribution on the map and in `/privacy`.
- **Privacy first:** never log raw visitor IPs, personal names, or EXIF metadata.
- **Mobile & desktop:** test UI changes on both phone (`390×844`) and desktop viewports.

## Roadmap

Florence (`cittadalvivo.it`) is the first city live. Next milestones will generalize city configs, feeds, and landmarks so anyone can spin up a live 3D map for their own city.

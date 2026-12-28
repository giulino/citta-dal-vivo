# Contributing to Città dal Vivo

Thank you for helping grow **Città dal Vivo** — an open-source live 3D civic map for public transit and urban life!

Before contributing, please read our [Code of Conduct](CODE_OF_CONDUCT.md) and [Governance](GOVERNANCE.md).

## Ways to Contribute

1. **Report bugs or feed issues:** use the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.yml) template.
2. **Propose features or extensions:** use the [Feature Request](.github/ISSUE_TEMPLATE/feature_request.yml) template.
3. **Add a new city:** follow [`cities/README.md`](cities/README.md) and open a [New City](.github/ISSUE_TEMPLATE/new_city.yml) issue or PR.
4. **Improve core engine, 3D rendering, mobile UX, or docs:** open a Pull Request against `main`.

## Local Development Setup

Requirements: **Node.js 22.13+** (Node 24 LTS recommended, uses built-in `node:sqlite`).

```bash
git clone https://github.com/giulino/citta-dal-vivo.git
cd citta-dal-vivo
npm install
npm test
npm start
```

Open `http://localhost:3000` (health check at `/health`, privacy page at `/privacy`, active city metadata at `/api/city-config`).

To run with a custom city configuration:
```bash
CITY=your-city npm start
```

## Engineering & Review Standards

To keep the official codebase fast, reliable, and easy to fork/extend:

- **Tests are required:** run `npm test` before pushing. Every bug fix or validation rule should include a test that fails before the fix and covers both the main path and refusal/error paths.
- **Isolate test state:** always use `fixture-config.js` and temporary directories (`mkdtempSync`) so tests never touch a running server's `data/cache`.
- **Keep dependencies minimal and vendor-neutral:** avoid introducing proprietary lock-in or heavy frameworks when standard Node.js / Web APIs do the job cleanly.
- **Respect privacy & security:** never log raw visitor IPs, personal names, or secrets; validate and fail closed on untrusted input (see [SECURITY.md](SECURITY.md)).
- **Preserve open-data attributions:** open licences (ODbL, CC BY, CC BY 4.0) require visible attribution on the map and in `/privacy`.
- **Verify mobile & desktop:** check UI changes on phone screens (`390×844` / `360×740`) as well as desktop (`1440×900`).

## Pull Request Process

1. Fork the repository and create a focused branch from `main` (e.g. `fix/stop-board-midnight` or `city/bologna`).
2. Keep commits clean and descriptive.
3. Fill out the [Pull Request template](.github/PULL_REQUEST_TEMPLATE.md).
4. Ensure GitHub Actions CI (`npm test` + city config validation + Docker build) is green.
5. Maintainer (`@giulino`) will review and merge.

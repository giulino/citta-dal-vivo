# Governance — Città dal Vivo

## Official Project & Upstream

**Città dal Vivo** (`https://github.com/giulino/citta-dal-vivo`) and its live deployment at **[cittadalvivo.it](https://cittadalvivo.it)** are the **official upstream version** of this project, created and maintained by **Giulio Mannini (`@giulino`)**.

Our goal is to keep the core engine open, lightweight, vendor-neutral, and free for everyone — while enabling cities, civic groups, developers, and researchers to build anything on top of this concept.

## Building on Top of Città dal Vivo (Forks, Cities & Extensions)

The source code is released under the **[MIT License](LICENSE)**. Anyone is welcome to:

- Run an instance for their own city or transit network;
- Build plugins, new data layers, analytics tools, mobile wrappers, or custom apps on top of the codebase;
- Contribute new cities (`cities/<slug>/`) or core improvements back to this official repository.

### Name, Brand & Attribution Rules

To keep things clear for citizens and contributors:

1. **Official identity:** The name **"Città dal Vivo"** and the domain **`cittadalvivo.it`** identify the official upstream project maintained by `@giulino`.
2. **Forks and derivative deployments:** You are free to fork, modify, and deploy the software anywhere under the MIT License. Please give your independent deployment its own distinct name and domain, and do not present it as an official `cittadalvivo.it` service without written permission.
3. **Credit:** Please keep the MIT copyright notice (`LICENSE`) and all open-data provider attributions intact. Saying *"Powered by Città dal Vivo"* or *"Based on Città dal Vivo"* with a link to `https://github.com/giulino/citta-dal-vivo` is encouraged and appreciated.
4. **Data licences:** Every deployment is responsible for respecting the licences and terms of its transit, map, weather, and municipal open-data providers (for example, non-profit terms on third-party mirrors).

## Project Roles

- **Project Maintainer (`@giulino`):** Sets overall roadmap, reviews and merges Pull Requests, manages releases and the official `cittadalvivo.it` deployment, and enforces the [Code of Conduct](CODE_OF_CONDUCT.md).
- **City Maintainers:** Community contributors who maintain a city configuration under `cities/<slug>/` (keeping feeds healthy, testing timetable renewals, and verifying local attributions).
- **Contributors:** Anyone opening issues, improving docs, fixing bugs, adding tests, or submitting Pull Requests.

## Decision-Making Process

1. **Bug fixes & small improvements:** Open a Pull Request directly with tests (see [CONTRIBUTING.md](CONTRIBUTING.md)).
2. **New cities:** Open a **New City** issue or PR adding `cities/<slug>/city.json` with verified open-data sources and licences.
3. **Architectural changes & major features:** Open a Feature Request / RFC issue first to align on design, performance, privacy, and zero vendor lock-in before writing large changes.
4. **Final review:** All changes merged into `main` require passing CI (`npm test` + Docker build) and maintainer approval.

<div align="center">
  <img src="assets/readme-banner.svg" alt="HEILOS Emergency Resource Coordinator" width="100%" />
</div>

# HEILOS Emergency Resource Coordinator

**An offline-first community resource planning and coordination application.**

HEILOS helps community organisations and volunteer groups record available supplies, register requests, review transparent allocation proposals, coordinate volunteers, and export local reports. It is a planning and decision-support tool. It is **not** an emergency dispatch system, an official response platform, or a replacement for emergency services.

| Project | Detail |
|---|---|
| Developer identity | K. Anirudh |
| Application | React + TypeScript + Python |
| Persistence | Browser IndexedDB; local JSON backup and CSV extracts |
| Python runtime | Python 3.10+; standard library only |
| Network dependency | None at runtime beyond localhost between the browser and local Python service |
| Default binding | `127.0.0.1:8765` |

## What is included

- **Resource inventory:** create, edit, remove, search and filter resource records; track categories, quantities, condition, status, area, custodian and optional manually supplied coordinates.
- **Request tracking:** record need, category, quantity, priority, contact, area and optional coordinates; track status and a timestamped request history.
- **Allocation planner:** a deterministic Python engine that ranks active requests, proposes exact-category matches, prefers the same area and nearby resources when valid coordinates exist, supports partial allocations, and returns a reason for each line. The operator must review and confirm the proposal.
- **Volunteer coordination:** record availability and skills, create tasks, view workload and apply skill-aware task assignment suggestions.
- **Coordination checks:** detect likely duplicate requests for manual review, summarise usable stock and calculate fulfilment.
- **Analytics:** live dashboard cards, inventory category bars, area summaries and recent changes, all derived from current local records.
- **Reports and portability:** print-friendly report screens, CSV extracts, full JSON backup and validated JSON restoration.
- **Demo mode:** fictional records load automatically into a first-run workspace. Demo data can be reloaded or the workspace can be reset.
- **Offline application shell:** a service worker caches the built UI and same-origin assets. User data remains in IndexedDB; the local Python process is still required for algorithm endpoints.

## Screens

The interface includes Overview, Resources, Requests, Allocation Planner, Volunteers, and Reports & Data. It supports responsive layouts, light/dark themes, empty and error states, local-save status, and a local Python engine connection indicator.

> **Safety note:** An allocation score is a transparent prioritisation aid, not a statement of actual need, medical suitability, safety, or real-world optimality. Verify the request, stock, condition, expiry, transport constraints and official instructions before confirming any action. Do not use this application to delay contacting emergency services.

## Quick start

### Prerequisites

- Python 3.10 or newer.
- Node.js 20 or newer and npm.
- A modern browser with IndexedDB and service-worker support.

### 1. Install frontend dependencies and build

```bash
cd frontend
npm install
npm run build
cd ..
```

The npm dependencies are used to compile the React/TypeScript frontend. No external APIs, API keys, hosted database, or third-party authentication are needed. The first dependency installation requires access to the npm package registry; the built application itself does not call external services.

### 2. Start the local Python service

From the repository root:

```bash
python -m backend.server
```

Open **http://127.0.0.1:8765**. Keep the terminal running while using the application. The Python service binds to loopback by default and serves the production frontend from `frontend/dist`.

### Windows shortcut scripts

- Run `build-heilos.bat` once to install frontend dependencies and compile the production UI.
- Run `start-heilos.bat` to launch the local Python service at `http://127.0.0.1:8765`.

### Development mode

Start the Python service in one terminal:

```bash
python -m backend.server
```

In a second terminal:

```bash
cd frontend
npm run dev
```

Open **http://127.0.0.1:5173**. Vite proxies `/api` requests to the local Python service.

### Optional local configuration

```bash
# Change the local port (default 8765)
HEILOS_PORT=9000 python -m backend.server

# Enable request logging
HEILOS_LOG=1 python -m backend.server
```

If you change the Python port while using Vite development mode, update `server.proxy` in `frontend/vite.config.ts` to match. By default HEILOS refuses non-loopback binding. Exposing it to a LAN requires an explicit `HEILOS_ALLOW_LAN=1`; do so only on a trusted network.

## First use

1. On first launch, the application opens a fictional demonstration workspace stored in the browser's IndexedDB.
2. Explore inventory, requests and volunteers. Use the search box and local filters to find records.
3. Open **Allocation Planner** and choose **Generate proposal**. Inspect every suggested line and its reason.
4. Tune ranking weights and area/distance preferences under **Reports & data → Ranking preferences** if your organisation has a documented policy. Confirm only after independently verifying the real quantities and situation. Confirmation updates the local inventory, request status and allocation history.
5. Use **Run checks** to review possible duplicate requests and skill-matched task suggestions. Apply task assignments only after review.
6. Open **Reports & data** to export JSON/CSV or print a summary. Use **Reload demo dataset** to replace the workspace with the example dataset, or **Reset workspace** to clear it.

All sample names, locations, inventory counts and requests are fictional demonstration records. Replace them with verified local information before any operational use.

## Allocation algorithms

See [docs/ALGORITHMS.md](docs/ALGORITHMS.md) for formulas, matching rules, assumptions, complexity and limitations. The central approach is intentionally deterministic and inspectable:

1. **Priority score:** declared priority base + capped waiting-time bonus + unmet-need bonus.
2. **Resource eligibility:** active/partial availability, usable condition, positive available quantity, and not past a known expiry date.
3. **Matching:** exact category only; same-area stock first; then shortest distance when both records have valid manual coordinates; then good condition and stable resource ID.
4. **Quantity safety:** decrement a planning-only balance per resource and never allocate more than the remaining quantity on a request or resource.
5. **Volunteer balancing:** exact required-skill coverage with a workload penalty and stable tie-breaks; unavailable and over-capacity volunteers are excluded.
6. **Duplicate review:** category, compatible location, description similarity and comparable quantity are combined into a candidate score. No duplicate is automatically merged or deleted.

The algorithm is a transparent greedy heuristic. It does not guarantee globally optimal outcomes and does not model travel time, road access, perishability logistics beyond optional expiry, changing field conditions, clinical rules, fairness policy, or official command structures.

## Architecture

![HEILOS architecture](docs/architecture.svg)

- `frontend/src/` — React/TypeScript UI, browser-side validation, IndexedDB wrapper, export/import and API client.
- `frontend/public/` — app manifest, offline service worker and original SVG mark.
- `backend/allocator.py` — pure Python allocation, duplicate, workload, distance and analytics functions.
- `backend/server.py` — standard-library localhost HTTP service with bounded JSON bodies and narrow endpoints.
- `docs/` — architecture, algorithm notes, validation and testing documentation.
- `assets/` — original banner artwork.

### Why no Rust/WASM module?

Rust was considered for a performance-sensitive core, but the supported local workload (up to 5,000 records per analysis request) is modest. The matching engine is dominated by data validation, categorical matching and sorting rather than heavy numerical computation. Introducing a Rust toolchain, compiled artefact and Python/WASM boundary would add build and maintenance risk without a demonstrated performance benefit. Python remains the authoritative implementation; benchmark with representative datasets before adding a compiled module.

### Data storage

The browser stores one versioned application snapshot in IndexedDB. The Python service is stateless: it receives a bounded JSON payload, calculates a result and returns it. It does not write a server-side database or persist user records. Use JSON backups for migration and protection against browser storage loss. CSV files are for analysis/export and are not used as a restore format.

## Testing

### Python

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q backend/tests
```

### Frontend

```bash
cd frontend
npm install
npm test
npm run build
```

Python tests cover priority scoring, deterministic allocation, partial fulfilment, overdraw prevention, eligibility filters, duplicate detection, category availability, workload balancing, Haversine distance, efficiency and HTTP endpoint behaviour. Frontend tests cover local backup validation, CSV quoting and formatting helpers.

Do not describe a test as passing unless it has been run in the current environment. CI is configured to run the Python suite, frontend tests and frontend production build on pushes and pull requests.

## API contract

The local service exposes:

- `GET /api/health` — local engine health/version.
- `POST /api/allocate` — `{ "resources": [...], "requests": [...] }`.
- `POST /api/analyse` — resources, requests, volunteers and tasks for duplicate, availability, efficiency and workload checks.
- `POST /api/distance` — four manually supplied coordinates (`lat1`, `lon1`, `lat2`, `lon2`).

The service is intended for localhost use. It enforces a 2 MB JSON request-body limit, validates record arrays, disables caching on API responses, does not echo stack traces, and does not implement remote authentication because it is not designed to be exposed publicly.

## Privacy and security notes

- Do not store medical records, identity documents, passwords or sensitive personal details in HEILOS.
- Backups contain all workspace data in readable JSON. Protect them accordingly.
- Browser storage may be cleared by the user, browser policy or device cleanup tools. Export backups regularly.
- The default server bind is loopback (`127.0.0.1`). Do not expose the service directly to the public internet.
- The application does not perform external geocoding or map lookup. Coordinates are used only when entered by an operator and validated.
- The software has not been certified for emergency, medical, governmental or safety-critical deployment. Conduct operational, security and human-factors review before any real-world use.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [docs/TESTING.md](docs/TESTING.md).

## License

MIT. See [LICENSE](LICENSE).

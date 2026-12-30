# SyncProof

SyncProof is a local, deterministic order-reliability lab. It compares two fictional storefront clients against one local HTTP server under intermittent connectivity and ambiguous responses.

## Quickstart

Requirements: Node.js 20+; Chromium is needed for the browser suite (default executable `/usr/bin/chromium`).

```sh
npm install
npm start
```

The server binds to `127.0.0.1:3000` by default. Open `http://localhost:3000`. To accept connections on other interfaces, explicitly set `HOST=0.0.0.0 npm start`. Static paths are checked using normalized and real paths before files are served. Pick a fault and run either client or compare both. The demo does not contact a payment processor or external service. All order data and faults remain on the local server.

Run checks:

```sh
npm test
npm run test:browser
npm run demo
```

`npm test` starts an isolated local server and runs seven API and containment tests. `npm run test:browser` launches Chromium with Playwright (with the server already running), traverses all eight scenarios, checks server mutation counts, performs an actual page reload across an IndexedDB outbox entry, and saves `artifacts/syncproof-demo.png`. `npm run demo` starts its own local server when needed, runs the same browser demo, and updates `artifacts/results.json`.

## CLI and API

- `npm start` starts the local server on loopback only (override the port with `PORT=3001 npm start`). `HOST=0.0.0.0 npm start` explicitly exposes it on other interfaces.
- `GET /api/state` returns scenario definitions, server order records, and an event log.
- `POST /api/reset` clears the in-memory server ledger.
- `POST /api/order` accepts JSON `{ "client": "naive|resilient", "scenario": "...", "idempotencyKey": "...", "replayIndex": 0, "conflict": false }`.
- `node test/browser.js` runs the end-to-end suite directly (requires `npm start` in another terminal).
- `npm run demo` starts the local server if needed, runs Chromium, and updates the screenshot and result report.

## Fault matrix

| Scenario | Injected behavior | What it exposes |
| --- | --- | --- |
| Offline before send | No request can be sent | Durable client-side intent vs dropped intent |
| Timeout before commit | 504 before any mutation | Retryable pre-commit failure |
| Timeout after commit | Commit, then 504 | Lost acknowledgement ambiguity |
| 503 before commit | 503 before mutation | Transient server failure |
| 503 after commit | Commit, then 503 | HTTP error can follow a durable write |
| Business conflict | 409, no commit | Idempotency is not conflict resolution |
| Double replay | First commit's response lost; replay | Stable key suppresses duplicate mutation |
| Reload recovery | Outbox entry survives browser reload | IndexedDB persistence boundary |

The resilient client stores an intent in IndexedDB before delivery and reuses its key while retrying. The endpoint stores keys in an in-memory map next to the in-memory order ledger. The naive client drops offline requests and retries ambiguous post-commit failures without a key. The network faults are deterministic server-side responses, not packet loss or a full network emulator.

## Scope and interpretation

This is a teaching benchmark, not a production commerce stack. The server ledger and idempotency map reset on restart; there is no database transaction spanning those structures, key expiration policy, multi-region replication, authentication, inventory reservation, or payment integration. A local idempotency key can prevent duplicate effects only inside its endpoint's defined scope and retention window. This lab does not establish universal exactly-once delivery. Browser Background Sync is not used; the user-triggered replay path is explicit and works while the page is open.

The implementation follows the offline-first distinction between local persistence and opportunistic background work described by [MDN's offline and background operation guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation). Playwright's isolated browser context is used for reproducible browser state and the documented context lifecycle ([BrowserContext API](https://playwright.dev/docs/api/class-browsercontext)).

## Licensing and fixtures

Original SyncProof code is MIT licensed (see `LICENSE`). `fixtures/README.md` separately records the fixture provenance and CC0 dedication. The generated demo screenshot is an artifact of this project, not a copied reference image. The interface uses installed system fonts and makes no external asset requests.

## Attribution

- MDN contributors, “Offline and background operation,” MDN Web Docs (documentation link above).
- Playwright contributors, “BrowserContext,” Playwright API (documentation link above).

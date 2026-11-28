# Front end ↔ back end integration

The Angular app talks to the ERP101 API (`erp101-backend`, .NET 10) over REST and one SignalR hub. Nothing is stored in the
browser except the theme and the drafts of open forms.

## Running it

| What | How |
|---|---|
| Back end (API 8080, PostgreSQL, Redis, object store, demo data) | `docker compose up -d --build` in `erp101-backend` |
| Front end | `npm start` → http://localhost:4200. `proxy.conf.json` sends `/api` and `/hubs` (WebSocket) to :8080, so there is no CORS and the refresh cookie works |
| Demo sign-in | `admin@factory.example` / `Admin12345`; `u-pm`, `u-eng`, `u-buyer`, `u-store`, `e-1` … `e-9` `@factory.example` / `Demo12345` |
| Unit tests | `npm test` (Vitest) |
| End-to-end tests | `npm run e2e`: Playwright starts its own throw-away back end (docker compose project `erp101-e2e`, API on :18080, fresh demo data every run; `E2E_REUSE=1` keeps a running one) and the dev server on :4300, so the dev database is never touched. `npm run e2e:browsers` runs Firefox + WebKit over HTTPS through Caddy. `E2E_BASE_URL=https://…` tests an existing deployment |

## How the app is built

```
domain/ports      contracts the app needs (repositories, auth, files, live channel, custom values)
application/state signal stores (RemoteEntityStore) + use cases; talk to ports only
infrastructure/   REST adapters (http/*), the SignalR channel (live/*), bindings (provide-infrastructure.ts)
```

* **Sign-in:** `POST /auth/login` → access token kept in memory; the 7-day renewal cookie is `HttpOnly`. The interceptor adds the
  bearer token, renews once on a 401 (one shared renewal for calls that fail together) and turns every failure into an `ApiError`
  with the server's Arabic message. `/me` gives the permissions the menu and guards use.
* **Stores:** the server owns ids, versions and rules. `add()` waits for the server and returns the saved record. `edit()` /
  `command()` / `drop()` update the screen at once and send the change in order per record, each with the version the previous call
  returned (`If-Match`). A refusal (412 stale, 409, 422, 403 …) reloads the store and shows the server's message.
* **What a user may read** decides what loads: a store the employee has no permission for is left empty instead of asking for a 403.
* **Live updates:** after sign-in the app joins `/hubs/live`. A `changed {entity, id, action}` signal makes the store read that one record
  again (or drop it); replies older than the screen's own save are ignored. After a lost connection everything is read again.
* **Files:** uploads are multipart to `/files`; the bytes go to the S3-compatible store. Lists come from the server; names download with
  the original file name.

## Screens → endpoints → tests

| Part | Screens | Endpoints used | Tests |
|---|---|---|---|
| Sign-in | login, change password, user menu | `auth/login`, `auth/refresh`, `auth/logout`, `me`, `me/password` | `auth.spec` (9), `api.interceptor.spec` (6) |
| People | users, roles & permissions | `departments`, `employees` (+activate, deactivate, reset-password), `roles` (+permissions) | `people.spec` (5) |
| Organization | projects, programs, hierarchy, models & serial units, company | `company`, `programs`, `projects`, `projects/{id}/models`, `models/{id}/units` | `organization.spec` (5) |
| Product tree | explorer, component details, materials, sourcing decision | `projects/{id}/tree`, `nodes/*` (children, decision, materials, suggested code) | `bom.spec` (4) |
| Production | routing editor, make pool, Gantt | `production/pool`, `nodes/{id}/operations`, `operations/*` (progress, completion, qc/pass, qc/reject), `workstations` | `production.spec` (5) |
| Warehouses | dashboard, sites & shelves, cards, movements, supply requests, requisitions | `warehouses` (+shelves), `catalog-options`, `materials` (+locations), `stock/receipts|issues|transfers|movements`, `requisitions` (+status, issue) | `warehouse.spec` (6) |
| Procurement | requests, request detail (10 stages, contacts, quotes, matrix), suppliers | `suppliers`, `purchases` (+stages, contacts, quotes, choose, mcdm, quality) | `procurement.spec` (5) |
| Tasks | manager list, my tasks, chat | `tasks` (+seen, accept, start, progress, complete, return, resend, archived), `tasks/mine`, `tasks/{id}/messages` | `tasks.spec` (6) |
| Custom fields | definitions admin, values on 5 kinds of record | `custom-fields` (+order), `custom-fields/values/{entity}/{id}` | `custom-fields.spec` (3) |
| Files | component drawings, card files, stage documents, receipt documents | `files` (+content) | `files.spec` (3) |
| Live | every open screen | `/hubs/live` | `live.spec` (4) |
| Whole app | all 23 routes as admin; landing screen of every demo role | — | `routes.spec` (6): no console error, no failed call |

Totals: browser tests (Chromium all; Firefox and WebKit run the sign-in, route, live and file specs over HTTPS through Caddy with `npm run e2e:browsers`), 55 unit tests, plus the back end's own suites (190 domain, 12 architecture, 182 integration).

## Where the front end computes instead of asking

The inventory numbers come from the server (one source of truth), through `InventoryReportsStore` (port `InventoryReportsGateway`): `inventory/dashboard` (warehouse dashboard, warehouse page KPIs, alerts), `inventory/reports/critical|expiring|moving|stagnant` (the reports tab, also per warehouse with `warehouseId`), `inventory/supply-suggestions`, `materials/{id}/ledger` (item history and pricing tabs) and `materials/similar` (duplicate check in the card wizard). Open screens read them again about 400 ms after the inventory changes (`InventoryStore.revision`, bumped by saves and by the live events `material`, `stock-movement`, `warehouse`, `requisition`).

Production reports come from the server through `ProductionReportsStore` (port `ProductionReportsGateway`): `hierarchy` (organisation chart; serial numbers of units are still read from the loaded models, the report only counts them per status), `production/schedule` (Gantt; level / component / hide-completed filters stay local) and `production/pool` (make pool; component image, discipline and operation cost per unit stay local). They reload 400 ms after a live event or a local save moves `ReportsRevision`.

Still computed in the browser: the outgoing/incoming forms and the cost simulation on the item card (`previewIssueCost` over the server ledger's batches or the store ledger); the dashboard's count of cards that have stock; the wizard's match by card **code** (the server compares names and notes). A stock count (`stock/adjustments`) is on the outgoing movements screen («تسوية جرد»).

## Known differences and limits

| # | What | Why / what to do |
|---|---|---|
| 1 | **Pictures** are stored on the server (`PUT/GET/DELETE nodes/{id}/image`, png/jpg/webp up to 2 MB, one per component). The screen fetches each once (browser-cached) and shows it as an object URL; a picture picked in the project form goes to the new root | |
| 2 | Editing a material's **unit cost** on the costing screen is a what-if on screen only (labelled «محاكاة — لا تُحفظ», with a «إعادة من الخادم» button) | The server derives cost from the movement history (FIFO / average); there is no "set cost" command |
| 3 | Receiving a **supply request** from the inbound screen closes its last stage on the server, which posts the quantity, price and warehouse **of the request**; so the form shows them read-only for such a receipt | One source of truth for the stock; a manual receipt (no request) uses the typed values |
| 4 | A quality **rejection needs a note** (server rule) | The form asks for it |
| 5 | **Stage 10 (warehouse receipt) cannot be reopened** once received | Server rule: correct stock with a stock movement |
| 6 | Operation inputs are components or operation outputs only (the server knows no «raw material» input); raw materials belong to the component's own materials list or to the operation's consumables | |
| 7 | Expanded/collapsed state of trees (costing, BOM diagram) is kept when data changes under it (nodes that no longer exist are dropped); it resets only when the project or root changes | |
| 8 | A component, card or request loads its **files** when its screen opens, not at start-up | Keeps start-up light |
| 9 | Start-up uses `?view=full` list calls (roles, cards, warehouses, requisitions, purchases, tasks): one request per list, no per-record reads | |

## Deployment

`docker-compose.prod.yml` (back end repo) runs Caddy → API. Caddy serves the built web app from `./web` and forwards `/api`, `/hubs`,
`/health`, `/docs` to the API, so the app and the API share one origin (the refresh cookie is `SameSite=Strict`).

```powershell
.\deploy\deploy.ps1 -Server khattab@192.168.88.198 -Internal -Frontend D:\aboSobhy\erp101\frontend
```

The script builds the front end (`npm ci`, `ng build`), copies the build to the server's `web/` folder and updates the stack.

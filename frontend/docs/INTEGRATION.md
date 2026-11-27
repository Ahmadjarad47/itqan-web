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
| End-to-end tests | `npm run e2e` (Playwright, needs the back end up). `E2E_BASE_URL=https://…` tests a deployment instead of `ng serve` |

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

Totals: 62 browser tests, 25 unit tests, plus the back end's own suites (164 domain, 12 architecture, 165 integration).

## Where the front end computes instead of asking

These screens read the loaded data and compute the numbers themselves (same rules as the server's reports), so the matching report
endpoints are not called: `hierarchy`, `inventory/dashboard`, `inventory/reports/*`, `inventory/supply-suggestions`,
`production/schedule` (the Gantt), `materials/{id}/ledger` (FIFO / average ledger), `materials/similar` (duplicate check in the card
wizard). The server stays the source of the data they read. `stock/adjustments` has no screen yet.

## Known differences and limits

| # | What | Why / what to do |
|---|---|---|
| 1 | **Pictures of projects and components are not saved.** The picker still works on screen; a generated visual is used after a reload | The API has no picture field (the spec sent them to the files part, which stores documents). Add an `image` to the tree and project, or a thumbnail endpoint |
| 2 | Editing a material's **unit cost** on the costing screen is a what-if on screen only | The server derives cost from the movement history (FIFO / average); there is no "set cost" command |
| 3 | Receiving a **supply request** from the inbound screen closes its last stage on the server, which posts the quantity, price and warehouse **of the request**; quantity and cost typed on that form are not used for such a receipt | One source of truth for the stock; a manual receipt (no request) uses the typed values |
| 4 | A quality **rejection needs a note** (server rule) | The form asks for it |
| 5 | **Stage 10 (warehouse receipt) cannot be reopened** once received | Server rule: correct stock with a stock movement |
| 6 | Operation inputs of kind «raw material» are not sent (the server knows components and operations); raw materials belong to the component's own materials list or to the operation's consumables | |
| 7 | Expanded/collapsed state of trees (costing, BOM diagram) resets when data changes under it | UI state derived from data |
| 8 | A component, project or card with **many files** loads its list when its screen opens, not at start-up | Keeps start-up light |

## Deployment

`docker-compose.prod.yml` (back end repo) runs Caddy → API. Caddy serves the built web app from `./web` and forwards `/api`, `/hubs`,
`/health`, `/docs` to the API, so the app and the API share one origin (the refresh cookie is `SameSite=Strict`).

```powershell
.\deploy\deploy.ps1 -Server khattab@192.168.88.198 -Internal -Frontend D:\aboSobhy\erp101\frontend
```

The script builds the front end (`npm ci`, `ng build`), copies the build to the server's `web/` folder and updates the stack.

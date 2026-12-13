# Itqan Web — إتقان: منصة تخطيط التصنيع (Angular 22)

**From product tree to finished product.** Arabic-first, RTL web client for **Itqan**, a manufacturing planning platform.

> **A Raad product, open source.** Itqan is developed for **Raad** and published under the MIT license. Built by [Ahmad Jarad](https://github.com/Ahmadjarad47).
>
> Backend: [`itqan-backend`](https://github.com/Ahmadjarad47/itqan-backend) (.NET 10, Clean Architecture, CQRS). The app lives in [`frontend/`](frontend/).

![Angular 22](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white) ![three.js](https://img.shields.io/badge/3D-three.js-000000?logo=threedotjs&logoColor=white) ![RTL](https://img.shields.io/badge/UI-Arabic%20RTL-2E7D32) ![License: MIT](https://img.shields.io/badge/license-MIT-green)

## The idea

A manufacturer building a complex product has to answer the same questions for thousands of parts: *what is it made of, what does it cost, do we make it or buy it, who supplies it, when is it produced, and is it in stock?* Usually those answers sit in separate spreadsheets that never agree.

**Itqan** (إتقان, "mastery and precision in craft") connects them all through one **product tree (BOM)**.

## Screens

| Stage | What the client does |
|---|---|
| 🌳 **Engineer** | Product-tree explorer with drill-down and an org-chart diagram; drawings, quality files and materials on every part; a **3D CAD viewer** for STEP, IGES, STL and 3MF (three.js + occt-import-js), DXF drawings, draw.io and archive previews. |
| 💰 **Cost** | Live bottom-up cost roll-up through the whole tree. |
| ⚖️ **Decide** | MAKE / BUY decision per part with multi-criteria scoring (MCDM). |
| 🛒 **Buy** | The 10-stage procurement tracker: requests, RFQs, quotes, supplier comparison and awards. |
| 🏭 **Make** | Production routing editor and a filterable Gantt plan. |
| 📦 **Store** | Warehouses, requisitions and stock movements. |
| ✅ **Track** | Manager and employee task views, roles × permissions matrix, admin-defined custom fields, live updates over SignalR. |

## Engineering

- **Angular 22:** standalone components, signals, zoneless change detection, new control flow, `linkedSignal`, View Transitions. TypeScript strict with strict templates. No UI library: SCSS design tokens with light and dark themes.
- **Clean Architecture in the front end:** `domain/` (pure TypeScript rules: BOM tree, cost and progress roll-up, purchase state machine, MCDM) → `application/` (signal stores, use cases) → `infrastructure/` (API adapters behind ports) → `features/`.
- **Tests:** 300+ Vitest unit tests and 77 Playwright end-to-end tests that run against the real backend.

## Run it

```bash
cd frontend
npm install
npm start        # http://localhost:4200, proxies /api and /hubs to the backend
npm test         # unit tests (Vitest)
npm run e2e      # browser tests (Playwright) against the real backend
```

Start the backend first (`docker compose up -d --build` in `itqan-backend`, which seeds demo data). Details are in [frontend/README.md](frontend/README.md).

## License

[MIT](LICENSE)

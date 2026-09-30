# MODULES.md

Maps each of the nine course modules to the specific file and line where its
lesson is used, and points at the evidence that proves it.

| Module | Lesson | File:line | Status |
|---|---|---|---|
| 1 | Event loop / non-blocking | `services/order.service.ts:438-475` — `syncReport` (JS loop, blocks) vs `asyncReport` (aggregation, yields); controller toggle `controllers/order.controller.ts:105-115` | done — proven by `scripts/stall.ts` (see Notes) |
| 2 | HTTP semantics / headers | `middleware/requestLogger.ts` (X-Request-Id, status/duration logging), `middleware/errorHandler.ts` (single error shape), `middleware/conditional.ts` (explicit ETag/304 for `GET /api/orders` with `app.set("etag", false)`), status codes 200/201/204/304/400/401/403/404/409/422/429 across `controllers/*`, `auth.routes.ts` (rate limit) — test: `__tests__/order.routes.test.ts` "conditional polling" | done |
| 3 | Mongoose models, embed vs ref | `models/order.model.ts` (embedded `orderItemSchema`, virtual `total` at 116-120, `statusHistory` audit), `models/menuItem.model.ts` (referenced), price snapshotting at `services/order.service.ts:125-131, 199-205` | done |
| 4 | MVC layering | `routes/` (HTTP shape + guards only) → `controllers/` (destructure body, build `Performer`, no logic) → `services/` (all business rules) → `models/`; see `app.ts:26-28` | done |
| 5 | TypeScript + shared contract | `shared/types.ts` — `AppError` hierarchy (128-165), `CreateOrderBody`/`UpdateOrderItemBody`, `Role`/`OrderStatus`; imported by the backend (strict compile) **and** by the frontend data layer `frontend/src/api/client.js` via JSDoc `@typedef import(...)` — enforced by `npm run typecheck` in the frontend (`frontend/tsconfig.json`, `allowJs` + `checkJs`); `ApiResponse<T>` is the generic, instantiated for every `apiJson` call | done |
| 6 | React composed components | `frontend/src/components/` — `WaiterView` + `MenuGrid` + `DraftOrder` (props down, events up), `KitchenView` + `OrderCard`, `ManagerView` + `OrdersPanel` + `MenuPanel` + `MenuItemRow`; wiring in `App.jsx` | done |
| 7 | Keyed lists, hand-written CSS | `key={item._id}` in `MenuGrid`/`OrderCard`/`OrdersPanel`/`MenuItemRow`; hand-written responsive CSS in `App.css` (breakpoint at 768px), no framework | done |
| 8 | Controlled forms | `AuthContext.jsx`, `Login.jsx`, `Register.jsx` (controlled inputs, validation, busy state); `DraftOrder.jsx` (quantity/notes/table number) | done |
| 9 | Two programs, CORS, data layer | `frontend/src/api/client.js` (token attach → 401 → refresh-once → retry → logout; `apiJsonConditional` for ETag/304), `vite.config.js` proxy `/api → :5000`, CORS origin in `app.ts:20` | done |

## Notes

- **Benchmark — subdocument update strategies** (`scripts/bench.ts`, run with
  `npm run bench`): on an idle local DB over 100 iterations,
  (a) `updateItemHydrate` (load-edit-save) averages **1.32 ms** vs
  (b) `updateItem` (`$` positional) **2.26 ms** — the extra ~0.9 ms buys the
  post-update re-read. The deciding number is the concurrency race: two
  writers editing different lines of one order — (a)'s second whole-document
  `save()` is rejected by Mongoose's versionKey (`VersionError`, the edit is
  dropped, not merged); (b) applies both edits atomically. The routes ship
  only with (b). Full numbers and reasoning in `DESIGN.md` §1.
- **Event-loop evidence** (`scripts/stall.ts`, run with `npm run stall`):
  with 30,000 orders (8 items each), the sync JS loop blocks the event loop
  for ~110 ms of its 2.56 s total, and concurrent `GET /health` probes spike
  p95 1.7 → 23.8 ms (max 2.5 → 24.8 ms) while the report runs; the
  aggregation version never blocks (probes stay at baseline, 1.5 ms p95) and
  finishes in ~146 ms. Live numbers also come straight off
  `GET /api/orders/report?mode=sync|async` (response `durationMs`).
- **bcryptjs in place of native `bcrypt`** (`auth.service.ts:1`,
  `user.model.ts:2`): the brief's baseline lists `bcrypt`, but `bcryptjs` is
  the pure-JS build of the same algorithm with identical cost-factor semantics
  (cost 12 is enforced in `user.model.ts:45`). Chosen because it ships its own
  TypeScript types, removing the need for a separate `@types/bcrypt`
  dependency. No security-relevant difference.
- **Vite in place of Create React App** (`frontend/vite.config.js`): the
  brief's baseline lists CRA, but CRA is deprecated and unmaintained — its own
  maintainers recommend a different framework. Vite serves the same React
  component model, and the one dev-time job CRA did here, proxying `/api` to
  the backend so the browser sees a single origin, is handled by the
  `server.proxy` block. That proxy is also why the refresh cookie stays
  same-site in development (see `DESIGN.md` §2). No application-level
  difference.
- **Rate limiting**: `/api/auth/login` limits 5/15min in production
  (`auth.routes.ts`); under `NODE_ENV=test` it is relaxed to 1000 so the
  shared-loopback suite isn't throttled. The 429 behaviour is proven three
  ways: a dedicated limiter test, and live transcripts in `SECURITY.md` §4
  (wrong-password attempts return 401, 401, then 429) and this session's
  first smoke test over real HTTP.
- **Strict body shape**: `forbidExtraKeys()` (`middleware/validate.ts`)
  rejects unknown body fields on every order write route with 403 — see
  `DESIGN.md` §2 and `SECURITY.md` §3.
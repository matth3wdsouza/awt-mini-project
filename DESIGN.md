# DESIGN.md

This document records every design decision the brief asks to defend.
It is the CO2 / CO4 evidence. Sections are final as shipped; the numbers
quoted were produced by `backend/scripts/bench.ts` and `backend/scripts/stall.ts`.

## 1. Schema

Target models (from brief §2):

- `MenuItem` — referenced and shared (`name`, `category`, `price`, `available`)
- `Order` — `tableNumber`, `status`, embedded `items[]`, `placedAt`, `statusHistory`
- `OrderItem` (embedded) — `menuItem` ref, `nameSnapshot`, `unitPrice`, `quantity`, `notes`

`total` is a **virtual**, never stored.

```
                          ┌─────────────────────────────┐
                          │           Order            │
                          │ ─────────────────────────── │
        User ──createdBy──►│ _id (ObjectId, auto)       │
        (ref)              │ tableNumber    (indexed)   │
                           │ status: placed → preparing │
                           │        → served → paid     │
                           │ placedAt                   │
                           │ statusHistory[]: {status,  │
                           │   at, by}                  │
                           │ ─────────────────────────── │
                           │ items[] (EMBEDDED)         │
   MenuItem ──menuItem────►│   [ OrderItem ... ]        │
   (ref, shared            │   ┌──────────────────────┐ │
   source of truth)        │   │ OrderItem            │ │
                           │   │ _id (line target)    │ │
                           │   │ menuItem   → ref     │ │
                           │   │ nameSnapshot (copy)  │ │
                           │   │ unitPrice   (copy)   │ │
                           │   │ quantity             │ │
                           │   │ notes?               │ │
                           │   └──────────────────────┘ │
                           └─────────────────────────────┘
```

Two relations to the `MenuItem` collection, by design: the **embedded**
`OrderItem` carries `menuItem` (the ref, for joins back to the live menu) plus
`nameSnapshot`/`unitPrice` (the frozen copy). One entry in the menu collection
feeds many orders; one order owns its lines outright (see next sub-section).

### Embed vs reference — justification

The brief mandates both referencing and embedding (requirement #3 / CO4). The
split follows who owns the data and whether it must survive later edits:

- **`MenuItem` is referenced** — `items[].menuItem` stores an ObjectId into the
  shared `MenuItem` collection. The menu is the single source of truth for
  *what exists*: one edit in the menu panel is visible to every order, and
  availability (`available: false`) is read live at order/line-creation time
  (409 when a sold-out item is ordered).
- **`OrderItem` is embedded** — order lines live inside the `Order` document
  because they have no independent existence: they belong to exactly one
  order, are always fetched as a whole (the kitchen board reads the order,
  not the lines), and must **snapshot** price and name at the moment the line
  is created (next section). The embedded array is also what makes the per-line
  `$` positional update a single atomic `updateOne` (see below).

A referenced-only design would force a join on every board render and make
order history lie (today's menu price would rewrite yesterday's bill); an
embedded-only design would duplicate the menu inside every order and orphan
lines when the menu changes. The hybrid is the standard "parent carries a copy
of the child's relevant fields" pattern.

### Price snapshotting

A referenced price is a lie the moment the menu changes: `populate` reads the
price live from the menu collection, so a menu re-price tomorrow would rewrite
what a customer was charged yesterday — including orders already `paid`. That
is exactly the brief's "a paid order's total must not move".

Shipped behaviour: `create()` and `addItem()` copy `nameSnapshot` + `unitPrice`
from the menu into the embedded line **at insert time** (`order.service.ts`
lines 105-112 and 179-185). After that the line is its own record; menu edits
(`menu.service.ts`) cannot reach it. Two supporting rules:

- `menuItem` / `nameSnapshot` are client-immutable on every write route (the
  strict-body guard in §2) — the snapshot is sacred.
- `unitPrice` is editable by managers only (the brief's discount grant), and
  only through the line-edit whitelist — see "Manager discount override" in §2.

`total` is a **virtual** (`order.model.ts:96-100`), recomputed from the snapshot
prices, so it is always consistent with what the order actually shows.

### Subdocument update strategies

Two implementations of the same "edit one line" write, both behind the shared
per-role whitelist `validateItemUpdate` (`order.service.ts:224-250`):

- (a) `updateItemHydrate` — load the order, `doc.items.id(itemId)`, mutate,
  `save()`. Mongoose writes the **whole document** back.
- (b) `updateItem` — **the live path**: one `updateOne` with the `$` positional
  operator (`order.service.ts:302-305`), touching only the edited line's fields.

Benchmark (idle local DB, 100 iterations each on the same order/line,
`npm run bench`):

| strategy | avg | median | p95 | max |
|---|---|---|---|---|
| (a) load-edit-save | 1.32 ms | 1.20 ms | 2.05 ms | 5.02 ms |
| (b) `$` positional | 2.26 ms | 2.04 ms | 3.74 ms | 8.85 ms |

(b)'s extra ~0.9 ms is the `getById` re-read it performs so the response
reflects the post-update document — the price of atomicity.

**Concurrency is the deciding argument.** Two waiters editing *different lines
of the same order* at the same moment:

- (a) both load the same baseline; the second `save()` writes a stale whole
  document back. Mongoose's default optimistic-concurrency guard (`versionKey
  __v`) turns that into a `VersionError`: the second waiter's change is
  **rejected, not merged** (proven deterministically in `scripts/bench.ts`).
  No silent clobber, but the loser's edit is dropped and must be re-read and
  retried — an arbitrary failure under even mild contention. (With optimistic
  locking disabled, the stale whole-document write would silently clobber the
  first waiter's line — strictly worse.)
- (b) each `updateOne` pinpoints its own array element (`items.$`); both edits
  land in any interleaving. There is no read-modify-write to race.

Rule shipped: **only (b) is wired into the routes** (`order.routes.ts:59-67`).
(a) exists as the required benchmark twin — and as the demonstration of why
the positional operator is the correct tool under concurrency.

## 2. Permission matrix

Every endpoint × every role. Cells: **allow** / **deny** / **own** (own-records-only).

| Endpoint | waiter | kitchen | manager |
|---|---|---|---|
| POST `/api/auth/register` | allow (waiter role only) | deny | deny |
| POST `/api/auth/login` | allow | allow | allow |
| POST `/api/auth/refresh` | allow | allow | allow |
| POST `/api/auth/logout` | allow | allow | allow |
| GET `/api/auth/me` | allow | allow | allow |
| PATCH `/api/auth/password` | allow | allow | allow |
| GET `/api/menu` | allow | allow | allow |
| GET `/api/menu/:id` | allow | allow | allow |
| POST `/api/menu` | deny | deny | allow |
| PATCH `/api/menu/:id` | deny | deny | allow |
| DELETE `/api/menu/:id` | deny | deny | allow |
| POST `/api/orders` | allow | deny | allow |
| GET `/api/orders` (`?status=`) | allow | allow | allow |
| GET `/api/orders/:id` | **own** (see IDOR decision) | allow | allow |
| POST `/api/orders/:id/items` | own, only while `placed` | deny | allow |
| PATCH `/api/orders/:id/items/:itemId` | own, only while `placed` | deny | allow |
| DELETE `/api/orders/:id/items/:itemId` | own, only while `placed` | deny | allow |
| PATCH `/api/orders/:id/status` | deny | allow (`placed→preparing→served`) | allow |
| GET `/api/orders/report` | deny | deny | allow |

Route guards (`authenticate` + `authorize`) gate the *route*; the cell-level
rules that vary inside a single endpoint (e.g. status-transition boundaries,
the `own` scope) are enforced in `order.service` via the field whitelist and
the state machine.

### Field whitelist decision

Shipped: **403**, not a silently dropped field. A kitchen token sending
`{"items": [...]}` gets a hard rejection. Reason: silence hides intent and is
indistinguishable from a bug; an explicit 403 is testable, auditable, and
doesn't mislead a client into thinking a write succeeded. Enforced twice,
each at the layer that owns it:

1. **Route shape guard** — `forbidExtraKeys()` (`middleware/validate.ts`)
   rejects *any* body key outside the route's declared whitelist with 403.
   This is what makes the brief's mandated transcript truthful: a kitchen
   token sending `{status: "preparing", items: [...]}` to `PATCH /:id/status`
   gets `403 FORBIDDEN` and the transition is **not** applied (live proof in
   SECURITY.md §3).
2. **Service field whitelist** — `validateItemUpdate()` (`order.service.ts`
   lines 224-250) enforces the *per-role* rules: `unitPrice` is manager-only;
   `menuItem`/`nameSnapshot` are never client-settable. Outside the body
   shape, a waiter's item writes are additionally scoped to their own order
   while `placed` (ownership middleware + service check).

The auth suite asserts each 403; the mandated kitchen-sends-items case is
covered by `order.routes.test.ts` ("rejects extra body fields on status
writes").

### Manager discount override (shipped decision)

`unitPrice` is granted to **managers only, at any order status**
(`order.service.ts:237-239`, 450-451). This is the deliberate supervisor
override the brief's own permission matrix permits ("manager — Everything,
including `paid`, discounts"): a manager may re-price a line to correct a
bill even after the order reached `served`/`paid`. It does **not** weaken
the snapshotting invariant — snapshotting protects an order from menu-price
drift, not from an explicit human override, and the override is scoped to
the one role the brief exempts. Waiters and kitchen can never touch
`unitPrice` (403; transcript in SECURITY.md §3), and nothing else can move
a paid total.

### IDOR decision

Shipped: **allowed for reads across waiters, denied for writes across
waiters.** In a real restaurant every waiter must read any open order to serve
a table their colleague took; write access (items/status) is scoped to the
creating waiter while the order is still `placed`, and to kitchen/manager
thereafter. This is a deliberate "not every cross-user access is a
vulnerability" case, documented here per the brief.

### Token storage decision

Shipped: **access token in memory + refresh token in an httpOnly,
`SameSite=strict` cookie.** Rationale:

- `localStorage` is readable by any XSS payload; a stolen access token is
  usable for 15 minutes from anywhere (CSRF can't reach it, but XSS can).
- The refresh token is the *long-lived* credential, so it must never be
  reachable via `document.cookie` from JS. `httpOnly` blocks exactly that,
  and `SameSite=strict` blocks cross-site request forgery on `/refresh` from
  a foreign origin.
- Because the refresh cookie is not readable by JS, the frontend sends it
  implicitly (same-origin XHR); the API returns a fresh access token in the
  body, which the client keeps in memory and attaches as a bearer header.
- Combined with rotation-on-use and `refreshTokenVersion`, a compromised
  access token is short-lived and stealers cannot swap it for a long session;
  a compromised refresh token is both out of XSS reach and single-use.

## 3. Event-loop / async decision

The end-of-day summary is implemented two ways (`order.service.ts:394-431`),
selected by the controller's `?mode=sync|async` toggle:

- (a) `syncReport` — one `find({})`, then a plain **synchronous JS loop** over
  every order accumulating totals. The loop runs on the server's single JS
  thread and blocks everything else for its duration.
- (b) `asyncReport` — one MongoDB aggregation (`$size`, `$reduce`); the server
  hands the summing to the database and yields.

Measured on 30,000 orders with 8 items each (`npm run stall`):

| | total | where the work runs |
|---|---|---|
| (a) sync JS loop | 2565 ms (2455 ms query + **110 ms blocking loop**) | server's JS thread |
| (b) aggregation | 146 ms | MongoDB |

While (a) runs, the event loop is blocked for the loop's duration. Concurrent
`GET /health` probes (25 per phase) show exactly what that does to the kitchen
board, which polls `GET /api/orders` every 3 s:

| context | p95 | max |
|---|---|---|
| baseline | 1.7 ms | 2.5 ms |
| during (a) sync report | 23.8 ms | 24.8 ms |
| during (b) async report | 1.5 ms | 1.6 ms |

Requests queued during the blocking window wait up to the loop's duration
before they can even start — the board's polls included. (b) leaves the loop
free: probes are indistinguishable from baseline.

Shipped: the API defaults to the aggregation (`mode=async`); the sync twin is
retained specifically to make the Module 1 lesson measurable inside this app
(evidence in `scripts/stall.ts`, summary in `MODULES.md`).

## 4. Auth design

Access token: short-lived JWT carrying `{ sub, role }`, `expiresIn: 15m`.
Refresh token: long-lived (`7d`) httpOnly cookie, **rotated on every use**
(§10.3): each `/refresh` bumps `refreshTokenVersion`, so the presented token
is immediately stale and a new one carrying the incremented version is issued.
No token store is needed — the version number is itself the rotating
credential. A password change also bumps the version, killing every session
issued before it.

Register is waiter-only by design (see matrix); kitchen and manager accounts
are created by `seed.ts`, whose credentials are printed in `README.md`.
Self-registration with a privileged role returns 403 — mass-assignment closed
at the service layer, not the client.

## 5. Threat model (brief pointer)

Full threat write-up (NoSQL injection, mass assignment, IDOR, rate limiting)
lives in `SECURITY.md`, with live `curl` transcripts for the field-level
whitelist, the cross-waiter write guard, the open-read decision, and the
login rate limit.

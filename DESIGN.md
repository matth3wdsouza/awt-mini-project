# DESIGN.md

This document records every design decision the brief asks to defend.
It is the CO2 / CO4 evidence. Sections are filled in as they are decided.

> *Skeleton status:* each section below lists the open questions this project
> must answer, to be written up as implementation proceeds. Section 1 (schema)
> and the permission matrix are due in week 1 per the schedule.

## 1. Schema

Target models (from brief §2):

- `MenuItem` — referenced and shared (`name`, `category`, `price`, `available`)
- `Order` — `tableNumber`, `status`, embedded `items[]`, `placedAt`, `statusHistory`
- `OrderItem` (embedded) — `menuItem` ref, `nameSnapshot`, `unitPrice`, `quantity`, `notes`

`total` is a **virtual**, never stored.

### Embed vs reference — justification (TO WRITE)

The brief mandates both referencing and embedding (requirement #3 / CO4).
Current thinking to defend:

- Menu items are **referenced** because they are shared and centrally managed.
- Order items are **embedded** because they belong to exactly one order, are
  always fetched as a whole, and must snapshot price/name at order time.

### Price snapshotting (TO WRITE)

`unitPrice` is stored on each embedded item at insert time. Why bare `populate`
is the wrong tool here: a populated price is read live from the menu, so a menu
price change would retroactively move a previously paid order's total. Snapshotting
freezes the price the customer was actually charged.

### Subdocument update strategies (TO WRITE — hard core)

Two required implementations:
- (a) `findById`, `doc.items.id(itemId)`, mutate, `save()` — full document rewrite.
- (b) one-shot `updateOne` with the `$` positional operator.

Benchmark both and state which is correct under concurrent requests and why.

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
doesn't mislead a client into thinking a write succeeded. Proof lives in
`SECURITY.md` (curl transcript) and the auth suite's IDOR test.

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

## 3. Event-loop / async decision (TO WRITE — CO1)

End-of-day summary: sync loop vs async pipeline, with timings proving the
blocking version stalls the kitchen board. See `order.service.endOfDayReport`.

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

Full threat write-up (NoSQL injection, mass assignment, rate limiting) lives in
`SECURITY.md`, to be created.

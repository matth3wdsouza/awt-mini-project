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

## 2. Permission matrix (TO WRITE — week 1)

Every endpoint × every role: allow / deny / own-records-only.

| Endpoint | waiter | kitchen | manager |
|---|---|---|---|
| POST /api/orders | ? | ? | ? |
| GET /api/orders | ? | ? | ? |
| … | | | |

This project uses **field-level** authorization: the same order document, with
a different writable field subset per role. The per-role field whitelist lives
in `order.service` (single source of truth) and is applied before the update
reaches the model.

### Field whitelist decision (TO WRITE)

The brief asks whether a kitchen token sending `{"items": [...]}` should get a
403 or a silently dropped field, and why. Decide and document here.

### IDOR decision (TO WRITE)

Whether one waiter reading/modifying another waiter's open order is allowed.
Restaurants may legitimately allow it — document the choice either way.

### Token storage decision (TO WRITE)

`localStorage` vs `httpOnly` cookie — compare XSS / CSRF exposure, state which
is shipped and why.

## 3. Event-loop / async decision (TO WRITE — CO1)

End-of-day summary: sync loop vs async pipeline, with timings proving the
blocking version stalls the kitchen board. See `order.service.endOfDayReport`.

## 4. Auth design (TO WRITE)

Access token: short-lived JWT carrying `{ sub, role }`.
Refresh token: long-lived httpOnly cookie, rotated on use, tying to
`refreshTokenVersion` so a password change kills all sessions.

## 5. Threat model (brief pointer)

Full threat write-up (NoSQL injection, mass assignment, rate limiting) lives in
`SECURITY.md`, to be created.

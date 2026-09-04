# P2 — Restaurant Order & Kitchen Display

**Course:** Advanced Web Technologies (RPSCSOP602) — Capstone Project Brief

> Waiters place orders from a menu; the kitchen advances them through preparation to served on a live board.

| Attribute | Value |
|---|---|
| Hard core | Embedded subdocuments, state machine, live polling |
| Authorization shape | Field-level — same route, different writable fields per role |
| Difficulty | ★★★★☆ (4 of 5) |
| Level | Master's |
| Course outcomes | CO1 – CO5 |
| Estimated effort | 25 – 35 hours |
| Modules exercised | All nine (Node.js through full-stack integration) |

**Pick one. Build it properly. Depth beats breadth.**

---

## Contents

1. [Project Overview and the Hard Core](#1-project-overview-and-the-hard-core)
2. [Data Model](#2-data-model)
3. [API Surface](#3-api-surface)
4. [Frontend Requirements](#4-frontend-requirements)
5. [The Hard Parts](#5-the-hard-parts)
6. [Roles, Authorization and IDOR Targets](#6-roles-authorization-and-idor-targets)
7. [Project-Specific Deliverables](#7-project-specific-deliverables)
8. [What Every Project Must Contain](#8-what-every-project-must-contain)
9. [Repository Layout and the Layering Contract](#9-repository-layout-and-the-layering-contract)
10. [Authentication and Authorization — Mandatory](#10-authentication-and-authorization--mandatory)
11. [Cross-Cutting Deliverables](#11-cross-cutting-deliverables)
12. [Grading Rubric](#12-grading-rubric)
13. [Course Outcome Mapping and Schedule](#13-course-outcome-mapping-and-schedule)

---

## 1. Project Overview and the Hard Core

*Waiters place orders from a menu; the kitchen sees incoming orders on a live board and advances them through preparation to served.*

### 1.1 The hard core: embedded subdocument CRUD, a state machine, live updates

Two screens with different jobs, sharing one dataset. Order items are embedded, not referenced — so you get to do CRUD *inside* a document, which nothing in the course has covered. And the kitchen board must update without a manual refresh, which is where Module 1's event loop stops being theory.

---

## 2. Data Model

| Model | Shape |
|---|---|
| MenuItem | `name`, `category`, `price`, `available` — referenced and shared |
| Order | `tableNumber`, `status` enum `placed → preparing → served → paid`, embedded `items[]`, `placedAt`, timestamps per transition |
| OrderItem (embedded) | `menuItem` ref, `nameSnapshot`, `unitPrice`, `quantity`, `notes` |

`total` is a **virtual**, never a stored field (the Module 3 pattern).

---

## 3. API Surface

| Method | Path | Notes |
|---|---|---|
| CRUD | `/api/menu` | Full |
| POST | `/api/orders` | 201 |
| GET | `/api/orders?status=preparing` | Kitchen board feed |
| POST | `/api/orders/:id/items` | Add a line to an existing order |
| PATCH | `/api/orders/:id/items/:itemId` | Change quantity or notes |
| DELETE | `/api/orders/:id/items/:itemId` | Remove a line |
| PATCH | `/api/orders/:id/status` | Advance the state machine |

---

## 4. Frontend Requirements

Two routes, two very different screens.

**Waiter view:** menu grid, click to add to a draft order, quantity controls, submit.

**Kitchen view:** columns per status, cards moving between them, colour-coded by how long the order has been waiting.

---

## 5. The Hard Parts

**Price snapshotting.** The menu price changes tomorrow; a paid order's total must not move. Store `unitPrice` at insert time and explain in `DESIGN.md` why `populate` alone is the wrong tool here.

**Two ways to update a subdocument.** Implement both — (a) `findById`, mutate `doc.items.id(itemId)`, `save()`; (b) a one-shot `updateOne` with the `$` positional operator. Benchmark them, and state which is correct under concurrent requests and why.

**A real state machine.** Illegal transitions (`paid → preparing`) return 409. The transition table lives in the service layer, in one place, and is the single source of truth.

**Live updates without a refresh.** Poll `GET /api/orders` from the kitchen view with `useEffect + setInterval`, remembering to clear the interval on unmount. Then support conditional requests: the server sends an `ETag` or `Last-Modified` header and returns **304 Not Modified** when nothing has changed.

**Event-loop evidence.** Add an endpoint that generates the end-of-day summary. Implement it once with a synchronous loop over every order and once asynchronously. Show, with timings, that the blocking version makes the kitchen board stop updating — the Module 1 lesson, in your own app.

---

## 6. Roles, Authorization and IDOR Targets

Authorization shape: **field-level**. This is the project's distinctive problem — three roles hit the **same order document**, and each may write a different subset of its fields. Route-level role checks are not enough.

| Role | May write | May NOT |
|---|---|---|
| waiter | Create orders; add / edit / remove items **while `status = placed`** | Change status past `preparing`; touch `unitPrice`; edit the menu |
| kitchen | Advance status `placed → preparing → served` **only** | Add, remove or edit any item; change any price |
| manager | Everything, including `paid`, discounts, and menu CRUD | — |

`PATCH /api/orders/:id` cannot simply be `authorize("kitchen","manager")`. Build a **per-role field whitelist** applied before the update reaches the model, and prove with `curl` that a kitchen token sending `{"items": [...]}` gets `403` rather than a silently ignored field. Silently dropping the field is a weaker answer — say why you chose whichever you shipped.

**IDOR target:** a waiter reading or modifying another waiter's open order. Decide whether that is actually wrong in a restaurant — it may legitimately be allowed — and document the decision either way. Not every cross-user access is a vulnerability; knowing the difference is the point.

**Audit requirement:** every status transition records who performed it. A disputed bill needs a name attached.

---

## 7. Project-Specific Deliverables

- The benchmark comparing both subdocument update strategies, with the concurrency argument.
- Timings showing the synchronous end-of-day summary stalling the kitchen board, and the async version not stalling it.
- `curl` transcripts of the field-level whitelist rejecting a kitchen token that sends items.
- The state transition table as a single service-layer artefact, plus tests for the illegal transitions.

---

## 8. What Every Project Must Contain

Regardless of which project you pick, the following must be present and will be checked. The right-hand column tells you which module taught it.

| # | Requirement | Module |
|---|---|---|
| 1 | A documented **async / event-loop decision** — one place where you deliberately kept work off the main thread, or measured a blocking operation and fixed it | 1 |
| 2 | **Correct HTTP semantics** — 200 / 201 / 204 / 400 / 404 / 409 / 422 / 500, plus at least two meaningful custom response headers | 2 |
| 3 | **At least three Mongoose models**, using **both** referencing (ObjectId + ref + populate) **and** embedding, with the choice justified in writing | 3 |
| 4 | Strict **MVC layering** — `models/` `controllers/` `routes/`, plus a service layer where the project calls for it. Full CRUD on every primary resource | 4 |
| 5 | **TypeScript**: the entire backend is TypeScript, and a shared `types/` module defines the API contract used by both halves. At least one generic and one class hierarchy with inheritance | 5 |
| 6 | A React frontend built from **composed components** — no single 300-line `App.js` | 6 |
| 7 | At least one **data list rendered with `.map()`** and stable keys, plus hand-written **CSS** (grid or flexbox, responsive, no UI framework doing the work for you) | 7 |
| 8 | At least two **controlled forms** with client-side validation, using `useState`, props, and lifting state up | 8 |
| 9 | Frontend and backend as **separate programs** talking over HTTP/JSON, with **CORS**, a single frontend data-layer module, and loading + error states in the UI | 9 |
| 10 | **Authentication and authorization** — hashed passwords, JWT, route middleware, roles, ownership checks, protected frontend routes | 2, 4, 5, 8, 9 |

> **If any of the ten is missing, the project is incomplete regardless of how polished the rest is.**

---

## 9. Repository Layout and the Layering Contract

Every project uses the same shape. It is the Module 4 MVC structure, promoted to TypeScript and given a frontend.

```
my-project/
├── shared/
│   └── types.ts                 # the API contract - imported by BOTH halves
├── backend/
│   ├── src/
│   │   ├── models/              # M - Mongoose schemas, no HTTP knowledge
│   │   │   └── user.model.ts    # password hash, roles - never returns the hash
│   │   ├── controllers/         # C - request in, response out, no query building
│   │   │   └── auth.controller.ts
│   │   ├── services/            # business rules - no req, no res
│   │   │   └── auth.service.ts  # hashing, token issue/verify/rotate
│   │   ├── routes/              # method + path -> controller. No logic.
│   │   ├── middleware/
│   │   │   ├── authenticate.ts  # verifies the token, populates req.user
│   │   │   ├── authorize.ts     # role check - authorize("admin","staff")
│   │   │   ├── ownership.ts     # "is this row yours?" - per project
│   │   │   ├── validate.ts
│   │   │   └── errorHandler.ts
│   │   ├── db.ts
│   │   └── app.ts               # exports the app WITHOUT listening
│   ├── src/server.ts            # the only file that calls app.listen()
│   ├── __tests__/
│   ├── seed.ts                  # seeds one user per role
│   ├── .env.example
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── api/                 # every fetch() lives here, nowhere else
│   │   │   └── client.js        # attaches the token, handles 401 centrally
│   │   ├── auth/                # AuthContext, useAuth, ProtectedRoute
│   │   ├── components/
│   │   ├── App.js
│   │   └── App.css
│   └── package.json
├── README.md
└── DESIGN.md
```

### 9.1 The layering contract (graded)

| Layer | May do | May NEVER do |
|---|---|---|
| Model | Schema, validation, hooks, virtuals, indexes | Import Express; know about status codes |
| Service | Business rules, transactions, orchestration | Reference `req` or `res` — checked with grep |
| Controller | Parse request, call service, send response | Build raw Mongoose queries inline |
| Routes | Map method + path to a handler, and declare its guards | Contain an `if` — including an `if (user.role === ...)` |
| Middleware | Authenticate, authorize, validate, handle errors | Contain domain rules that belong in a service |
| Frontend component | Render, own local UI state | Call `fetch` directly — that belongs in `api/` |

Authorization is declared in the routes layer and enforced in middleware, so the permission model of the whole API is readable in one file:

```ts
router.post("/",          authenticate, authorize("librarian"), ctrl.issue);
router.get("/:id/loans",  authenticate, ownsMemberRecord,       ctrl.loans);
```

A role check written as an `if` inside a controller is a layering violation. `app.ts` must export the app without calling `listen`, so tests can import it.

### 9.2 Technology baseline

```bash
# backend
npm i express mongoose dotenv cors
npm i bcrypt jsonwebtoken cookie-parser express-rate-limit   # auth
npm i -D typescript ts-node @types/node @types/express @types/cors \
        @types/bcrypt @types/jsonwebtoken @types/cookie-parser \
        jest ts-jest supertest @types/supertest mongodb-memory-server

# frontend
npx create-react-app frontend
npm i react-router-dom            # protected routes
```

MongoDB: Atlas free tier (M0) or local Community. **P6 requires a replica set**, so use Atlas for that one. No UI component library — the CSS is yours.

---

## 10. Authentication and Authorization — Mandatory

Two different questions, often confused, and the distinction is graded:

**Authentication** — *who are you?* Wrong or missing credentials produce **401 Unauthorized**.

**Authorization** — *are you allowed to do this?* Correctly identified, but not permitted, produces **403 Forbidden**.

### 10.1 The User model

| Field | Notes |
|---|---|
| `email` | unique, lowercase, `match:` validated (the Module 3 pattern) |
| `passwordHash` | **never** `password`. `select: false` so it cannot leak by accident |
| `role` | enum — the values for this project are listed in the roles section |
| `refreshTokenVersion` | integer, incremented to invalidate all sessions |
| `isActive`, `lastLoginAt` | session and account state |

Two rules on this model:

Hash in a `pre('save')` hook — Module 6's middleware lesson applied to security. Hashing in a controller is a layering violation.

Override `toJSON` so the hash can never reach a response even if some future query forgets `select: false`. Defence in depth.

```ts
userSchema.pre("save", async function () {
  if (!this.isModified("passwordHash")) return;   // don't re-hash a hash
  this.passwordHash = await bcrypt.hash(this.passwordHash, 12);
});
```

That `isModified` guard is the bug everyone ships: without it, every profile update re-hashes the hash and locks the user out permanently.

### 10.2 Endpoints (identical in all seven projects)

| Method | Path | Success | Failure |
|---|---|---|---|
| POST | `/api/auth/register` | 201 | 409 if the email is taken, 422 on a weak password |
| POST | `/api/auth/login` | 200 + tokens | 401 |
| POST | `/api/auth/refresh` | 200 + new access token | 401 |
| POST | `/api/auth/logout` | 204 | — |
| GET | `/api/auth/me` | 200 current user | 401 |
| PATCH | `/api/auth/password` | 204 | 401 if the current password is wrong |

### 10.3 Token design

**Access token** — JWT, short-lived (15 min), carries `{ sub, role }`.

**Refresh token** — long-lived (7 days), sent as an `httpOnly` cookie, rotated on every use, and carrying `refreshTokenVersion` so a password change kills every existing session.

Secrets come from `.env`. A hardcoded JWT secret is an automatic deduction.

### 10.4 Required security practices

- **bcrypt with a cost factor of at least 12.** Never MD5, never SHA-256 alone, never plaintext, never a home-made hash.
- **Uniform login failure.** "Wrong password" and "no such account" must return the same status and the same message. Different responses let an attacker enumerate which emails are registered.
- **Rate limit** `/api/auth/login` — 5 attempts per 15 minutes per IP, then 429 Too Many Requests.
- **Never log a token or a password**, including in your request logger. Redact them explicitly.
- **Server-side authorization only.** Hiding a button in React is a UX nicety, not a control. Every protected endpoint must reject the request on its own, and you must prove it with a `curl` that bypasses your UI entirely.

### 10.5 Ownership checks — the part most people get wrong

Role checks are easy. The hard case is a correctly-authenticated user with the correct role reading **someone else's row**:

```
GET /api/members/507f.../loans      # logged in as a different member
```

Roles alone say yes. That is **IDOR** (Insecure Direct Object Reference), and it is the single most common real-world API vulnerability. This project names its own IDOR target — find it, exploit it deliberately with `curl`, then close it and prove the same `curl` now returns 403.

Related: an update controller that forwards raw `req.body` into `findByIdAndUpdate` lets a client PATCH their own role to admin. **Whitelist updatable fields on every update endpoint.**

### 10.6 Frontend requirements

- An `AuthContext` holding the current user, with a `useAuth()` hook.
- A `ProtectedRoute` wrapper that redirects anonymous users to `/login` and remembers where they were going.
- Login and registration as **controlled forms** with validation.
- One `api/client.js` that attaches the access token to every request and, on a 401, transparently refreshes once and retries; if the refresh also fails, it logs out. Components must never see this.
- The UI adapts to role: different roles see different navigation.
- Session survives a page refresh.

### 10.7 Auth deliverables

- **A permission matrix** in `DESIGN.md` — every endpoint by every role, with each cell marked allow / deny / own-records-only.
- **A token-storage decision.** `localStorage` versus `httpOnly` cookie — compare the XSS and CSRF exposure of each, state which you shipped and why. There is no free option; the grade is for the argument.
- **Auth tests** in `__tests__`: a protected endpoint returns 401 with no token; 403 with a valid token of the wrong role; 403 for this project's IDOR case; an expired token is rejected; a tampered signature is rejected; a token issued before a password change no longer works.
- **A short threat write-up** covering NoSQL injection (what does `{"email": {"$ne": null}}` do to a naive login query?), mass assignment, and your rate-limiting choice.

---

## 11. Cross-Cutting Deliverables

### 11.1 Tests — non-negotiable

```bash
npm i -D jest ts-jest supertest mongodb-memory-server
```

Minimum coverage: one test per CRUD verb on every primary resource, plus the 400, 404 and 409 paths, plus **one test that exercises this project's hard core**, plus the **six auth tests** listed above. Write a `loginAs(role)` test helper; without it the auth suite becomes unbearable to maintain, which is itself a lesson.

### 11.2 Documents

| File | Contents |
|---|---|
| `README.md` | Setup for both halves, environment variables, full endpoint table, one sample `curl` per endpoint, screenshots |
| `DESIGN.md` | Every design decision this project told you to defend. Include the schema diagram, the embed-vs-reference justification, the **permission matrix**, and the token-storage argument. **This is the CO2/CO4 evidence.** |
| `SECURITY.md` | Threat write-up: NoSQL injection, mass assignment, IDOR (with the before/after `curl` transcripts), rate limiting, and what you knowingly left out |
| `MODULES.md` | A table mapping each of the nine modules to the specific file and line where you used it |
| `seed.ts` | One command that gives a grader realistic running data, **including one seeded account per role** with the credentials printed in `README.md` |
| `.env.example` | Committed, with placeholder values — `JWT_SECRET=changeme`, never a real one. `.env` itself stays gitignored |

### 11.3 Engineering hygiene

- Meaningful git history — incremental commits, not one final upload.
- No secrets in any commit, ever. Check before pushing.
- A request-logging middleware and a `/health` endpoint.
- Consistent error response shape across every endpoint.
- Loading and error states in every view that fetches. A spinner that never resolves is a bug.

---

## 12. Grading Rubric

| Weight | Criterion | What is actually checked |
|---|---|---|
| 20% | **Hard core** | Did you solve this project's defining problem, with the evidence it asked for? |
| 15% | **Auth & authorization** | Hashing, tokens, the permission matrix, and the IDOR case demonstrably closed |
| 12% | **Architecture & MVC** | The layering contract holds. `grep -r "req." src/services/` returns nothing |
| 12% | **Data modelling** | Both embedding and referencing used, correctly, and justified |
| 10% | **HTTP correctness** | Right status code for every case, including 401 vs 403, 409, 422, 429 |
| 8% | **TypeScript** | `strict: true` passes, shared contract genuinely shared, no stray `any` |
| 10% | **React** | Composed components, keyed lists, controlled forms, hand-written responsive CSS |
| 8% | **Tests** | They pass; one covers the hard core, and the auth suite is complete |
| 5% | **Documentation** | `DESIGN.md` argues rather than describes; `MODULES.md` is honest |

### 12.1 Automatic deductions

- Passwords stored in plaintext, or hashed with MD5/SHA alone.
- A JWT secret hardcoded in source, or any secret committed to git.
- A protected endpoint that a `curl` with no token can reach.
- An **IDOR that still works** — this alone caps the project at a pass.
- A role check written as an `if` inside a controller instead of middleware.
- Raw `req.body` passed into an update, leaving role client-settable.
- Authorization enforced only by hiding buttons in React.
- Tokens or passwords appearing in server logs.
- `fetch` called directly from a component instead of the `api/` layer.
- A report computed with a JavaScript loop where the project required a pipeline.
- Business logic in a route file.
- A single `App.js` over 300 lines.

### 12.2 Viva questions you should expect

- Show me the line that rejects a valid token belonging to the wrong user.
- 401 or 403 — for an expired token? For a deleted account? Justify each.
- Why is your access token short-lived if you also have a refresh token?
- I change my password on my laptop. Why does my phone's session die?
- Demonstrate your IDOR — the broken version, then the fixed one.
- What does `{"email": {"$ne": null}}` do to a naive login query, and what in your code stops it?

---

## 13. Course Outcome Mapping and Schedule

| Outcome | Where it is demonstrated |
|---|---|
| **CO1** — working of Node.js | The async / event-loop deliverable; non-blocking I/O under load; `MODULES.md` sections 1–2 |
| **CO2** — apply the MVC pattern | Layering contract; service layer; authorization declared in routes and enforced in middleware; `DESIGN.md` |
| **CO3** — classify React/Node code, modify per the database | Component decomposition; TypeScript contract; role-driven UI |
| **CO4** — design schemas and perform CRUD | Three-plus models, embed vs reference, indexes, full CRUD, ownership fields |
| **CO5** — combine frontend and backend | Two programs, CORS with credentials, one data layer, authenticated flow end to end |

### 13.1 Suggested six-week schedule

| Week | Work |
|---|---|
| 1 | Pick a project. Design the schema **and the permission matrix**. Write `DESIGN.md` section 1. Set up both repos |
| 2 | Backend models + CRUD + tests. `shared/types.ts` |
| 3 | **Auth and authorization**, backend only — register, login, refresh, middleware, roles, ownership, the six auth tests |
| 4 | **The hard core.** Nothing else until it works and is measured |
| 5 | Frontend: components, CSS, forms, `AuthContext`, protected routes |
| 6 | Wire the halves. Error and loading states. Seed data. Evidence, benchmarks, `SECURITY.md`, screenshots |

> Build auth in week 3, **before** the hard core and before any UI. Retrofitting authorization onto finished endpoints is how the ownership checks get missed — which is exactly how it happens in industry, and exactly what the IDOR deliverable is there to catch.

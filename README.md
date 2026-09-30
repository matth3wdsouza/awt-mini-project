# Restaurant Order & Kitchen Display (P2)

Waiters place orders from a menu; the kitchen advances them through preparation to served on a live board.

**Stack:** Node.js + Express + Mongoose (TypeScript) · React (Vite) · MongoDB

## Layout

```
.
├── shared/types.ts    # API contract — imported by backend (TS compile) and
│                      #   by frontend/src/api/client.js (JSDoc, typechecked)
├── backend/           # Express API (TypeScript)
├── frontend/          # React app (Vite)
├── docker-compose.yml # MongoDB + mongo-express for local dev
├── BRIEF.md           # Assignment brief
├── DESIGN.md
└── README.md
```

See the brief §9 for the full layering contract this repository follows.

## Prerequisites

- Node.js (LTS)
- Docker (for local MongoDB) or Atlas M0

## Quick start — database

```bash
docker compose up -d          # MongoDB on :27017, mongo-express on :8081
```

Mongo Express UI: http://localhost:8081 (admin / admin)

To switch to Atlas later, just change `MONGODB_URI` in `backend/.env`.

## Setup — backend

```bash
cd backend
cp .env.example .env   # set MONGODB_URI, JWT secrets (never commit .env)
npm install
npm run dev            # http://localhost:5000
```

## Setup — frontend

```bash
cd frontend
npm install
npm run dev            # http://localhost:3000 (proxies /api -> :5000)
```

> A convenience `start.sh` that launches both servers exists on the local
> machine only — it is gitignored because it bakes in machine-specific paths.
> The two commands above are the reproducible route.

## Tests

```bash
cd backend
npm test               # jest + supertest + mongodb-memory-server
```

## Seeds

```bash
cd backend
npm run seed
```

Seeded accounts — one per role (also printed by the script):

| Role | Email | Password |
|---|---|---|
| waiter | `waiter@example.com` | `waiter123` |
| kitchen | `kitchen@example.com` | `kitchen123` |
| manager | `manager@example.com` | `manager123` |

Self-registration via `/api/auth/register` is waiter-only; kitchen and
manager accounts are created exclusively by this script.

## Screenshots

| Role / View | Screenshot |
|---|---|
| **Waiter** — Place Order (menu grouped by category + draft panel) | ![Waiter](screenshots/waiter.png) |
| **Kitchen** — Live board (4 columns, colour-coded wait times, 304 indicator) | ![Kitchen](screenshots/kitchen.png) |
| **Manager** — Dashboard (stat tiles, menu management) | ![Manager](screenshots/manager.png) |
| **Login** — Seeded accounts displayed (one per role) | ![Login](screenshots/login.png) |
| **Dark mode** — Manager dashboard with theme toggle active | ![Dark mode](screenshots/dark.png) |

## Endpoint table

| Method | Path | Notes | Status |
|---|---|---|---|
| GET | `/api/menu` | List menu (all authenticated roles) | done |
| GET | `/api/menu/:id` | One menu item | done |
| POST | `/api/menu` | Create menu item — manager only | done |
| PATCH | `/api/menu/:id` | Edit `name` / `category` / `price` / `available` — manager only | done |
| DELETE | `/api/menu/:id` | Remove menu item — manager only | done |
| POST | `/api/orders` | Create order (waiter/manager); embeds items with snapshot name + price | done |
| GET | `/api/orders?status=` | Kitchen board feed, filter by status — all authenticated roles | done |
| GET | `/api/orders/:id` | One order — open reads by design (IDOR decision) | done |
| POST | `/api/orders/:id/items` | Add line — creating waiter while `placed`, or manager | done |
| PATCH | `/api/orders/:id/items/:itemId` | Edit line — `quantity`/`notes` (item-edit roles); `unitPrice` **managers only** | done |
| DELETE | `/api/orders/:id/items/:itemId` | Remove line — creating waiter while `placed`, or manager | done |
| PATCH | `/api/orders/:id/status` | Advance `placed → preparing → served → paid` (kitchen/manager); 409 on illegal transitions | done |
| GET | `/api/orders/report` | End-of-day summary — manager only; `?mode=sync\|async` | done |
| POST | `/api/auth/register` | 201 / 409 / 422; waiter role only (403 on privileged role) | done |
| POST | `/api/auth/login` | 200 / 401, rate-limited 5/15min | done |
| POST | `/api/auth/refresh` | Rotate refresh token | done |
| POST | `/api/auth/logout` | 204 | done |
| GET | `/api/auth/me` | 200 / 401 | done |
| PATCH | `/api/auth/password` | 204 / 401 | done |

Field-level rules live in the service, not the route: unknown body fields on
any order write are rejected with 403 (`forbidExtraKeys`), waiter item edits
are scoped to their own `placed` orders, `unitPrice` is manager-only
(manager discounts are the documented supervisor override), and transitions
the state machine forbids return 409. See `DESIGN.md` and `SECURITY.md`.

## Sample requests (one `curl` per endpoint)

Login first and paste the returned access token:

```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"waiter@example.com","password":"waiter123"}'
# {"success":true,"data":{"accessToken":"..."}}
TOKEN=<paste-access-token>
MENU_ID=<a-menu-item-id>
ORDER_ID=<an-order-id>
ITEM_ID=<an-order-line-id>
```

```text
AUTH
register   curl -X POST http://localhost:5000/api/auth/register \
             -H 'Content-Type: application/json' \
             -d '{"email":"waiter2@example.com","password":"secret123"}'
login      (shown above)
refresh    curl -X POST http://localhost:5000/api/auth/refresh
             # refresh token travels in the httpOnly cookie — no body, no header
logout     curl -X POST http://localhost:5000/api/auth/logout \
             -H "Authorization: Bearer $TOKEN"
             # access token required (authenticate); cookie also sent, returns 204
me         curl http://localhost:5000/api/auth/me -H "Authorization: Bearer $TOKEN"
password   curl -X PATCH http://localhost:5000/api/auth/password \
             -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
             -d '{"currentPassword":"old","newPassword":"new"}'

MENU
list       curl http://localhost:5000/api/menu -H "Authorization: Bearer $TOKEN"
one        curl http://localhost:5000/api/menu/$MENU_ID -H "Authorization: Bearer $TOKEN"
create     curl -X POST http://localhost:5000/api/menu \
             -H "Authorization: Bearer $MANAGER_TOKEN" -H 'Content-Type: application/json' \
             -d '{"name":"Garlic Bread","category":"Starters","price":3.5}'
update     curl -X PATCH http://localhost:5000/api/menu/$MENU_ID \
             -H "Authorization: Bearer $MANAGER_TOKEN" -H 'Content-Type: application/json' \
             -d '{"price":4.0,"available":false}'
delete     curl -X DELETE http://localhost:5000/api/menu/$MENU_ID \
             -H "Authorization: Bearer $MANAGER_TOKEN"

ORDERS
create     curl -X POST http://localhost:5000/api/orders \
             -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
             -d "{\"tableNumber\":7,\"items\":[{\"menuItem\":\"$MENU_ID\",\"quantity\":2,\"notes\":\"no onion\"}]}"
list       curl "http://localhost:5000/api/orders?status=preparing" -H "Authorization: Bearer $TOKEN"
one        curl http://localhost:5000/api/orders/$ORDER_ID -H "Authorization: Bearer $TOKEN"
add line   curl -X POST http://localhost:5000/api/orders/$ORDER_ID/items \
             -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
             -d "{\"menuItem\":\"$MENU_ID\",\"quantity\":1}"
edit line  curl -X PATCH http://localhost:5000/api/orders/$ORDER_ID/items/$ITEM_ID \
             -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
             -d '{"quantity":3}'
           # manager discount (unitPrice is manager-only):
           #   -d '{"unitPrice":8.5}'   with a manager token
remove line curl -X DELETE http://localhost:5000/api/orders/$ORDER_ID/items/$ITEM_ID \
             -H "Authorization: Bearer $TOKEN"
advance    curl -X PATCH http://localhost:5000/api/orders/$ORDER_ID/status \
             -H "Authorization: Bearer $KITCHEN_TOKEN" -H 'Content-Type: application/json' \
             -d '{"status":"preparing"}'
report     curl "http://localhost:5000/api/orders/report?mode=async" \
             -H "Authorization: Bearer $MANAGER_TOKEN"
```

`refresh` relies on the refresh-token cookie (no header); `logout` needs the
access token as well. All other endpoints require the `Authorization: Bearer`
access token (15-minute lifetime; `/refresh` rotates it).

## Environment variables

See `backend/.env.example`.

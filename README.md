# Restaurant Order & Kitchen Display (P2)

Waiters place orders from a menu; the kitchen advances them through preparation to served on a live board.

**Stack:** Node.js + Express + Mongoose (TypeScript) · React (Vite) · MongoDB

## Layout

```
.
├── shared/types.ts    # API contract imported by both halves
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

## Endpoint table

| Method | Path | Notes | Status |
|---|---|---|---|
| GET | `/api/menu` | List menu (all authenticated roles) | TODO |
| POST/PATCH/DELETE | `/api/menu` | Full CRUD, manager only | TODO |
| POST | `/api/orders` | Create order | TODO |
| GET | `/api/orders?status=preparing` | Kitchen board feed | TODO |
| POST | `/api/orders/:id/items` | Add line | TODO |
| PATCH | `/api/orders/:id/items/:itemId` | Edit line | TODO |
| DELETE | `/api/orders/:id/items/:itemId` | Remove line | TODO |
| PATCH | `/api/orders/:id/status` | State machine advance | TODO |
| POST | `/api/auth/register` | 201 / 409 / 422; waiter role only (403 on privileged role) | done |
| POST | `/api/auth/login` | 200 / 401, rate-limited 5/15min | done |
| POST | `/api/auth/refresh` | Rotate refresh token | done |
| POST | `/api/auth/logout` | 204 | done |
| GET | `/api/auth/me` | 200 / 401 | done |
| PATCH | `/api/auth/password` | 204 / 401 | done |

## Environment variables

See `backend/.env.example`.

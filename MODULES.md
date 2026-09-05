# MODULES.md

Maps each of the nine course modules to the specific file and line where its
lesson is used. Completed at the end of the project.

| Module | Lesson | File:line | Status |
|---|---|---|---|
| 1 | Event loop / non-blocking | `order.service.endOfDayReport` | TODO |
| 2 | HTTP semantics / headers | middleware + controllers | scaffolded |
| 3 | Mongoose models, embed vs ref | `models/*.model.ts` | TODO |
| 4 | MVC layering | folder structure | scaffolded |
| 5 | TypeScript + shared contract | `shared/types.ts` | scaffolded |
| 6 | React composed components | `frontend/src/components/*` | scaffolded |
| 7 | Keyed lists, hand-written CSS | `WaiterView`/`KitchenView`, `App.css` | scaffolded |
| 8 | Controlled forms | `Login`/`Register` | scaffolded |
| 9 | Two programs, CORS, data layer | `api/client.js`, `vite.config.js` | scaffolded |

## Notes

- **bcryptjs in place of native `bcrypt`** (`auth.service.ts:1`, `user.model.ts:2`): the brief's baseline lists `bcrypt`, but `bcryptjs` is the pure-JS build of the same algorithm with identical cost-factor semantics (cost 12 is enforced in `user.model.ts:45`). Chosen because it ships its own TypeScript types, removing the need for a separate `@types/bcrypt` dependency. No security-relevant difference.
- **Rate limiting in tests**: `/api/auth/login` uses 5/15min in production (`auth.routes.ts`); under `NODE_ENV=test` the limit is relaxed to 1000 so the shared-loopback suite isn't throttled. The 429 behaviour itself is proven by a dedicated limiter test and must be re-proven against the live server with a `curl` transcript for §7/§11.2 evidence.

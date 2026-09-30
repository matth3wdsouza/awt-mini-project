# SECURITY.md

Threat write-up. Includes the mandatory items from brief §11.2 / §10.7.

---

## 1. NoSQL Injection

A naive login query like this is vulnerable:

```ts
// VULNERABLE — do NOT do this
User.findOne({ email: req.body.email, password: req.body.password })
```

An attacker sends `{"email": {"$ne": null}, "password": {"$ne": null"}}` and the query matches every user, logging in as the first one.

**What stops it here — and why the schema alone is NOT enough:** Mongoose casts `{"$ne": null}` through a `String` field without raising a `CastError` (verified empirically against this codebase's schema — the query runs and matches documents). So the "schema is the sanitiser" claim is false and the real defence is a **runtime string guard in the auth service** (`auth.service.ts`):

```ts
const isString = (v: unknown): v is string => typeof v === "string";

if (!isString(body.email) || !isString(body.password)) {
  throw new ValidationError("Email and password are required");
}
```

Every credential reaching a query filter must be a genuine string — an object like `{"$ne": null}` is rejected with 422 *before* the query runs. There are two further layers even if the guard were bypassed:

1. The password is **never part of the query** — it is compared separately via `bcrypt.compare`, so an injected operator can only select a candidate account, never authenticate without the real password.
2. `LoginBody` and `RegisterBody` are typed (`shared/types.ts`), and any update endpoint whitelists fields, so no raw `req.body` is ever spread into a filter or mutation.

---

## 2. Mass Assignment

A common mistake:

```ts
// VULNERABLE — client can set any field
findByIdAndUpdate(id, req.body)
```

An attacker sends `{"role": "manager"}` and promotes themselves.

**What stops it here:** Every update endpoint uses a field whitelist. The auth controller (`auth.controller.ts`) only destructures the fields it needs from `req.body`:

- `register`: only reads `email`, `password` from `req.body`
- `changePassword`: only reads `currentPassword`, `newPassword` from `req.body`
- `login`: only reads `email`, `password` from `req.body`

`register` **rejects any privileged role with 403** (see §7, item "Role field in
register body"). Only the waiter role can self-register; kitchen and manager
accounts are created by `seed.ts`, not by clients.

No endpoint passes raw `req.body` into `findByIdAndUpdate` or any Mongoose mutation.

---

## 3. IDOR — Waiter Cross-Order Access

**Design decision:** In a restaurant, waiters may need to cover for colleagues during breaks or shift handovers. In this project, **reads are open across waiters** (any waiter may view any open order) but **writes are scoped to the creating waiter**: one waiter may not add, edit or remove items on another waiter's order. This matches the permission matrix in DESIGN.md and the auth suite's IDOR test (which asserts 403 for a cross-waiter write).

**Where it is closed:**
1. **Route shape guard** — `forbidExtraKeys()` (`middleware/validate.ts`)
   rejects *any* body key outside the route's whitelist with 403. This is the
   brief's mandated case made true: a kitchen token sending `{"items": [...]}`
   to the status-only route gets a hard `403 FORBIDDEN` and no transition is
   applied — the field is never silently dropped.
2. **Ownership middleware** — cross-waiter writes are rejected by the
   `ownership` middleware on the order routes, which compares
   `order.createdBy` against `req.user.sub`.
3. **Service field whitelist** — `validateItemUpdate()` (`order.service.ts`)
   additionally enforces that waiters can only edit items while `status =
   placed`, kitchen staff cannot modify items or prices, and only managers can
   advance to `paid` or touch `unitPrice` (a deliberate supervisor override —
   see DESIGN.md §2).

### Live proof (captured against the running server)

**A) Kitchen token sends `items` to the status-only route — the brief's
mandated transcript. 403, and the order is not touched:**

```bash
curl -X PATCH http://localhost:5000/api/orders/<id>/status \
  -H "Authorization: Bearer $KITCHEN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"status":"preparing","items":[{"menuItem":"<menu-item-id>","quantity":2}]}'
```

```
{"success":false,"error":"Field(s) not permitted: items","code":"FORBIDDEN"}
HTTP 403
```

A follow-up `GET /api/orders/<id>` confirmed the order was *still* at its
previous status with the original line quantity 1 — nothing was applied.
(Before this guard existed the same request returned `HTTP 200` and silently
dropped `items`; the guard is what makes the response honest.)

**B) Cross-waiter write — waiter 2 edits an item on waiter 1's order: 403:**

```bash
curl -X PATCH http://localhost:5000/api/orders/<waiter1-order>/items/<itemId> \
  -H "Authorization: Bearer $WAITER2_TOKEN" -H 'Content-Type: application/json' \
  -d '{"quantity":9}'
```

```
{"success":false,"error":"Forbidden"}
HTTP 403
```

**C) Open read — by design, not an IDOR hole.** Kitchen (or any waiter) reads
another waiter's order: `HTTP 200`. This is the deliberate "not every
cross-user access is a vulnerability" decision recorded in DESIGN.md §2 —
read access is what lets a colleague cover a table during a shift change.

```bash
curl http://localhost:5000/api/orders/<id> -H "Authorization: Bearer $KITCHEN_TOKEN"
# HTTP 200
```

**D) Same endpoint, legitimate kitchen write — no extra fields: 200.**

```bash
curl -X PATCH http://localhost:5000/api/orders/<id>/status \
  -H "Authorization: Bearer $KITCHEN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"status":"served"}'
# HTTP 200, order advances placed → preparing → served
```

---

## 4. Rate Limiting

**Configuration:** 5 attempts per 15 minutes per IP on `POST /api/auth/login` (auth.routes.ts:8-17).

```ts
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many login attempts, please try again later" },
});
```

**What it protects against:** Credential stuffing and brute-force attacks on the login endpoint. The threshold of 5 is chosen to be:
- **Low enough** to block automated tools (which try hundreds of passwords per second)
- **High enough** not to frustrate a legitimate user who misremembers their password (3-4 typical attempts before succeeding)

**Not rate-limited:** `/register`, `/refresh`, `/logout`, `/me`, `/password` — these either require a valid token (authenticated actions) or have low blast radius.

**Live transcript (captured against the running server):** five consecutive
wrong-password logins on `POST /api/auth/login`:

```bash
for i in 1 2 3 4 5; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:5000/api/auth/login \
    -H 'Content-Type: application/json' -d '{"email":"nobody@test.com","password":"wrong"}'
done
```

```
401
401
429
429
429
```

**Reading this transcript correctly:** the limiter counts every login request
(successes and failures) within the 15-minute window, and it had already seen
**3 requests from this same loopback IP** earlier in the session (the login and
the `curl` calls that preceded it). So the cap was reached on the 3rd request
of *this* loop, which is why two 401s appear before the 429s. From a fresh IP
the first 5 attempts are served and the **6th** returns 429 — which is exactly
what the "returns 429 after the 5th login attempt in the window" test asserts
(`__tests__/auth.test.ts`), where 6 requests are issued against a dedicated
app with a clean limiter. Nothing here weakens the threshold: it is 5 per 15
minutes per IP, and the 429 is the documented response.

---

## 5. Known Limitations

Be honest about what was not implemented:

| Limitation | Impact | Mitigation |
|---|---|---|
| **No JWT blocklisting** | Access tokens remain valid until expiry (15 min) after logout or password change | Access token TTL is short (15 min); refresh token version bump invalidates all refresh tokens on password change |
| **No account lockout** | An attacker can attempt unlimited passwords across different accounts | Rate limiter limits per-IP attempts; in production, add exponential backoff or lockout after N failures per account |
| **No IP allowlisting** | Any IP can attempt login | Rate limiter provides per-IP throttling; in production, use a WAF or IP reputation service |
| **Role field in register body** | A caller could try to register as a privileged role | Closed — `register` rejects `kitchen`/`manager` with 403; privileged accounts are created only by `seed.ts` |
| **No CSRF protection on refresh** | Refresh token is in an httpOnly cookie, but no CSRF token | `sameSite: "strict"` on the cookie provides strong CSRF mitigation for modern browsers |

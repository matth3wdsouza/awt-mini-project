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

**Where it is closed:** Cross-waiter writes are rejected by the `ownership` middleware on the order routes, which compares `order.createdBy` against `req.user.sub`. The field-level whitelist in the order service (Member 2's responsibility) additionally enforces that:
- Waiters can only edit items while `status = placed`
- Kitchen staff cannot modify items or prices
- Only managers can advance to `paid`

> *Note: curl transcripts will be added once order routes are fully implemented.*

---

## 4. Rate Limiting

**Configuration:** 5 attempts per 15 minutes per IP on `POST /api/auth/login` (auth.routes.ts:17-23).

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

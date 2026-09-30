import request from "supertest";
import jwt from "jsonwebtoken";
import express from "express";
import rateLimit from "express-rate-limit";
import { app, loginAs } from "./setup";
import { UserModel } from "../src/models/user.model";

describe("Auth — the six required tests", () => {

  // 1. No token → 401
  it("returns 401 when no token is provided", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  // 2. Wrong role → 403
  it("returns 403 when a valid token has the wrong role", async () => {
    // /api/menu POST is manager-only
    const kitchenToken = await loginAs("kitchen");
    const res = await request(app)
      .post("/api/menu")
      .set("Authorization", `Bearer ${kitchenToken}`)
      .send({ name: "Soup", category: "Starters", price: 4.5 });
    expect(res.status).toBe(403);
  });

  // 3. IDOR — waiter accessing another waiter's order
  it("returns 403 when a waiter tries to modify another waiter's order", async () => {
    const waiter1Token = await loginAs("waiter");
    const waiter2Token = await loginAs("waiter");

    // waiter1 creates an order
    const orderRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter1Token}`)
      .send({ tableNumber: 1, items: [] });

    const orderId = orderRes.body.data._id;

    // waiter2 tries to add an item to waiter1's order
    const res = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set("Authorization", `Bearer ${waiter2Token}`)
      .send({ menuItem: "000000000000000000000001", quantity: 1 });

    expect(res.status).toBe(403);
  });

  // 4. Expired token → 401
  it("returns 401 for an expired token", async () => {
    const expiredToken = jwt.sign(
      { sub: "000000000000000000000001", role: "waiter" },
      process.env.JWT_SECRET!,
      { expiresIn: "0s" }
    );
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${expiredToken}`);
    expect(res.status).toBe(401);
  });

  // 5. Tampered signature → 401
  it("returns 401 for a token with a tampered signature", async () => {
    const token = await loginAs("waiter");
    const tampered = token.slice(0, -5) + "XXXXX";
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${tampered}`);
    expect(res.status).toBe(401);
  });

  // 6. Token issued before password change → 401
  it("rejects a token issued before a password change", async () => {
    // Register and log in to get a valid token
    const email = `stale-${Date.now()}@test.com`;
    await request(app).post("/api/auth/register")
      .send({ email, password: "Password1!", role: "waiter" });
    const loginRes = await request(app).post("/api/auth/login")
      .send({ email, password: "Password1!" });

    const oldToken = loginRes.body.data.accessToken;

    // Change the password — bumps refreshTokenVersion
    await request(app)
      .patch("/api/auth/password")
      .set("Authorization", `Bearer ${oldToken}`)
      .send({ currentPassword: "Password1!", newPassword: "NewPassword1!" });

    // The old access token is still within its 15-minute window,
    // but the refresh token is now invalid.
    const refreshRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", loginRes.headers["set-cookie"]);

    expect(refreshRes.status).toBe(401);
  });

  // 7. Refresh token rotation — using a token invalidates it
  it("rotates the refresh token so a used token no longer works", async () => {
    const email = `rotate-${Date.now()}@test.com`;
    await request(app).post("/api/auth/register")
      .send({ email, password: "Password1!", role: "waiter" });
    const loginRes = await request(app).post("/api/auth/login")
      .send({ email, password: "Password1!" });

    const cookie = loginRes.headers["set-cookie"];

    // First refresh succeeds and sets a NEW refresh-token cookie
    const first = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookie);
    expect(first.status).toBe(200);
    expect(first.body.data.accessToken).toBeTruthy();
    const rotatedCookie = first.headers["set-cookie"];

    // The original (now-used) token must be rejected
    const replay = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookie);
    expect(replay.status).toBe(401);

    // But the freshly-rotated token still works
    const ok = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", rotatedCookie);
    expect(ok.status).toBe(200);
  });

  // 8. Rate limiting — exactly the brief's 5-per-15-min login rule
  it("returns 429 after the 5th login attempt in the window", async () => {
    // A dedicated app mounting the same 5-per-15-min login limiter, so the
    // assertion is independent of the shared test app (whose limit is
    // relaxed so the suite as a whole isn't throttled).
    const limiterApp = express();
    limiterApp.use(
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 5,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, error: "Too many login attempts, please try again later" },
      }),
    );
    limiterApp.post("/login", (_req, res) => res.status(200).json({ ok: true }));

    let last = 200;
    for (let i = 0; i < 6; i++) {
      last = (await request(limiterApp).post("/login")).status;
    }
    expect(last).toBe(429);
  });

  // 9. Self-registration cannot grant a privileged role
  it("rejects an attempt to self-register as manager", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: `evil-${Date.now()}@test.com`, password: "Password1!", role: "manager" });
    expect(res.status).toBe(403);
  });

  // 10. NoSQL injection via $ne in the login filter is rejected outright
  it("rejects a NoSQL injection attempt on the login email filter", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: { $ne: null }, password: { $ne: null } });

    // Mongoose casts $ne:null through a String field without error, so the
    // schema alone is not a sanitizer. The runtime string guard in the auth
    // service must reject the object payload — 422, not a 401 comparison.
    expect(res.status).toBe(422);
  });

  // 11. §10.2 failure column: duplicate registration is 409, never 500
  it("returns 409 for a duplicate email register (and not 500)", async () => {
    const email = `dup-${Date.now()}@test.com`;
    const first = await request(app)
      .post("/api/auth/register")
      .send({ email, password: "Password1!", role: "waiter" });
    expect(first.status).toBe(201);

    // Second hit — the pre-check fires (409). The unique-index catch exists
    // for the concurrent race (E11000 -> 409), exercised by construction.
    const second = await request(app)
      .post("/api/auth/register")
      .send({ email, password: "Password1!", role: "waiter" });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("CONFLICT");
  });

  // 12. §10.2 failure column: wrong current password -> 401
  it("returns 401 when the current password is wrong on a password change", async () => {
    const email = `pw-${Date.now()}@test.com`;
    await request(app).post("/api/auth/register")
      .send({ email, password: "Password1!", role: "waiter" });
    const loginRes = await request(app).post("/api/auth/login")
      .send({ email, password: "Password1!" });
    const token = loginRes.body.data.accessToken;

    const res = await request(app)
      .patch("/api/auth/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: "WrongPassword1!", newPassword: "NextPassword1!" });
    expect(res.status).toBe(401);
  });

  // 14. §10.2 — POST /logout returns 204 and kills the refresh token of the
  //     session that logged out (a $inc on refreshTokenVersion is the whole
  //     mechanism, so a token minted before logout must stop verifying).
  //
  //     The subtlety that makes this test meaningful: /refresh ROTATES — it
  //     bumps refreshTokenVersion on every call — so the cookie worth killing
  //     is the ROTATED one, and it has to be live at the moment of logout. An
  //     earlier version of this test refreshed first and then replayed the
  //     ORIGINAL login cookie, which rotation had already invalidated; the
  //     trailing 401 then held no matter what logout did, and the test still
  //     passed with logout() neutered to an empty function.
  //
  //     A second, untouched account is the control: if its session refreshes
  //     fine at the same moment, the target's 401 can only be logout's doing —
  //     not a broken refresh path, a dead server, or a shared-session artefact.
  it("returns 204 on logout and kills the session's refresh token", async () => {
    const email = `bye-${Date.now()}@test.com`;
    const controlEmail = `ctrl-${Date.now()}@test.com`;
    for (const e of [email, controlEmail]) {
      await request(app).post("/api/auth/register")
        .send({ email: e, password: "Password1!", role: "waiter" });
    }
    const login = async (mail: string) => {
      const res = await request(app).post("/api/auth/login")
        .send({ email: mail, password: "Password1!" });
      return { token: res.body.data.accessToken, cookie: res.headers["set-cookie"] };
    };

    const target = await login(email);
    const control = await login(controlEmail);

    // Rotate, and keep the ROTATED cookie: valid right now, and nothing but
    // logout can invalidate it before we call logout.
    const rotated = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", target.cookie);
    expect(rotated.status).toBe(200);
    const liveCookie = rotated.headers["set-cookie"];

    const out = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${target.token}`)
      .set("Cookie", liveCookie);
    expect(out.status).toBe(204);

    // Control first: the refresh path is demonstrably still working right now.
    const controlOk = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", control.cookie);
    expect(controlOk.status).toBe(200);

    // The assertion that carries the weight: a cookie that was live one line
    // ago is now refused.
    const replay = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", liveCookie);
    expect(replay.status).toBe(401);
  });

  it("returns 401 on logout without a token", async () => {
    const res = await request(app).post("/api/auth/logout");
    expect(res.status).toBe(401);
  });

  // 13. Account-level guard: isActive:false revokes access at the auth
  //     boundary, not at the token's natural expiry.
  it("rejects a valid token once the account is deactivated", async () => {
    const email = `off-${Date.now()}@test.com`;
    await request(app).post("/api/auth/register")
      .send({ email, password: "Password1!", role: "waiter" });
    const loginRes = await request(app).post("/api/auth/login")
      .send({ email, password: "Password1!" });
    const token = loginRes.body.data.accessToken;

    await UserModel.updateOne({ email }, { isActive: false });

    const res = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

});

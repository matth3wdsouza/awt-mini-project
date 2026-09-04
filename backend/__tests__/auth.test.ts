import request from "supertest";
import jwt from "jsonwebtoken";
import { app, loginAs } from "./setup";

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

});

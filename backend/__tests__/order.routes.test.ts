import { Types } from "mongoose";
import request from "supertest";
import { app, loginAs } from "./setup";
import { OrderModel } from "../src/models/order.model";
import { MenuItemModel } from "../src/models/menuItem.model";
import * as orderService from "../src/services/order.service";

// Route-level proof of the order HTTP surface: status codes, the field-level
// whitelist, IDOR, and the state machine end to end (not just via the service).
describe("Order Routes", () => {
  let waiter: string;
  let kitchen: string;
  let manager: string;
  let menuItemId: string;

  beforeAll(async () => {
    waiter = await loginAs("waiter");
    kitchen = await loginAs("kitchen");
    manager = await loginAs("manager");

    const item = await MenuItemModel.create({ name: "Pasta", category: "Mains", price: 12.5 });
    menuItemId = String(item._id);
  }, 30000);

  beforeEach(async () => {
    await OrderModel.deleteMany({});
  });

  it("requires a token (401) and lets waiter+manager create (201) with a price snapshot", async () => {
    const noToken = await request(app).post("/api/orders").send({ tableNumber: 1, items: [] });
    expect(noToken.status).toBe(401);

    for (const token of [waiter, manager]) {
      const res = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${token}`)
        .send({ tableNumber: 3, items: [{ menuItem: menuItemId, quantity: 2 }] });

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe("placed");
      expect(res.body.data.items[0].nameSnapshot).toBe("Pasta");
      expect(res.body.data.items[0].unitPrice).toBe(12.5);
      expect(res.body.data.total).toBe(25);
    }
  });

  it("rejects kitchen creating an order (403)", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${kitchen}`)
      .send({ tableNumber: 1, items: [] });
    expect(res.status).toBe(403);
  });

  it("returns 422 for malformed bodies before touching the DB", async () => {
    const missingTable = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ items: [] });
    expect(missingTable.status).toBe(422);

    const badQuantity = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 1, items: [{ menuItem: menuItemId, quantity: 0 }] });
    expect(badQuantity.status).toBe(422);

    const badItem = await request(app)
      .post(`/api/orders/${new Types.ObjectId()}/items`)
      .set("Authorization", `Bearer ${waiter}`)
      .send({ quantity: 2 });
    expect(badItem.status).toBe(422);
  });

  it("scopes item writes to the creating waiter — another waiter gets 403 (IDOR)", async () => {
    const otherWaiter = await loginAs("waiter");
    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 4, items: [] });

    const res = await request(app)
      .post(`/api/orders/${order.body.data._id}/items`)
      .set("Authorization", `Bearer ${otherWaiter}`)
      .send({ menuItem: menuItemId, quantity: 1 });
    expect(res.status).toBe(403);
  });

  it("rejects a waiter updating unitPrice (field whitelist → 403) but lets a manager discount (200)", async () => {
    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 5, items: [{ menuItem: menuItemId, quantity: 2 }] });
    const { _id, items } = order.body.data;
    const itemId = items[0]._id;

    const asWaiter = await request(app)
      .patch(`/api/orders/${_id}/items/${itemId}`)
      .set("Authorization", `Bearer ${waiter}`)
      .send({ quantity: 2, unitPrice: 5 });
    expect(asWaiter.status).toBe(403);

    const asManager = await request(app)
      .patch(`/api/orders/${_id}/items/${itemId}`)
      .set("Authorization", `Bearer ${manager}`)
      .send({ quantity: 2, unitPrice: 8 });
    expect(asManager.status).toBe(200);
    expect(asManager.body.data.items[0].unitPrice).toBe(8);
  });

  // §10.7 mandated transcript: a kitchen token sending {"items": [...]} to a
  // status-only write gets 403 — NEVER a silently dropped field (that is the
  // "weaker answer" the brief explicitly rules out).
  it("rejects extra body fields on status writes (kitchen sends items → 403)", async () => {
    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 9, items: [] });
    const id = order.body.data._id;

    const res = await request(app)
      .patch(`/api/orders/${id}/status`)
      .set("Authorization", `Bearer ${kitchen}`)
      .send({ status: "preparing", items: [{ menuItem: menuItemId, quantity: 2 }] });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");

    // The transition must NOT have been applied — the request was rejected whole.
    const after = await request(app)
      .get(`/api/orders/${id}`)
      .set("Authorization", `Bearer ${kitchen}`);
    expect(after.body.data.status).toBe("placed");
  });

  // The price/name snapshot is sacred: a waiter may not smuggle a replacement
  // nameSnapshot or a different menuItem into an item edit — extra fields 403.
  it("rejects extra body fields on item edits (snapshot fields → 403)", async () => {
    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 10, items: [{ menuItem: menuItemId, quantity: 1 }] });
    const { _id, items } = order.body.data;
    const itemId = items[0]._id;

    const res = await request(app)
      .patch(`/api/orders/${_id}/items/${itemId}`)
      .set("Authorization", `Bearer ${waiter}`)
      .send({ quantity: 5, nameSnapshot: "Not Pasta", menuItem: new Types.ObjectId() });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  it("rejects unknown top-level fields on order create (→ 403)", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 11, items: [], discount: 0.5 });
    expect(res.status).toBe(403);
  });

  it("rejects an illegal status transition with 409 and a malformed status with 422", async () => {
    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 6, items: [] });
    const id = order.body.data._id;

    const bad = await request(app)
      .patch(`/api/orders/${id}/status`)
      .set("Authorization", `Bearer ${kitchen}`)
      .send({ status: "vaporized" });
    expect(bad.status).toBe(422);

    // paid is outside kitchen's role whitelist → 403, not 409 (role first).
    const deniedRole = await request(app)
      .patch(`/api/orders/${id}/status`)
      .set("Authorization", `Bearer ${kitchen}`)
      .send({ status: "paid" });
    expect(deniedRole.status).toBe(403);

    const first = await request(app)
      .patch(`/api/orders/${id}/status`)
      .set("Authorization", `Bearer ${kitchen}`)
      .send({ status: "preparing" });
    expect(first.status).toBe(200);

    // served → preparing: kitchen IS allowed to touch serving status, but the
    // transition is illegal for the state machine → 409.
    await request(app)
      .patch(`/api/orders/${id}/status`)
      .set("Authorization", `Bearer ${kitchen}`)
      .send({ status: "served" });

    const illegal = await request(app)
      .patch(`/api/orders/${id}/status`)
      .set("Authorization", `Bearer ${kitchen}`)
      .send({ status: "preparing" });
    expect(illegal.status).toBe(409);
  });

  it("lists as a kitchen board feed with the X-Total-Count header", async () => {
    await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 1, items: [] });
    await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 2, items: [] });

    const res = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${kitchen}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.headers["x-total-count"]).toBe("2");
  });

  // §8 #3 — ObjectId + ref + populate: the kitchen board names the waiter who
  // placed each order (identity only; prices come from the snapshot).
  it("populates the waiter's email into the kitchen board feed", async () => {
    await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 8, items: [] });

    const res = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${kitchen}`);

    expect(res.status).toBe(200);
    expect(res.body.data[0].createdByEmail).toMatch(/@test\.com$/);
  });

  it("serves the end-of-day report (manager only) with a duration", async () => {
    const denied = await request(app)
      .get("/api/orders/report")
      .set("Authorization", `Bearer ${kitchen}`);
    expect(denied.status).toBe(403);

    const ok = await request(app)
      .get("/api/orders/report?mode=async")
      .set("Authorization", `Bearer ${manager}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.mode).toBe("async");
    expect(typeof ok.body.data.durationMs).toBe("number");
  });

  // Hard part §5 "live updates without a refresh": the server sends an ETag and
  // answers 304 (no body) while nothing has changed. Express's built-in weak
  // ETag does the freshness test on res.json — this proves the full cycle.
  it("conditional polling: 200 + ETag, then 304 unchanged, then 200 with a new ETag after a change", async () => {
    const first = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${kitchen}`);
    expect(first.status).toBe(200);
    const etag = first.headers["etag"] as string;
    expect(etag).toBeTruthy();

    // The second custom response header (§8 #2): X-Request-Id on every reply.
    expect(first.headers["x-request-id"]).toBeTruthy();

    const unchanged = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${kitchen}`)
      .set("If-None-Match", etag);
    expect(unchanged.status).toBe(304);
    expect(unchanged.text).toBe(""); // no body re-transmitted
    expect(unchanged.headers["etag"]).toBe(etag);

    await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${waiter}`)
      .send({ tableNumber: 7, items: [] });

    const changed = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${kitchen}`)
      .set("If-None-Match", etag);
    expect(changed.status).toBe(200);
    expect(changed.headers["etag"]).not.toBe(etag);
    expect(changed.body.data).toHaveLength(1);
  });

  // errorHandler's final branch: an unexpected service failure is a clean
  // 500 with the single error shape, not a crash.
  it("returns 500 with the standard error shape on an unexpected service failure", async () => {
    const spy = jest.spyOn(orderService, "list").mockRejectedValueOnce(new Error("boom"));
    const res = await request(app)
      .get("/api/orders")
      .set("Authorization", `Bearer ${kitchen}`);
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ success: false, error: "Internal server error" });
    spy.mockRestore();
  });
});

// Brief §8 #2 demands a complete 4xx surface: malformed JSON must be a client
// error (400), not a server error (500). express.json() throws a SyntaxError
// with status 400, and errorHandler maps it explicitly.
describe("Error surface (malformed input)", () => {
  it("returns 400 BAD_REQUEST for a malformed JSON body", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set("Content-Type", "application/json")
      .send('{"tableNumber": 1, items: []');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe("BAD_REQUEST");
    expect(res.body.error).toBeTruthy();
  });
});
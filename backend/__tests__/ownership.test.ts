import request from "supertest";
import express from "express";
import mongoose from "mongoose";
import { OrderModel } from "../src/models/order.model";
import { UserModel } from "../src/models/user.model";
import { authenticate } from "../src/middleware/authenticate";
import { ownership } from "../src/middleware/ownership";

// Unit-level proof of the IDOR guard, exercised BEFORE the order routes are
// wired (Member 3). Mounts authenticate + ownership on a throwaway route and
// asserts the cross-waiter write decision from DESIGN.md / SECURITY.md:
// reads open, writes scoped to the creating waiter.
function makeApp() {
  const router = express();
  router.post("/orders/:id/items", authenticate, ownership, (req, res) => {
    res.status(200).json({ success: true, data: { ok: true } });
  });
  return router;
}

const createUser = async (role: "waiter" | "kitchen" | "manager") =>
  UserModel.create({ email: `${role}-${Date.now()}-${Math.random()}@test.com`, passwordHash: "Password1!", role });

const tokenFor = (userId: unknown, role: string) =>
  require("jsonwebtoken").sign({ sub: userId, role }, process.env.JWT_SECRET!, { expiresIn: "15m" });

describe("Ownership — IDOR guard (unit, pre-routes)", () => {

  it("allows the creating waiter to write to their own order", async () => {
    const waiter = await createUser("waiter");
    const order = await OrderModel.create({ createdBy: waiter._id, tableNumber: 1, items: [] });

    const res = await request(makeApp())
      .post(`/orders/${order._id}/items`)
      .set("Authorization", `Bearer ${tokenFor(waiter._id, "waiter")}`)
      .send({ menuItem: new mongoose.Types.ObjectId(), quantity: 1 });

    expect(res.status).toBe(200);
  });

  it("returns 403 when a waiter writes to another waiter's order (IDOR closed)", async () => {
    const waiterA = await createUser("waiter");
    const waiterB = await createUser("waiter");
    const order = await OrderModel.create({ createdBy: waiterA._id, tableNumber: 2, items: [] });

    const res = await request(makeApp())
      .post(`/orders/${order._id}/items`)
      .set("Authorization", `Bearer ${tokenFor(waiterB._id, "waiter")}`)
      .send({ menuItem: new mongoose.Types.ObjectId(), quantity: 1 });

    expect(res.status).toBe(403);
  });

  it("lets kitchen write once the route-level authorize passes (ownership is waiter-scoped only)", async () => {
    const kitchen = await createUser("kitchen");
    const waiter = await createUser("waiter");
    const order = await OrderModel.create({ createdBy: waiter._id, tableNumber: 3, items: [] });

    // kitchen bypasses ownership (the check only gates waiters); note the
    // field whitelist in order.service is what blocks kitchen item-writes.
    const res = await request(makeApp())
      .post(`/orders/${order._id}/items`)
      .set("Authorization", `Bearer ${tokenFor(kitchen._id, "kitchen")}`)
      .send({ menuItem: new mongoose.Types.ObjectId(), quantity: 1 });

    expect(res.status).toBe(200);
  });

  it("returns 404 for a missing order (ownership still runs, no leak)", async () => {
    const waiter = await createUser("waiter");

    const res = await request(makeApp())
      .post(`/orders/${new mongoose.Types.ObjectId()}/items`)
      .set("Authorization", `Bearer ${tokenFor(waiter._id, "waiter")}`)
      .send({ menuItem: new mongoose.Types.ObjectId(), quantity: 1 });

    expect(res.status).toBe(404);
  });

});
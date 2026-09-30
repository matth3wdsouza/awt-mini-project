import mongoose from "mongoose";
import { OrderModel } from "../src/models/order.model";
import { MenuItemModel } from "../src/models/menuItem.model";
import { UserModel } from "../src/models/user.model";
import {
  create,
  list,
  getById,
  addItem,
  updateItem,
  updateItemHydrate,
  removeItem,
  advanceStatus,
  syncReport,
  asyncReport,
} from "../src/services/order.service";
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ValidationError,
} from "../../shared/types";

// NOTE: these are SERVICE-layer tests (no HTTP), following the same style as
// ownership.test.ts — they call order.service functions directly and assert
// on the AppError subclasses these throw, BEFORE the order routes are wired.

const createWaiter = async () =>
  UserModel.create({
    email: `waiter-${Date.now()}-${Math.random()}@test.com`,
    passwordHash: "Password1!",
    role: "waiter",
  });

const createKitchen = async () =>
  UserModel.create({
    email: `kitchen-${Date.now()}-${Math.random()}@test.com`,
    passwordHash: "Password1!",
    role: "kitchen",
  });

const createManager = async () =>
  UserModel.create({
    email: `manager-${Date.now()}-${Math.random()}@test.com`,
    passwordHash: "Password1!",
    role: "manager",
  });

const addMenuItem = async (over: Partial<{ name: string; category: string; price: number; available: boolean }> = {}) =>
  MenuItemModel.create({
    name: over.name ?? `Item-${Date.now()}`,
    category: over.category ?? "Mains",
    price: over.price ?? 10,
    available: over.available ?? true,
  });

describe("Order Service — hard core", () => {
  beforeEach(async () => {
    await Promise.all([
      OrderModel.deleteMany({}),
      MenuItemModel.deleteMany({}),
      UserModel.deleteMany({}),
    ]);
  });

  describe("create() — price snapshotting", () => {
    it("snapshots unitPrice and nameSnapshot from the menu at insert time", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem({ name: "Steak", price: 24.5, category: "Mains" });

      const order = await create(
        { tableNumber: 4, items: [{ menuItem: String(menuItem._id), quantity: 2, notes: "rare" }] },
        { userId: String(waiter._id), role: "waiter" },
      );

      expect(order.tableNumber).toBe(4);
      expect(order.status).toBe("placed");
      expect(order.items[0].nameSnapshot).toBe("Steak");
      expect(order.items[0].unitPrice).toBe(24.5);
      expect(order.items[0].quantity).toBe(2);
      expect(order.total).toBe(49); // 24.5 * 2
      expect(order.statusHistory[0].status).toBe("placed");
    });

    it("rejects a menuItem that does not exist", async () => {
      const waiter = await createWaiter();
      const bogusId = new mongoose.Types.ObjectId().toString();

      await expect(
        create({ tableNumber: 1, items: [{ menuItem: bogusId, quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("rejects an unavailable menuItem with a conflict (409 semantics)", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem({ available: false });

      await expect(
        create({ tableNumber: 1, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" }),
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it("rejects an invalid tableNumber", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem();

      await expect(
        create({ tableNumber: 0, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" }),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("list() and getById()", () => {
    it("returns only orders matching the requested status", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem();

      await create({ tableNumber: 1, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" });
      await create({ tableNumber: 2, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" });
      await OrderModel.updateMany({}, { status: "preparing" });

      const placed = await list("placed");
      const preparing = await list("preparing");

      expect(placed).toHaveLength(0);
      expect(preparing).toHaveLength(2);
    });

    it("returns an OrderDoc with the total virtual serialised", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem({ price: 5 });

      const created = await create({ tableNumber: 9, items: [{ menuItem: String(menuItem._id), quantity: 3 }] }, { userId: String(waiter._id), role: "waiter" });
      const fetched = await getById(created._id);

      expect(fetched.total).toBe(15);
    });

    it("throws NotFoundError for an unknown order id", async () => {
      await expect(getById(new mongoose.Types.ObjectId().toString())).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("addItem()", () => {
    it("snapshots the price when a line is added later", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem({ name: "Wine", price: 8 });
      const order = await create({ tableNumber: 1, items: [] }, { userId: String(waiter._id), role: "waiter" });

      const updated = await addItem(order._id, { menuItem: String(menuItem._id), quantity: 2 }, { userId: String(waiter._id), role: "waiter" });

      expect(updated.items).toHaveLength(1);
      expect(updated.items[0].nameSnapshot).toBe("Wine");
      expect(updated.items[0].unitPrice).toBe(8);
    });

    it("rejects a waiter editing another waiter's order (IDOR closed)", async () => {
      const waiterA = await createWaiter();
      const waiterB = await createWaiter();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 3, items: [] }, { userId: String(waiterA._id), role: "waiter" });

      await expect(
        addItem(order._id, { menuItem: String(menuItem._id), quantity: 1 }, { userId: String(waiterB._id), role: "waiter" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("rejects editing items once the order has moved past 'placed'", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 5, items: [] }, { userId: String(waiter._id), role: "waiter" });
      await advanceStatus(order._id, "preparing", { userId: String(waiter._id), role: "manager" });

      await expect(
        addItem(order._id, { menuItem: String(menuItem._id), quantity: 1 }, { userId: String(waiter._id), role: "waiter" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("rejects kitchen from adding items (field whitelist)", async () => {
      const kitchen = await createKitchen();
      const waiter = await createWaiter();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 7, items: [] }, { userId: String(waiter._id), role: "waiter" });

      await expect(
        addItem(order._id, { menuItem: String(menuItem._id), quantity: 1 }, { userId: String(kitchen._id), role: "kitchen" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("updateItem() and updateItemHydrate() and removeItem()", () => {
    it("updates only quantity and notes, never unitPrice (positional atomic)", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem({ price: 12 });
      const order = await create({ tableNumber: 2, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" });
      const itemId = order.items[0]._id;

      const updated = await updateItem(order._id, itemId, { quantity: 3, notes: "extra sauce" }, { userId: String(waiter._id), role: "waiter" });

      const line = updated.items[0];
      expect(line.quantity).toBe(3);
      expect(line.notes).toBe("extra sauce");
      expect(line.unitPrice).toBe(12); // unchanged — snapshot is sacred
      expect(updated.total).toBe(36);
    });

    it("strategy (a) hydrate+save applies the same edit and also never touches unitPrice", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem({ price: 12 });
      const order = await create({ tableNumber: 2, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" });
      const itemId = order.items[0]._id;

      const updated = await updateItemHydrate(order._id, itemId, { quantity: 2, notes: "well done" }, { userId: String(waiter._id), role: "waiter" });

      const line = updated.items[0];
      expect(line.quantity).toBe(2);
      expect(line.notes).toBe("well done");
      expect(line.unitPrice).toBe(12); // snapshot still sacred under strategy (a)
      expect(updated.total).toBe(24);
    });

    it("lets a manager apply a discount by overriding unitPrice (brief §6)", async () => {
      const manager = await createManager();
      const menuItem = await addMenuItem({ price: 20 });
      const order = await create(
        { tableNumber: 6, items: [{ menuItem: String(menuItem._id), quantity: 2 }] },
        { userId: String(manager._id), role: "manager" },
      );
      const itemId = order.items[0]._id;

      const discounted = await updateItem(order._id, itemId, { quantity: 2, unitPrice: 16 }, { userId: String(manager._id), role: "manager" });

      expect(discounted.items[0].unitPrice).toBe(16);
      expect(discounted.total).toBe(32); // 16 * 2
    });

    it("rejects a waiter trying to touch unitPrice (field whitelist, 403)", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem({ price: 20 });
      const order = await create(
        { tableNumber: 6, items: [{ menuItem: String(menuItem._id), quantity: 2 }] },
        { userId: String(waiter._id), role: "waiter" },
      );
      const itemId = order.items[0]._id;

      await expect(
        updateItem(order._id, itemId, { quantity: 2, unitPrice: 5 }, { userId: String(waiter._id), role: "waiter" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("throws NotFoundError for an unknown item id", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 2, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" });

      await expect(
        updateItem(order._id, new mongoose.Types.ObjectId().toString(), { quantity: 2 }, { userId: String(waiter._id), role: "waiter" }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("removes a line from the order", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 2, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" });
      const itemId = order.items[0]._id;

      await removeItem(order._id, itemId, { userId: String(waiter._id), role: "waiter" });

      const fresh = await OrderModel.findById(order._id);
      expect(fresh?.items).toHaveLength(0);
    });

    // Regression: the schema sets `timestamps: true`, so Mongoose bumps
    // updatedAt on every updateOne and a no-op $pull still reports
    // modifiedCount === 1. removeItem must therefore check the loaded document,
    // or removing the same line twice would answer 204 instead of 404.
    it("throws NotFoundError when removing a line that is not on the order", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 2, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" });
      const itemId = order.items[0]._id;
      const performer = { userId: String(waiter._id), role: "waiter" as const };

      await removeItem(order._id, itemId, performer);

      await expect(
        removeItem(order._id, itemId, performer),
      ).rejects.toBeInstanceOf(NotFoundError);

      await expect(
        removeItem(order._id, new mongoose.Types.ObjectId().toString(), performer),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("advanceStatus() — the state machine", () => {
    it("advances through a legal transition and records the auditor", async () => {
      const waiter = await createWaiter();
      const kitchen = await createKitchen();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 1, items: [{ menuItem: String(menuItem._id), quantity: 1 }] }, { userId: String(waiter._id), role: "waiter" });

      // The HTTP path always carries the performer's email (JWT), so the
      // audit trail records the NAME, not an opaque object id (DESIGN.md §2).
      const advanced = await advanceStatus(order._id, "preparing", {
        userId: String(kitchen._id),
        role: "kitchen",
        email: String(kitchen.email),
      });

      expect(advanced.status).toBe("preparing");
      expect(advanced.statusHistory).toHaveLength(2);
      expect(advanced.statusHistory[1].status).toBe("preparing");
      expect(advanced.statusHistory[1].by).toBe(String(kitchen.email));
    });

    it("records a manager unitPrice override on a paid order (audit trail)", async () => {
      const waiter = await createWaiter();
      const manager = await createManager();
      const menuItem = await addMenuItem(); // price 10 (helper default)
      const order = await create(
        { tableNumber: 3, items: [{ menuItem: String(menuItem._id), quantity: 2 }] },
        { userId: String(waiter._id), role: "waiter" },
      );
      const itemId = order.items[0]._id;

      // Walk placed → preparing → served → paid as the manager.
      for (const s of ["preparing", "served", "paid"] as const) {
        await advanceStatus(order._id, s, { userId: String(manager._id), role: "manager" });
      }

      // Discount on a PAID order: allowed by design (§2 override) and now
      // recorded on the line in the same write.
      const updated = await updateItem(
        order._id,
        itemId,
        { unitPrice: 8 },
        { userId: String(manager._id), role: "manager", email: String(manager.email) },
      );

      expect(updated.items[0].unitPrice).toBe(8);
      expect(updated.items[0].priceOverrides).toHaveLength(1);
      expect(updated.items[0].priceOverrides[0]).toMatchObject({
        from: 10,
        to: 8,
        by: String(manager.email),
      });
      expect(updated.items[0].priceOverrides[0].at).toBeTruthy();
    });

    it("rejects an illegal transition with 409 (ConflictError)", async () => {
      const waiter = await createWaiter();
      const manager = await createManager();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 1, items: [] }, { userId: String(waiter._id), role: "waiter" });

      // Walk through legal transitions to reach "paid" (placed→preparing→served→paid).
      await advanceStatus(order._id, "preparing", { userId: String(manager._id), role: "manager" });
      await advanceStatus(order._id, "served", { userId: String(manager._id), role: "manager" });
      await advanceStatus(order._id, "paid", { userId: String(manager._id), role: "manager" });

      // "paid" is a terminal state — trying to go back to "preparing" is illegal.
      await expect(
        advanceStatus(order._id, "preparing", { userId: String(manager._id), role: "manager" }),
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it("does not allow a waiter to change status at all (field whitelist)", async () => {
      const waiter = await createWaiter();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 1, items: [] }, { userId: String(waiter._id), role: "waiter" });

      await expect(
        advanceStatus(order._id, "preparing", { userId: String(waiter._id), role: "waiter" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("rejects a kitchen-token that tries to jump straight to 'paid'", async () => {
      const waiter = await createWaiter();
      const kitchen = await createKitchen();
      const menuItem = await addMenuItem();
      const order = await create({ tableNumber: 1, items: [] }, { userId: String(waiter._id), role: "waiter" });

      await expect(
        advanceStatus(order._id, "paid", { userId: String(kitchen._id), role: "kitchen" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("endOfDayReport() — sync vs async agree", () => {
    it("returns identical totals for both implementations", async () => {
      const waiter = await createWaiter();
      const a = await addMenuItem({ price: 10 });
      const b = await addMenuItem({ price: 5 });
      await create({ tableNumber: 1, items: [{ menuItem: String(a._id), quantity: 2 }] }, { userId: String(waiter._id), role: "waiter" });
      await create({ tableNumber: 2, items: [{ menuItem: String(b._id), quantity: 4 }] }, { userId: String(waiter._id), role: "waiter" });

      const sync = await syncReport();
      const asyncRes = await asyncReport();

      expect(sync.orders).toHaveLength(2);
      expect(sync.grandTotal).toBe(40); // 20 + 20
      expect(asyncRes.grandTotal).toBe(sync.grandTotal);
      expect(asyncRes.mode).toBe("async");
    });
  });
});

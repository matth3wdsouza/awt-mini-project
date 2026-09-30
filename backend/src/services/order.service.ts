// Business rules for orders. No req, no res. This is where the
// hard-core logic lives: the state machine and the field-level
// whitelist are both service-layer artefacts (single source of truth).
//
// Field-level authorization: three roles hit the SAME order document, and
// each may write a different subset of its fields. Route-level role checks
// cannot express that, so the whitelist is enforced HERE — a kitchen token
// sending `{ items: [...] }` to a status-only write is rejected with 403,
// NEVER silently dropped.

import mongoose from "mongoose";
import { OrderModel, type Order } from "../models/order.model";
import { MenuItemModel } from "../models/menuItem.model";
import type { Role, OrderStatus } from "../../../shared/types";
import type {
  CreateOrderBody,
  AddOrderItemBody,
  UpdateOrderItemBody,
} from "../../../shared/types";
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ValidationError,
} from "../../../shared/types";

// The transition table lives HERE, in one place, and nowhere else.
// Illegal transitions are rejected (409) by functions that consult it.
export const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  placed: ["preparing"],
  preparing: ["served"],
  served: ["paid"],
  paid: [],
};

export interface Performer {
  userId: string;
  role: Role;
  // Audit name for statusHistory / priceOverrides. The HTTP path always
  // provides it (the JWT carries the email, see auth.service). Service tests
  // may omit it, in which case the user id is recorded instead.
  email?: string;
}

// A hydrated order document as returned by the model — plus the timestamps
// fields that InferSchemaType does not add for `timestamps: true` and the
// `total` virtual (defined on the schema, not the inferred type).
type OrderDoc = mongoose.HydratedDocument<Order> & {
  createdAt?: Date;
  updatedAt?: Date;
  total?: number;
};

// A helper to expand the embedded OrderItem for response serialization.
const toItemResponse = (item: {
  _id?: unknown;
  menuItem?: unknown;
  nameSnapshot: string;
  unitPrice: number;
  quantity: number;
  notes?: string;
  priceOverrides?: Array<{ at: Date; by: string; from: number; to: number }>;
}) => ({
  _id: String(item._id),
  menuItem: String(item.menuItem),
  nameSnapshot: item.nameSnapshot,
  unitPrice: item.unitPrice,
  quantity: item.quantity,
  notes: item.notes ?? "",
  priceOverrides: (item.priceOverrides ?? []).map((o) => ({
    at: o.at.toISOString(),
    by: o.by,
    from: o.from,
    to: o.to,
  })),
});

// ————————————————————————————————————————————————————————————
// create() — snapshot unitPrice/nameSnapshot from the menu at insert time.
//
// Why snapshot and not populate: the menu price can change tomorrow, but a
// placed (or paid) order's total must not move. We copy the price into the
// embedded item at the moment it is added. See DESIGN.md.
// ————————————————————————————————————————————————————————————
export async function create(
  data: CreateOrderBody,
  performer: Performer,
) {
  if (
    typeof data.tableNumber !== "number" ||
    isNaN(data.tableNumber) ||
    data.tableNumber < 1
  ) {
    throw new ValidationError("tableNumber must be a positive number");
  }

  if (!Array.isArray(data.items)) {
    throw new ValidationError("items must be an array");
  }

  // Every menuItem must exist and be available before we snapshot prices.
  const menuIds = data.items.map((i) => i.menuItem);
  for (const id of menuIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new NotFoundError("MenuItem");
    }
  }

  const menuItems = await MenuItemModel.find({ _id: { $in: menuIds } });
  const byId = new Map(menuItems.map((m) => [String(m._id), m]));

  const items = data.items.map((line) => {
    const item = byId.get(line.menuItem);
    if (!item) {
      throw new NotFoundError("MenuItem");
    }
    // Exists but cannot be ordered right now — a conflict, not a not-found.
    // Mirrors addItem(): 404 missing, 409 unavailable (consistent HTTP story).
    if (item.available === false) {
      throw new ConflictError("MenuItem is not available");
    }
    if (typeof line.quantity !== "number" || !Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new ValidationError("quantity must be a positive integer");
    }
    return {
      menuItem: item._id,
      nameSnapshot: item.name,
      unitPrice: item.price,
      quantity: line.quantity,
      notes: line.notes ?? "",
    };
  });

  const order = new OrderModel({
    createdBy: performer.userId,
    tableNumber: data.tableNumber,
    status: "placed",
    items,
    statusHistory: [{ status: "placed", at: new Date(), by: performer.email ?? performer.userId }],
  });

  await order.save();
  return responseOrder(order);
}

// ————————————————————————————————————————————————————————————
// list() — kitchen board feed, filtered by status.
// All authenticated roles may read; no ownership scoping on reads.
// ————————————————————————————————————————————————————————————
export async function list(status?: OrderStatus) {
  const filter = status ? { status } : {};
  const orders = await OrderModel.find(filter)
    .sort({ placedAt: 1 })
    .populate("createdBy", "email");
  return orders.map(responseOrder);
}

// ————————————————————————————————————————————————————————————
// getById()
// ————————————————————————————————————————————————————————————
export async function getById(id: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new NotFoundError("Order");
  }
  const order = await OrderModel.findById(id).populate("createdBy", "email");
  if (!order) throw new NotFoundError("Order");
  return responseOrder(order);
}

// ————————————————————————————————————————————————————————————
// addItem() — push an embedded subdocument (snapshotting the price).
// ————————————————————————————————————————————————————————————
export async function addItem(
  orderId: string,
  data: AddOrderItemBody,
  performer: Performer,
) {
  const order = await requireOrder(orderId);

  if (!canWaiterEdit(order, performer, "add item")) {
    throw new ForbiddenError("Cannot modify items");
  }

  if (typeof data.quantity !== "number" || !Number.isInteger(data.quantity) || data.quantity < 1) {
    throw new ValidationError("quantity must be a positive integer");
  }

  const menuItemId = data.menuItem;
  if (!mongoose.Types.ObjectId.isValid(menuItemId)) {
    throw new NotFoundError("MenuItem");
  }
  const menuItem = await MenuItemModel.findById(menuItemId);
  if (!menuItem) throw new NotFoundError("MenuItem");

  if (menuItem.available === false) {
    throw new ConflictError("MenuItem is not available");
  }

  order.items.push({
    menuItem: menuItem._id,
    nameSnapshot: menuItem.name,
    unitPrice: menuItem.price,
    quantity: data.quantity,
    notes: data.notes ?? "",
  });
  await order.save();

  return responseOrder(order);
}

// ————————————————————————————————————————————————————————————
// Subdocument update strategies — TWO implementations for the same write:
//
//  (a) updateItemHydrate() — "load, edit, save": fetch the whole order,
//      mutate the target line via doc.items.id(itemId), then order.save().
//      Mongoose writes the ENTIRE document back. Under concurrent edits of
//      the same order the second save() hits the versionKey (__v) guard and
//      raises VersionError — the second waiter's change is REJECTED, not
//      merged (proven by scripts/bench.ts). No silent clobber, but no merge:
//      the loser must re-read and retry, or their edit silently never lands.
//
//  (b) updateItem() — "atomic positional": a single updateOne with the `$`
//      positional operator touches ONLY the edited line's fields. No
//      whole-document read-modify-write, so concurrent edits to other
//      lines/fields survive.
//
// Concurrency argument (DESIGN.md): (b) is correct under concurrent
// requests on the same order. This is the live path. (a) exists here for
// the required benchmark — run both on a loaded order set, and (a) is
// measurably faster on an idle DB (one round-trip, thinner) but loses the
// race under concurrency. Benchmark numbers land in MODULES.md.
// ————————————————————————————————————————————————————————————

// Per-role field whitelist for a line edit (brief §6 — the field-level
// authorization shape). Each role may write a different subset:
//
//   quantity / notes  — any item-editing role (waiter while placed, manager)
//   unitPrice         — MANAGERS ONLY. The brief grants manager "everything,
//                       including ... discounts"; a discount is implemented
//                       as a manager override of the snapshot price. Waiters
//                       may "touch unitPrice" never, kitchen never "change
//                       any price" — both get 403, not a silent drop.
//   menuItem / nameSnapshot  — never client-settable; the snapshot is sacred.
//
// Both strategies call this so they cannot drift apart.
function validateItemUpdate(data: UpdateOrderItemBody, performer: Performer): {
  quantity?: number;
  notes?: string;
  unitPrice?: number;
} {
  if (data.quantity !== undefined) {
    if (typeof data.quantity !== "number" || !Number.isInteger(data.quantity) || data.quantity < 1) {
      throw new ValidationError("quantity must be a positive integer");
    }
  }
  if (data.notes !== undefined && typeof data.notes !== "string") {
    throw new ValidationError("notes must be a string");
  }
  if (data.unitPrice !== undefined) {
    if (performer.role !== "manager") {
      throw new ForbiddenError("Only managers may adjust unitPrice");
    }
    if (typeof data.unitPrice !== "number" || isNaN(data.unitPrice) || data.unitPrice < 0) {
      throw new ValidationError("unitPrice must be a non-negative number");
    }
  }
  const updates: { quantity?: number; notes?: string; unitPrice?: number } = {};
  if (data.quantity !== undefined) updates.quantity = data.quantity;
  if (data.notes !== undefined) updates.notes = data.notes;
  if (data.unitPrice !== undefined) updates.unitPrice = data.unitPrice;
  return updates;
}

// Strategy (a) — load, edit, save. Kept as the benchmark/evidence path.
export async function updateItemHydrate(
  orderId: string,
  itemId: string,
  data: UpdateOrderItemBody,
  performer: Performer,
) {
  const order = await requireOrder(orderId);

  if (!canWaiterEdit(order, performer, "edit item")) {
    throw new ForbiddenError("Cannot modify items");
  }

  const target = order.items.id(itemId);
  if (!target) throw new NotFoundError("OrderItem");

  const updates = validateItemUpdate(data, performer);

  if (updates.quantity !== undefined) target.quantity = updates.quantity;
  if (updates.notes !== undefined) target.notes = updates.notes;
  if (updates.unitPrice !== undefined) {
    // Manager discount override — recorded on the line itself so the audit
    // trail survives (DESIGN.md §2), same entry shape as the atomic path.
    target.priceOverrides.push({
      at: new Date(),
      by: performer.email ?? performer.userId,
      from: target.unitPrice,
      to: updates.unitPrice,
    });
    target.unitPrice = updates.unitPrice;
  }

  await order.save();
  return responseOrder(order);
}

// Strategy (b) — atomic positional update. The LIVE path (concurrency-safe).
export async function updateItem(
  orderId: string,
  itemId: string,
  data: UpdateOrderItemBody,
  performer: Performer,
) {
  const order = await requireOrder(orderId);

  if (!canWaiterEdit(order, performer, "edit item")) {
    throw new ForbiddenError("Cannot modify items");
  }

  const target = order.items.id(itemId);
  if (!target) throw new NotFoundError("OrderItem");

  const updates = validateItemUpdate(data, performer);

  if (Object.keys(updates).length > 0) {
    const $set: Record<string, unknown> = {};
    const $push: Record<string, unknown> = {};
    if (updates.quantity !== undefined) $set["items.$.quantity"] = updates.quantity;
    if (updates.notes !== undefined) $set["items.$.notes"] = updates.notes;
    if (updates.unitPrice !== undefined) {
      $set["items.$.unitPrice"] = updates.unitPrice;
      // Same atomic operation: the `$` in both keys refers to the same
      // matched line, so the discount AND its audit entry land in one
      // updateOne (concurrency-safe like the edit itself).
      $push["items.$.priceOverrides"] = {
        at: new Date(),
        by: performer.email ?? performer.userId,
        from: target.unitPrice,
        to: updates.unitPrice,
      };
    }

    const result = await OrderModel.updateOne(
      { _id: order._id, "items._id": itemId },
      { $set, ...(Object.keys($push).length > 0 ? { $push } : {}) },
    );
    if (result.matchedCount === 0) throw new NotFoundError("OrderItem");
  }

  return getById(orderId);
}

// ————————————————————————————————————————————————————————————
// removeItem() — pull an embedded subdocument.
// ————————————————————————————————————————————————————————————
export async function removeItem(
  orderId: string,
  itemId: string,
  performer: Performer,
) {
  const order = await requireOrder(orderId);

  if (!canWaiterEdit(order, performer, "remove item")) {
    throw new ForbiddenError("Cannot modify items");
  }

  // The line must exist BEFORE the pull. This matters because the order schema
  // sets `timestamps: true`, and Mongoose bumps `updatedAt` on every
  // updateOne — so a $pull that matches nothing still reports
  // modifiedCount === 1. Guarding on modifiedCount would make a repeat delete
  // of the same line return 204 instead of 404. Test the in-memory document we
  // already loaded instead.
  if (!order.items.id(itemId)) throw new NotFoundError("OrderItem");

  await OrderModel.updateOne(
    { _id: order._id },
    { $pull: { items: { _id: itemId } } },
  );
}

// ————————————————————————————————————————————————————————————
// advanceStatus() — consult VALID_TRANSITIONS, record who+when,
// reject illegal with 409. Field whitelist per role.
// ————————————————————————————————————————————————————————————
export async function advanceStatus(
  orderId: string,
  nextStatus: OrderStatus,
  performer: Performer,
) {
  if (!["placed", "preparing", "served", "paid"].includes(nextStatus)) {
    throw new ValidationError("Invalid status");
  }

  const order = await requireOrder(orderId);

  const allowed = statusAllowedFor(performer.role);
  if (!allowed.includes(nextStatus)) {
    throw new ForbiddenError("Role cannot set this status");
  }

  const legal = VALID_TRANSITIONS[order.status];
  if (!legal.includes(nextStatus)) {
    throw new ConflictError(
      `Illegal transition from "${order.status}" to "${nextStatus}"`,
    );
  }

  order.status = nextStatus;
  order.statusHistory.push({
    status: nextStatus,
    at: new Date(),
    by: performer.email ?? performer.userId,
  });
  await order.save();

  return responseOrder(order);
}

// ————————————————————————————————————————————————————————————
// endOfDayReport() — TWO implementations for the event-loop evidence.
//
//  (a) syncReport: loops over EVERY order synchronously in a plain JS loop,
//      accumulating totals. This BLOCKS the event loop — while it runs, the
//      kitchen board's polling requests queue up and the UI visibly stalls.
//
//  (b) asyncReport: hands the same computation to the DATABASE as an
//      aggregation pipeline ($project subtotal -> $reduce over items). The
//      server sends one command and yields; MongoDB does the summing off the
//      event loop, so polling continues to be serviced concurrently.
//
//  Both return identical data. The difference is WHERE the work happens —
//  in the server's JS thread (blocking) vs in the database (non-blocking).
//  The in-app timing evidence belongs to MODULES.md / the report endpoint.
// ————————————————————————————————————————————————————————————
export interface ReportRow {
  tableNumber: number;
  total: number;
  items: number;
}

export async function syncReport(): Promise<{ orders: ReportRow[]; grandTotal: number; mode: "sync" }> {
  const docs = await OrderModel.find({});
  const rows: ReportRow[] = [];
  let grandTotal = 0;
  for (const doc of docs) {
    // Deliberately synchronous accumulation — no awaiting inside the loop.
    const total = doc.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
    rows.push({
      tableNumber: doc.tableNumber,
      total,
      items: doc.items.length,
    });
    grandTotal += total;
  }
  return { orders: rows, grandTotal, mode: "sync" };
}

export async function asyncReport(): Promise<{ orders: ReportRow[]; grandTotal: number; mode: "async" }> {
  // One aggregation command; the database (not the JS thread) does the work.
  const rows = await OrderModel.aggregate<ReportRow>([
    {
      $project: {
        _id: 0,
        tableNumber: 1,
        items: { $size: "$items" },
        total: {
          $reduce: {
            input: "$items",
            initialValue: 0,
            in: { $add: ["$$value", { $multiply: ["$$this.unitPrice", "$$this.quantity"] }] },
          },
        },
      },
    },
  ]);
  const grandTotal = rows.reduce((s, r) => s + r.total, 0);
  return { orders: rows, grandTotal, mode: "async" };
}

// ————————————————————————————————————————————————————————————
// Internal helpers
// ————————————————————————————————————————————————————————————

async function requireOrder(id: string): Promise<OrderDoc> {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new NotFoundError("Order");
  }
  const order = await OrderModel.findById(id);
  if (!order) throw new NotFoundError("Order");
  return order as OrderDoc;
}

// Own-scope rule: a waiter may only modify items on an order they created,
// and only while the order is still `placed`. Managers may always modify
// items. Kitchen never modifies items (the route guards protect that, but
// this is defence in depth).
function canWaiterEdit(order: OrderDoc, performer: Performer, action: string) {
  if (performer.role === "manager") return true;
  if (performer.role === "kitchen") return false;
  // waiter
  if (String(order.createdBy) !== performer.userId) {
    throw new ForbiddenError(`Cannot ${action} on another waiter's order`);
  }
  if (order.status !== "placed") {
    throw new ForbiddenError("Items can only be changed while the order is 'placed'");
  }
  return true;
}

// Field-level whitelist for the status write, per role.
//   waiter  — cannot change status at all
//   kitchen — may only advance placed → preparing → served
//   manager — may do everything, including paid
function statusAllowedFor(role: Role): OrderStatus[] {
  switch (role) {
    case "kitchen":
      return ["preparing", "served"];
    case "manager":
      return ["placed", "preparing", "served", "paid"];
    case "waiter":
    default:
      return [];
  }
}

// Serialize a Mongoose order document into the shared OrderDoc shape,
// expanding the embedded subdocuments and the virtual `total`. createdBy is
// sometimes populated (reads — the kitchen board names the waiter) and
// sometimes a bare ObjectId (writes), so handle both.
function responseOrder(order: OrderDoc) {
  const createdBy: unknown = order.createdBy;
  const populated =
    typeof createdBy === "object" &&
    createdBy !== null &&
    typeof (createdBy as { email?: unknown }).email === "string";

  return {
    _id: String(order._id),
    createdBy: String(populated ? (createdBy as { _id: unknown })._id : createdBy),
    createdByEmail: populated ? (createdBy as { email: string }).email : undefined,
    tableNumber: order.tableNumber,
    status: order.status,
    items: (order.items ?? []).map(toItemResponse),
    placedAt: order.placedAt.toISOString(),
    statusHistory: (order.statusHistory ?? []).map((h) => ({
      status: h.status,
      at: h.at.toISOString(),
      by: h.by,
    })),
    createdAt: order.createdAt?.toISOString(),
    updatedAt: order.updatedAt?.toISOString(),
    total: order.total ?? 0,
  };
}
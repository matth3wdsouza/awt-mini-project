import mongoose, { Schema, InferSchemaType } from "mongoose";

// OrderItem is EMBEDDED inside Order — the hard core of this project:
// subdocument CRUD inside a parent document, price snapshotting, and
// both update strategies (doc.items.id().save() and $ positional op).
const orderItemSchema = new Schema(
  {
    menuItem: {
      type: Schema.Types.ObjectId,
      ref: "MenuItem",
      required: true,
    },
    nameSnapshot: {
      type: String,
      required: true,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: [0, "unitPrice cannot be negative"],
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, "quantity must be at least 1"],
    },
    notes: {
      type: String,
      default: "",
    },
    // Audit trail for manager discount overrides (DESIGN.md §2). The entry is
    // written in the SAME write that changes unitPrice — strategy (a) hydrates
    // and pushes, strategy (b) $push-es inside the one atomic updateOne.
    priceOverrides: {
      type: [
        new Schema(
          {
            at: { type: Date, default: Date.now },
            by: { type: String, required: true }, // email (or id) of the manager
            from: { type: Number, required: true },
            to: { type: Number, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  {
    _id: true, // each embedded item gets its own _id (needed for subdoc targeting)
  },
);

// Status history: the audit requirement ("every status transition
// records who performed it"). Each entry names a user.
const statusHistoryEntry = new Schema(
  {
    status: {
      type: String,
      enum: ["placed", "preparing", "served", "paid"],
      required: true,
    },
    at: {
      type: Date,
      default: Date.now,
    },
    by: {
      // Audit name, snapshotted at write time: the performer's email when the
      // request came over HTTP (JWT carries it), the performer's id otherwise.
      // A frozen name — later renames never rewrite history (DESIGN.md §2).
      type: String,
      required: true,
    },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    // Owner — needed by the ownership middleware (IDOR guard): cross-waiter
    // WRITES are rejected by comparing this against req.user.sub. Reads stay
    // open across waiters by design (see DESIGN.md / SECURITY.md).
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    tableNumber: {
      type: Number,
      required: true,
      min: [1, "tableNumber must be at least 1"],
    },
    status: {
      type: String,
      enum: ["placed", "preparing", "served", "paid"],
      default: "placed",
    },
    items: {
      type: [orderItemSchema],
      default: [],
    },
    placedAt: {
      type: Date,
      default: Date.now,
    },
    statusHistory: {
      type: [statusHistoryEntry],
      default: [],
    },
  },
  {
    timestamps: true,
  },
);

// virtual `total` — sum of unitPrice * quantity across items.
// total is NEVER stored; it is derived on the fly.
orderSchema.virtual("total").get(function () {
  return this.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
});

// Ensure the total virtual is serialised to JSON.
orderSchema.set("toJSON", { virtuals: true });

// Indexes (brief §11 CO4). Each serves the hot query named in DESIGN.md §1.
// Tests use mongodb-memory-server, which builds these automatically via
// Mongoose autoIndex.
orderSchema.index({ status: 1, placedAt: 1 }); // kitchen board: filter by status, sort by age
orderSchema.index({ createdBy: 1 }); // ownership middleware: cross-waiter write guard
orderSchema.index({ tableNumber: 1 }); // the natural table key

export type Order = InferSchemaType<typeof orderSchema>;
export type OrderItem = InferSchemaType<typeof orderItemSchema>;

export const OrderModel = mongoose.model("Order", orderSchema);

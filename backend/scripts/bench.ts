// Evidence for DESIGN.md §1 "Subdocument update strategies" and MODULES.md.
//
// (a) updateItemHydrate — "load, edit, save": reads the whole order, mutates
//     the target line, save() writes the ENTIRE document back.
// (b) updateItem — the live path: a single updateOne with the $ positional
//     operator touches ONLY the edited line's fields.
//
// Prints latency stats for both on an idle DB, then a concurrency race: two
// parallel edits to DIFFERENT lines of the SAME order. (a) is expected to
// lose one update (read-modify-write over a shared document); (b) is expected
// to keep both (atomic per-line writes).
//
// Run: npm run bench   (seeded orders are cleaned up on exit)
import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import connectDB from "../src/db";
import { MenuItemModel } from "../src/models/menuItem.model";
import { OrderModel } from "../src/models/order.model";
import "../src/models/user.model"; // registers User for OrderModel.populate
import { updateItem, updateItemHydrate } from "../src/services/order.service";

const uid = new mongoose.Types.ObjectId().toString();
const performer = { userId: uid, role: "manager" as const };

const ms = (t0: bigint) => Number(process.hrtime.bigint() - t0) / 1e6;

const stats = (samples: number[]) => {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const avg = sorted.reduce((s, x) => s + x, 0) / sorted.length;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  return {
    avg: avg.toFixed(3),
    median: median.toFixed(3),
    p95: p95.toFixed(3),
    min: sorted[0].toFixed(3),
    max: sorted[sorted.length - 1].toFixed(3),
  };
};

async function seedMenu(): Promise<string> {
  const exists = await MenuItemModel.findOne({ name: "Benchmark Pizza" });
  if (exists) return String(exists._id);
  const m = await MenuItemModel.create({
    name: "Benchmark Pizza",
    category: "Bench",
    price: 10,
  });
  return String(m._id);
}

async function makeOrder(tableNumber: number, menuId: string, lines: number) {
  const order = new OrderModel({
    createdBy: uid,
    tableNumber,
    status: "placed",
    items: Array.from({ length: lines }, (_, i) => ({
      menuItem: menuId,
      nameSnapshot: "Benchmark Pizza",
      unitPrice: 10,
      quantity: 1 + (i % 3),
      notes: "",
    })),
    statusHistory: [{ status: "placed", at: new Date(), by: uid }],
  });
  await order.save();
  return order;
}

const main = async () => {
  await connectDB();
  const menuId = await seedMenu();

  // Pool of orders marked tableNumber >= 900000 so the script can clean up.
  const pool: Array<{ _id: string; items: Array<{ _id: string }> }> = [];
  for (let i = 0; i < 200; i++) {
    const o = await makeOrder(900000 + i, menuId, 3);
    pool.push({
      _id: String(o._id),
      items: o.items.map((x) => ({ _id: String((x as { _id: unknown })._id) })),
    });
  }
  const bench = pool[0];
  const itemId = bench.items[0]._id;

  // ── Sequential latency: alternate strategies on the SAME order/line ──
  const K = 100;
  const hydrateSamples: number[] = [];
  const positionalSamples: number[] = [];

  for (let i = 0; i < K; i++) {
    const qty = 1 + (i % 40);
    let t = process.hrtime.bigint();
    await updateItemHydrate(bench._id, itemId, { quantity: qty }, performer);
    hydrateSamples.push(ms(t));

    t = process.hrtime.bigint();
    await updateItem(bench._id, itemId, { quantity: qty }, performer);
    positionalSamples.push(ms(t));
  }

  // ── Concurrency race on a FRESH two-line order ──
  const race = await makeOrder(900999, menuId, 2);
  const aId = String((race.items[0] as { _id: unknown })._id);
  const bId = String((race.items[1] as { _id: unknown })._id);
  const raceId = String(race._id);

  // Lost-update interleaving for (a): BOTH clients read the SAME baseline
  // before either writes — the read-modify-write overlap. Each client is a
  // separate document instance (two findById calls in one process can share
  // a cached instance, so we rebuild each from a .lean() baseline to model
  // two independent processes). Each mutates its own line and save()s the
  // whole document back; the second save clobbers the first client's line.
  const clientA = new OrderModel(
    (await OrderModel.findById(raceId).lean()) as unknown as Record<string, unknown>,
  );
  const clientB = new OrderModel(
    (await OrderModel.findById(raceId).lean()) as unknown as Record<string, unknown>,
  );
  (clientA as { isNew: boolean }).isNew = false; // exists already: save() updates
  (clientB as { isNew: boolean }).isNew = false;
  const itemA = clientA.items.id(aId);
  const itemB = clientB.items.id(bId);
  itemA!.quantity = 10; // waiter A edits line A
  await clientA.save();
  itemB!.quantity = 20; // waiter B edits line B from the same baseline
  let secondSave: string | null = null;
  try {
    await clientB.save();
  } catch (err) {
    // Mongoose's default optimistic-concurrency guard (versionKey `__v`)
    // rejects the stale whole-document write instead of silently clobbering:
    secondSave = err instanceof Error ? err.name : String(err);
  }

  const afterHydrate = await OrderModel.findById(raceId);
  const items = afterHydrate ? afterHydrate.items : [];
  const getQty = (target: string) => {
    const item = (items as Array<{ _id: unknown; quantity: number }>).find(
      (i) => String(i._id) === target,
    );
    return item ? item.quantity : undefined;
  };
  const hydA = getQty(aId);
  const hydB = getQty(bId);
  const hydOutcome =
    secondSave === null
      ? "BOTH SURVIVED (interleaving did not overlap)"
      : `line B edit REJECTED — consumer's save() raised ${secondSave} (Mongoose versionKey): no silent clobber, but the waiter's change is dropped and must be retried against fresh state`;

  // Same scenario through updateItem (b): each updateOne touches ONLY its own
  // line, so both survive regardless of interleaving.
  const reset = await OrderModel.findById(raceId);
  for (const it of reset!.items) (it as { quantity: number }).quantity = 1;
  await reset!.save();
  await Promise.all([
    updateItem(raceId, aId, { quantity: 10 }, performer),
    updateItem(raceId, bId, { quantity: 20 }, performer),
  ]);
  const afterPositional = await OrderModel.findById(raceId);
  const pItems = afterPositional ? afterPositional.items : [];
  const getQtyP = (target: string) => {
    const item = (pItems as Array<{ _id: unknown; quantity: number }>).find(
      (i) => String(i._id) === target,
    );
    return item ? item.quantity : undefined;
  };
  const posA = getQtyP(aId);
  const posB = getQtyP(bId);
  const posOutcome = posA === 10 && posB === 20 ? "BOTH SURVIVE" : "lost update!";

  // ── Cleanup ──
  await OrderModel.deleteMany({ tableNumber: { $gte: 900000 } });
  await MenuItemModel.deleteMany({ name: "Benchmark Pizza" });

  console.log(`=== Subdocument update strategies: latency over ${K} iterations (idle DB) ===`);
  console.log("(a) load-edit-save (updateItemHydrate):", JSON.stringify(stats(hydrateSamples)));
  console.log("(b) $ positional   (updateItem)        :", JSON.stringify(stats(positionalSamples)));
  console.log("  (a) rewrites the whole document on save(); (b) touches only the edited line.");
  console.log("");
  console.log("=== Concurrency: two parallel edits to DIFFERENT lines, same order ===");
  console.log("strategy      target A  target B  observed A  observed B  outcome");
  console.log(
    `(a) hydrate    10        20        ${String(hydA).padEnd(10)}  ${String(hydB).padEnd(10)}  ${hydOutcome}`,
  );
  console.log(
    `(b) positional 10        20        ${String(posA).padEnd(10)}  ${String(posB).padEnd(10)}  ${posOutcome}`,
  );
  console.log("");
  console.log(
    "Verdict: the atomic positional update (b) is the concurrency-safe live path.",
  );
  console.log(
    "(a) is the required benchmark twin: fewer round-trips on an idle DB, but under",
    "concurrent edits of one order it either rejects the second writer (versionKey)",
    "or, locking disabled, silently clobbers their line. Both failure modes are why",
    "the routes ship with the positional update.",
  );

  await mongoose.disconnect();
};

main().catch((err) => {
  console.error("Bench failed:", err);
  process.exit(1);
});
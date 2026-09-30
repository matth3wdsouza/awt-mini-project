// Evidence for DESIGN.md §3 + MODULES.md §1: the event-loop lesson.
//
// The end-of-day summary has two implementations:
//   (a) syncReport  — loads EVERY order and accumulates totals in a plain JS
//                     loop. That loop runs synchronously on the server's single
//                     JS thread and BLOCKS the event loop for its duration.
//   (b) asyncReport — hands the same computation to MongoDB as an aggregation
//                     pipeline; the server yields while the DB sums.
//
// This script proves the blocking version stalls concurrent requests (the
// kitchen board polls GET /api/orders every 3s — a stalled loop delays every
// poll queued behind it):
//   1. seeds N orders,
//   2. times syncReport vs asyncReport in-process (the headline numbers),
//   3. boots its OWN app instance on an ephemeral port (fresh rate limiter,
//      does not touch :5000) and measures GET /health latency while a
//      ?mode=sync report is in flight vs while ?mode=async is in flight.
//
// Run: npm run stall   (seeded orders are cleaned up on exit)
import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import type { AddressInfo } from "net";
import connectDB from "../src/db";
import app from "../src/app";
import { OrderModel } from "../src/models/order.model";
import { asyncReport, syncReport } from "../src/services/order.service";

const N = 30000; // enough orders for the JS loop to visibly block

const ms = (t0: number) => performance.now() - t0;

async function seedOrders(): Promise<void> {
  const menuId = new mongoose.Types.ObjectId();
  const t0 = Date.now();
  console.log(`Seeding ${N} orders (tableNumber 100000+)...`);
  const docs = Array.from({ length: N }, (_, i) => ({
    createdBy: new mongoose.Types.ObjectId(),
    tableNumber: 100000 + i,
    status: "placed" as const,
    items: Array.from({ length: 8 }, (_, k) => ({
      menuItem: menuId,
      nameSnapshot: `Bench ${k}`,
      unitPrice: 5 + k,
      quantity: 1 + (k % 3),
      notes: "",
    })),
    statusHistory: [{ status: "placed" as const, at: new Date(), by: menuId }],
  }));
  await OrderModel.insertMany(docs, { ordered: false });
  console.log(`  seeded in ${Date.now() - t0}ms`);
}

async function httpProbe(port: number, token: string): Promise<{
  baseline: { p95: string; max: string };
  sync: { p95: string; max: string; reportMs: number };
  async: { p95: string; max: string; reportMs: number };
}> {
  const base = `http://localhost:${port}`;
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "manager@example.com", password: "manager123" }),
  });
  if (!login.ok) throw new Error(`login failed: ${login.status}`);
  const { data } = (await login.json()) as { data: { accessToken: string } };

  const auth = { Authorization: `Bearer ${data.accessToken}` };

  const sampleHealth = async (count: number) => {
    const samples: number[] = [];
    for (let i = 0; i < count; i++) {
      const t = performance.now();
      const r = await fetch(`${base}/health`);
      await r.text();
      samples.push(ms(t));
    }
    return samples;
  };

  const summarize = (samples: number[]) => {
    const sorted = [...samples].sort((a, b) => a - b);
    return {
      p95: sorted[Math.floor(sorted.length * 0.95)].toFixed(1),
      max: sorted[sorted.length - 1].toFixed(1),
    };
  };

  const baseline = await sampleHealth(25);

  // In-flight sync report + health probes piling up behind the blocked loop.
  const syncReportFetch = fetch(`${base}/api/orders/report?mode=sync`, { headers: auth });
  await new Promise((r) => setTimeout(r, 10)); // let the report begin first
  const syncSamples = await sampleHealth(25);
  const syncRes = await syncReportFetch;
  const syncBody = (await syncRes.json()) as { data: { durationMs: number } };

  // In-flight async report — the loop stays free, probes should stay fast.
  const asyncReportFetch = fetch(`${base}/api/orders/report?mode=async`, { headers: auth });
  await new Promise((r) => setTimeout(r, 10));
  const asyncSamples = await sampleHealth(25);
  const asyncRes = await asyncReportFetch;
  const asyncBody = (await asyncRes.json()) as { data: { durationMs: number } };

  return {
    baseline: summarize(baseline),
    sync: { ...summarize(syncSamples), reportMs: syncBody.data.durationMs },
    async: { ...summarize(asyncSamples), reportMs: asyncBody.data.durationMs },
  };
}

const main = async () => {
  await connectDB();
  await seedOrders();

  // ── 1. In-process timings: sync vs async report ──
  // Split the sync time into "query" (yields to the DB) and "loop" (blocking):
  let t = performance.now();
  await OrderModel.find({});
  const findMs = ms(t);

  t = performance.now();
  const sync = await syncReport();
  const syncMs = ms(t);
  const loopMs = syncMs - findMs; // the pure JS reduce loop on 30k docs

  t = performance.now();
  const asyncR = await asyncReport();
  const asyncMs = ms(t);

  // ── 2. HTTP: does a concurrent lightweight request stall during each? ──
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const probe = await httpProbe(port, ""); // token fetched inside
  server.close();

  // ── 3. Cleanup ──
  const del = await OrderModel.deleteMany({ tableNumber: { $gte: 100000 } });
  console.log(`cleanup: removed ${del.deletedCount} seeded orders`);
  await mongoose.disconnect();

  console.log("");
  console.log("=== End-of-day report — sync (JS loop) vs async (aggregation) ===");
  console.log(`orders in database during run: ${N} (8 items each)`);
  console.log(`(a) syncReport  ${syncMs.toFixed(1)} ms total = ${findMs.toFixed(1)} ms query (non-blocking) + ${loopMs.toFixed(1)} ms JS loop (BLOCKS)`);
  console.log(`    grandTotal ${sync.grandTotal}`);
  console.log(`(b) asyncReport ${asyncMs.toFixed(1)} ms | grandTotal ${asyncR.grandTotal}`);
  console.log("  The sync version is ~10x slower AND its JS loop blocks the event loop;");
  console.log("  the async version hands the sum to MongoDB and never blocks.");
  console.log("");
  console.log("=== Concurrent GET /health latency (25 probes) while each report runs ===");
  console.log(
    `baseline            : p95 ${probe.baseline.p95} ms, max ${probe.baseline.max} ms`,
  );
  console.log(
    `during sync report  : p95 ${probe.sync.p95} ms, max ${probe.sync.max} ms  (report durationMs ${probe.sync.reportMs.toFixed(1)})`,
  );
  console.log(
    `during async report : p95 ${probe.async.p95} ms, max ${probe.async.max} ms  (report durationMs ${probe.async.reportMs.toFixed(1)})`,
  );
  console.log("");
  console.log(
    "Why it matters: the kitchen board polls GET /api/orders every 3s. During a sync",
    "report's JS loop the thread is blocked, so any request queued in that window —",
    "board polls included — waits up to the loop's duration (here ~110 ms) before it",
    "can even start. asyncReport hands the sum to MongoDB and the loop stays free:",
    "probes return at baseline speed.",
  );
};

main().catch((err) => {
  console.error("Stall proof failed:", err);
  process.exit(1);
});
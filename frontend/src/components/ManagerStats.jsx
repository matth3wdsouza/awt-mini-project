import { useEffect, useState } from "react";
import { apiJson } from "../api/client";

// End-of-day tiles, fed by GET /api/orders/report — an endpoint that
// already existed, already returns the numbers, and is already
// manager-gated on the server (authorize("manager") in the route, so the
// role check is never just a hidden button — BRIEF §10.4).
//
// The two mode= calls are the point of the last tile. `sync` walks every
// order in a plain JavaScript loop and blocks the event loop while it does;
// `async` hands the identical arithmetic to a MongoDB aggregation. Asking
// for both and showing the two durations turns that claim in
// MODULES.md §1 from prose into something you can watch.
//
// BRIEF §11.3 applies here exactly as it does to every other fetching
// view: a loading state AND an error state, both of which resolve. A
// failure falls back to the manager panels below rather than blocking the
// screen — the bills still need closing even if the report is down.
export default function ManagerStats() {
  const [async_, setAsync_] = useState(null);
  const [sync, setSync] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      apiJson("/orders/report?mode=async"),
      apiJson("/orders/report?mode=sync"),
    ])
      .then(([a, s]) => {
        if (!alive) return; // unmounted mid-flight
        setAsync_(a.data);
        setSync(s.data);
        setError(null);
      })
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));

    return () => {
      alive = false; // don't set state after unmount
    };
  }, []);

  if (loading) return <div className="loading">Loading day summary…</div>;

  if (error) {
    return (
      <div className="banner banner-error" role="status">
        Day summary unavailable: {error}. Bills and menu below still work.
      </div>
    );
  }

  const count = async_?.orders?.length ?? 0;
  const grandTotal = async_?.grandTotal ?? 0;
  const avg = count > 0 ? grandTotal / count : 0;
  const itemCount =
    async_?.orders?.reduce((sum, o) => sum + (o.items ?? 0), 0) ?? 0;

  // Bars are scaled against the slower of the two, so the faster one is
  // always visibly shorter rather than both being clamped to full width.
  const syncMs = sync?.durationMs ?? 0;
  const asyncMs = async_?.durationMs ?? 0;
  const slowest = Math.max(syncMs, asyncMs, 1);
  const pct = (ms) => `${Math.max(2, Math.round((ms / slowest) * 100))}%`;

  const rupee = (n) => `₹${n.toFixed(2)}`;

  return (
    <>
      <div className="stat-row">
        <div className="stat">
          <span className="stat-label">Orders</span>
          <span className="stat-value">{count}</span>
          <span className="stat-sub">{itemCount} line items</span>
        </div>
        <div className="stat">
          <span className="stat-label">Gross revenue</span>
          <span className="stat-value">{rupee(grandTotal)}</span>
          <span className="stat-sub">sum of snapshotted prices</span>
        </div>
        <div className="stat">
          <span className="stat-label">Average order</span>
          <span className="stat-value">{rupee(avg)}</span>
          <span className="stat-sub">across {count} orders</span>
        </div>
        <div className="stat">
          <span className="stat-label">Report path</span>
          <span className="stat-value">{async_?.mode ?? "async"}</span>
          <span className="stat-sub">default is the pipeline</span>
        </div>
      </div>

      {/* Requirement 1: the event-loop decision, measured rather than
          asserted. Same numbers, two very different costs. */}
      <div className="mpanel section">
        <div className="section-title">
          <h3>Event loop — same result, different cost</h3>
          <span className="muted">GET /api/orders/report?mode=…</span>
        </div>
        <div className="perf">
          <div className="perf-row">
            <span className="perf-label">async</span>
            <span className="perf-track">
              <span className="perf-bar" style={{ width: pct(asyncMs) }} />
            </span>
            <span className="perf-value">{asyncMs.toFixed(1)} ms</span>
          </div>
          <div className="perf-row">
            <span className="perf-label">sync</span>
            <span className="perf-track">
              <span
                className="perf-bar perf-blocking"
                style={{ width: pct(syncMs) }}
              />
            </span>
            <span className="perf-value">{syncMs.toFixed(1)} ms</span>
          </div>
        </div>
        <p className="page-head-sub">
          The aggregation does the same arithmetic in the database and never
          blocks the event loop; the JavaScript loop holds it for its whole
          duration. That is why <code>?mode=async</code> is the default.
        </p>
      </div>
    </>
  );
}

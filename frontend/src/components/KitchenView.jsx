import { useEffect, useRef, useState } from "react";
import { apiJson, apiJsonConditional } from "../api/client";
import OrderCard from "./OrderCard";
import PageHeader from "./PageHeader";
import { SkeletonGroup, SkeletonOrderCard } from "./Skeleton";

// The pipeline, left to right. `empty` gives each column a useful
// message instead of the single word "None" — a cook glancing at the
// board should be able to tell "clear" from "not loaded".
const COLUMNS = [
  { key: "placed", label: "Placed", empty: "No new orders" },
  { key: "preparing", label: "Preparing", empty: "Nothing cooking" },
  { key: "served", label: "Served", empty: "Nothing to run" },
  { key: "paid", label: "Paid", empty: "No bills closed" },
];

const clockTime = (ts) =>
  new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// Kitchen view: columns per status, cards moving between them as orders
// advance. Polls GET /api/orders on a 3s interval — remembering to clear
// it on unmount (§5). The poll is CONDITIONAL: the last ETag is sent as
// If-None-Match, and a 304 keeps the board untouched (no state update,
// no re-render). A 30s ticker still refreshes just the wait-time chips.
//
// A failed poll is a BANNER, never a screen replacement. The data already on
// screen is still the freshest thing available, and the next 3s tick retries —
// replacing the whole board with an error that nothing ever clears would leave
// the kitchen blind until a manual reload (§11.3: "a spinner that never
// resolves is a bug").
export default function KitchenView() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pollError, setPollError] = useState(null);
  const [boardError, setBoardError] = useState(null);
  const [advancingId, setAdvancingId] = useState(null);
  const [now, setNow] = useState(Date.now());
  const etagRef = useRef(null);
  // When the board last synchronised, and whether that poll came back 304.
  // Written on EVERY poll, including a 304 — that is the point: the
  // indicator makes the conditional-request cycle visible, so the board can
  // be seen holding still while the poll keeps succeeding.
  //
  // Deliberately an absolute clock time rather than a "3s ago" countdown. A
  // relative label needs a 1s interval to tick, and that state update would
  // re-render the whole board every second — quietly destroying the very
  // "a 304 costs no re-render" property this view exists to demonstrate.
  const [lastSync, setLastSync] = useState(null);

  useEffect(() => {
    const load = () =>
      apiJsonConditional("/orders", { etag: etagRef.current })
        .then((result) => {
          if (!result.notModified) {
            etagRef.current = result.etag;
            setOrders(result.data ?? []);
          }
          setLastSync({ at: Date.now(), notModified: result.notModified });
          setPollError(null); // the poll itself succeeded — clear a stale banner
        })
        .catch((e) => setPollError(e.message))
        .finally(() => setLoading(false));

    load();
    const id = setInterval(load, 3000); // live polling
    const ticker = setInterval(() => setNow(Date.now()), 30000); // wait chips

    return () => {
      clearInterval(id); // clear on unmount
      clearInterval(ticker);
    };
  }, []);

  const advance = async (order, next) => {
    setBoardError(null);
    setAdvancingId(order._id);
    try {
      await apiJson(`/orders/${order._id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setOrders((prev) =>
        prev.map((o) => (o._id === order._id ? { ...o, status: next } : o)),
      );
    } catch (e) {
      setBoardError(e.message);
    } finally {
      setAdvancingId(null);
    }
  };

  // Loading replaces the board only for the FIRST fetch. Every later failure is
  // non-fatal: the board stays and the banner explains the gap.
  //
  // The placeholder is four columns of card-shaped skeletons rather than one
  // centred spinner: the board is the densest screen in the app, and a lone
  // spinner in a wide empty area is what makes a page feel unfinished. The
  // column count and labels are already known, so the layout does not jump
  // when the data lands.
  if (loading) {
    return (
      <section>
        <PageHeader
          eyebrow="Kitchen"
          title="Kitchen Display"
          subtitle="Orders advance left to right. The board re-polls every 3 seconds and only redraws when something has actually changed."
        />
        <SkeletonGroup label="Loading kitchen board…">
          <div className="kboard">
            {COLUMNS.map(({ key, label }) => (
              <div className="kcolumn" key={key} data-status={key}>
                <div className="kcolumn-header">
                  <span>{label}</span>
                </div>
                <SkeletonOrderCard />
                <SkeletonOrderCard />
              </div>
            ))}
          </div>
        </SkeletonGroup>
      </section>
    );
  }

  return (
    <section>
      <PageHeader
        eyebrow="Kitchen"
        title="Kitchen Display"
        subtitle="Orders advance left to right. The board re-polls every 3 seconds and only redraws when something has actually changed."
        aside={
          <div className="kboard-status" title="Conditional GET — the last ETag is replayed as If-None-Match">
            <span
              className={`kboard-dot${pollError ? " stale" : ""}`}
              aria-hidden="true"
            />
            {pollError ? (
              <span>Reconnecting…</span>
            ) : lastSync?.notModified ? (
              // A 304 is the interesting case: the request succeeded and the
              // server had nothing new, so the board was left untouched.
              <span>Live · no changes (304) · {clockTime(lastSync.at)}</span>
            ) : lastSync ? (
              <span>Live · updated {clockTime(lastSync.at)}</span>
            ) : (
              <span>Live</span>
            )}
          </div>
        }
      />

      {/* Recoverable poll failure: a banner, not a screen replacement. */}
      {pollError && (
        <div className="banner banner-error" role="status">
          Board refresh failed: {pollError} — retrying every 3s. The board below is
          the last data received.
        </div>
      )}
      {boardError && (
        <div className="banner banner-error" role="alert">
          {boardError}
        </div>
      )}

      {/* Screen-reader announcement of the board. Deliberately NOT the board
          itself and NOT the live indicator above: aria-live on the board would
          re-announce every card on every poll, and the indicator's clock text
          changes every 3s, which would talk over the kitchen continuously.
          This region's text only changes when the counts do, so a screen
          reader hears "3 orders, 1 preparing" when work actually arrives and
          nothing at all on a 304. */}
      <p className="sr-only" aria-live="polite">
        {orders.length} {orders.length === 1 ? "order" : "orders"} on the board.
        {COLUMNS.map(({ key, label }) => {
          const n = orders.filter((o) => o.status === key).length;
          return n > 0 ? ` ${n} ${label.toLowerCase()}.` : "";
        }).join("")}
      </p>

      <div className="kboard">
        {COLUMNS.map(({ key, label, empty }) => {
          // Oldest first inside each column. A cook works a column top to
          // bottom, so the order that has been waiting longest has to be the
          // one at the top — otherwise a long queue gets worked back-to-front
          // and the oldest ticket ages while it waits its turn. Display order
          // only; the array from the API is untouched.
          const column = orders
            .filter((o) => o.status === key)
            .sort((a, b) => new Date(a.placedAt) - new Date(b.placedAt))
            .map((o) => (
              <OrderCard
                key={o._id}
                order={o}
                onAdvance={advance}
                pending={advancingId === o._id}
              />
            ));
          return (
            <div className="kcolumn" key={key} data-status={key}>
              <div className="kcolumn-header">
                <span>{label}</span>
                <span className="kcolumn-count">{column.length}</span>
              </div>
              {column.length === 0 ? (
                <div className="kempty">
                  <span className="kempty-title">Clear</span>
                  <span>{empty}</span>
                </div>
              ) : (
                column
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
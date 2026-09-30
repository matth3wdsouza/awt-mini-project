import { useEffect, useRef, useState } from "react";
import { apiJson, apiJsonConditional } from "../api/client";
import OrderCard from "./OrderCard";

const COLUMNS = ["placed", "preparing", "served", "paid"];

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

  useEffect(() => {
    const load = () =>
      apiJsonConditional("/orders", { etag: etagRef.current })
        .then((result) => {
          if (!result.notModified) {
            etagRef.current = result.etag;
            setOrders(result.data ?? []);
          }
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
  if (loading) return <div className="loading">Loading kitchen board…</div>;

  return (
    <section>
      <h2>Kitchen Display</h2>
      {pollError && (
        <div className="error">
          Board refresh failed: {pollError} — retrying every 3s.
        </div>
      )}
      {boardError && <div className="error">{boardError}</div>}
      <div className="kboard">
        {COLUMNS.map((status) => {
          const column = orders
            .filter((o) => o.status === status)
            .map((o) => (
              <OrderCard
                key={o._id}
                order={o}
                onAdvance={advance}
                pending={advancingId === o._id}
              />
            ));
          return (
            <div className="kcolumn" key={status}>
              <div className="kcolumn-header">
                {status} ({column.length})
              </div>
              {column.length === 0 ? (
                <div className="kempty muted">None</div>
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
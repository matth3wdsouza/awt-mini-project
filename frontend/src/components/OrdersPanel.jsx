import { useCallback, useEffect, useState } from "react";
import { apiJson } from "../api/client";

// Managers close bills: served orders get a "Mark as paid" button. This
// is the only UI that performs the served → paid transition (the kitchen
// board stops at served). The transition itself is still enforced by the
// server's per-role status whitelist — the button is a convenience.
const FILTERS = [
  { value: "all", label: "All orders" },
  { value: "served", label: "Served — awaiting payment" },
  { value: "paid", label: "Paid" },
];

export default function OrdersPanel() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("all");
  const [actionId, setActionId] = useState(null);
  const [actionError, setActionError] = useState(null);

  const load = useCallback(() => {
    apiJson("/orders")
      .then((body) => {
        setOrders(body.data ?? []);
        setError(null); // a successful reload clears the previous failure
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markPaid = async (order) => {
    setActionError(null);
    setActionId(order._id);
    try {
      await apiJson(`/orders/${order._id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "paid" }),
      });
      setOrders((prev) =>
        prev.map((o) => (o._id === order._id ? { ...o, status: "paid" } : o)),
      );
    } catch (e) {
      setActionError(e.message);
    } finally {
      setActionId(null);
    }
  };

  const visible = orders
    .filter((o) => (filter === "all" ? true : o.status === filter))
    .sort((a, b) => new Date(b.placedAt) - new Date(a.placedAt));

  if (loading) return <div className="loading">Loading orders…</div>;
  if (error) return <div className="loading">Error: {error}</div>;

  return (
    <div className="mpanel">
      <div className="mpanel-toolbar">
        <h3>Orders</h3>
        <div className="mpanel-actions">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <button className="btn" onClick={load}>
            Refresh
          </button>
        </div>
      </div>

      {actionError && <div className="error">{actionError}</div>}

      {visible.length === 0 ? (
        <div className="muted">No orders.</div>
      ) : (
        visible.map((o) => (
          <div className="mrow" key={o._id}>
            <div className="mrow-main">
              <strong>Table {o.tableNumber}</strong>
              <span className="muted">by {o.createdByEmail ?? o.createdBy}</span>
              <span className="muted">{o.items?.length ?? 0} items</span>
            </div>
            <div className="mrow-total">€{o.total.toFixed(2)}</div>
            <span className={`status-chip status-${o.status}`}>{o.status}</span>
            {o.status === "served" ? (
              <button
                className="btn"
                onClick={() => markPaid(o)}
                disabled={actionId === o._id}
              >
                {actionId === o._id ? "Marking…" : "Mark as paid"}
              </button>
            ) : o.status === "paid" ? (
              <span className="muted">Closed</span>
            ) : null}
          </div>
        ))
      )}
    </div>
  );
}
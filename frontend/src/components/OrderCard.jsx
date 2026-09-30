// One order card on the kitchen board. Shows the table, how long the order
// has been waiting (colour-coded from placedAt), the items being cooked
// (with the waiter's per-line notes), the waiter who placed it, and — for
// orders the kitchen can still advance — the advance button.
// The wait chip is neutral-fresh (green) under 5m, amber at 5–10m and red
// after 10m.
const waitInfo = (placedAt) => {
  const seconds = Math.floor((Date.now() - new Date(placedAt).getTime()) / 1000);
  const mm = Math.floor(seconds / 60);
  const ss = seconds % 60;
  const label =
    mm === 0 ? `${ss}s` : mm < 60 ? `${mm}m ${ss}s` : `${Math.floor(mm / 60)}h ${mm % 60}m`;
  const cls = seconds < 300 ? "" : seconds < 600 ? "waiting-amber" : "waiting-red";
  return { label, cls };
};

export default function OrderCard({ order, onAdvance, pending }) {
  const wait = waitInfo(order.placedAt);
  const next =
    order.status === "placed"
      ? "preparing"
      : order.status === "preparing"
        ? "served"
        : null;
  const actionLabel = order.status === "placed" ? "Start preparing" : "Mark served";

  return (
    <article className={`kcard ${wait.cls}`}>
      <div className="kcard-header">
        <strong className="kcard-table">Table {order.tableNumber}</strong>
        <span className={`kchip ${wait.cls}`}>{wait.label}</span>
      </div>
      <div className="kcard-items">
        {(order.items ?? []).map((it) => (
          <div className="kitem" key={it._id}>
            <span className="kitem-qty">{it.quantity}×</span>{" "}
            <span>
              {it.nameSnapshot}
              {it.notes && <span className="kitem-note"> — {it.notes}</span>}
            </span>
          </div>
        ))}
      </div>
      <div className="kcard-meta">
        <span>€{order.total.toFixed(2)}</span>
        {order.createdByEmail && <span>by {order.createdByEmail}</span>}
      </div>
      {next && (
        <button
          className="btn kadvance"
          onClick={() => onAdvance(order, next)}
          disabled={pending}
        >
          {pending ? "Updating…" : actionLabel}
        </button>
      )}
    </article>
  );
}
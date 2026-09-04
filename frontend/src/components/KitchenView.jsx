import { useEffect, useState } from "react";
import { apiJson } from "../api/client";

const COLUMNS = ["placed", "preparing", "served", "paid"];

// Kitchen view: columns per status, cards moving between them.
// Polls GET /api/orders on an interval — remembering to clear it
// on unmount. Conditional-request (ETag / 304) support comes later.
export default function KitchenView() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const load = () =>
      apiJson("/orders")
        .then((body) => setOrders(body.data ?? []))
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));

    load();
    const id = setInterval(load, 3000); // live polling

    return () => clearInterval(id); // clear on unmount
  }, []);

  if (loading) return <div className="loading">Loading kitchen board…</div>;
  if (error) return <div className="loading">Error: {error}</div>;

  return (
    <section>
      <h2>Kitchen Display</h2>
      <div className="kboard">
        {COLUMNS.map((status) => (
          <div className="kcolumn" key={status}>
            <div className="kcolumn-header">{status}</div>
            {orders
              .filter((o) => o.status === status)
              .map((o) => (
                <div className="kcard" key={o._id}>
                  <strong>Table {o.tableNumber}</strong>
                  <div>{o.items?.length ?? 0} items</div>
                </div>
              ))}
          </div>
        ))}
      </div>
    </section>
  );
}

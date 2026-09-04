import { useEffect, useState } from "react";
import { apiJson } from "../api/client";

// Waiter view: menu grid, click to add to a draft order, quantity
// controls, submit. Business logic arrives later; this is the skeleton.
export default function WaiterView() {
  const [menu, setMenu] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    apiJson("/menu")
      .then((body) => setMenu(body.data ?? []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="loading">Loading menu…</div>;
  if (error) return <div className="loading">Error: {error}</div>;

  return (
    <section>
      <h2>Waiter — Place an order</h2>
      <div className="grid">
        {menu.map((item) => (
          <div className="card" key={item._id}>
            <h3>{item.name}</h3>
            <p>{item.category}</p>
            <p>€{item.price.toFixed(2)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

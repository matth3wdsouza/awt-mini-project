// Menu grid: one card per menu item, rendered with .map() + stable keys.
// Clicking an item adds it to the draft (or bumps its quantity if already
// added). Sold-out items are shown but disabled, mirroring the server's
// 409 on unavailable items.
export default function MenuGrid({ items, lines, onAdd }) {
  const qtyInDraft = (id) => lines.find((l) => l.menuItem === id)?.quantity ?? 0;

  if (items.length === 0) {
    return <div className="loading">No menu items yet.</div>;
  }

  return (
    <div className="grid">
      {items.map((item) => {
        const soldOut = !item.available;
        const qty = qtyInDraft(item._id);
        return (
          <div
            className={`card menu-card${soldOut ? " sold-out" : ""}`}
            key={item._id}
          >
            <h3>{item.name}</h3>
            <p className="muted">{item.category}</p>
            <p>€{item.price.toFixed(2)}</p>
            {qty > 0 && <span className="badge">{qty} in draft</span>}
            <button
              className="btn"
              onClick={() => onAdd(item)}
              disabled={soldOut}
            >
              {soldOut ? "Sold out" : "Add"}
            </button>
          </div>
        );
      })}
    </div>
  );
}
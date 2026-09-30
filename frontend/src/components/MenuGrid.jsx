// Menu grid: one card per menu item, rendered with .map() + stable keys.
// Clicking a card adds to the draft (or bumps its quantity if already
// added). Sold-out items are shown but disabled, mirroring the server's
// 409 on unavailable items.
//
// The whole card is a click target as well as the button, because on a
// tablet held in one hand the button alone is a small target. The button
// stays the real control: it is deliberately NOT given role="button" on the
// wrapper, because a focusable role="button" wrapping an actual button is a
// nested-interactive mess for screen readers. The card's onClick is a
// pointer-only convenience, and the button stops propagation so a tap on it
// cannot add the item twice.
export default function MenuGrid({ items, lines, onAdd }) {
  const qtyInDraft = (id) => lines.find((l) => l.menuItem === id)?.quantity ?? 0;

  if (items.length === 0) {
    return <div className="state-empty">No menu items yet.</div>;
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
            onClick={soldOut ? undefined : () => onAdd(item)}
          >
            <span className="menu-card-cat">{item.category}</span>
            <h3>{item.name}</h3>
            <span className="price">€{item.price.toFixed(2)}</span>
            {qty > 0 && <span className="badge">{qty} in draft</span>}
            <button
              className="btn"
              onClick={(e) => {
                e.stopPropagation(); // a tap on the button must not also hit the card
                onAdd(item);
              }}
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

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
//
// Items are grouped under a heading per category rather than left as one
// flat wall of cards: a menu is browsed by course ("starters, then mains"),
// and with a dozen-plus dishes the flat grid made a waiter scroll looking
// for a section that was already on screen. Category order follows first
// appearance in the data, NOT alphabetical — that is the order the menu was
// written in, and sorting it would override the kitchen's own sequencing.
export default function MenuGrid({ items, lines, onAdd }) {
  const qtyInDraft = (id) => lines.find((l) => l.menuItem === id)?.quantity ?? 0;

  if (items.length === 0) {
    return <div className="state-empty">No menu items yet.</div>;
  }

  const order = [];
  const byCategory = new Map();
  for (const item of items) {
    const name = item.category?.trim() || "Other";
    if (!byCategory.has(name)) {
      byCategory.set(name, []);
      order.push(name);
    }
    byCategory.get(name).push(item);
  }

  return (
    <div className="menu-sections">
      {order.map((category) => (
        <section className="menu-section" key={category}>
          <h3 className="menu-section-title">
            {category}
            <span className="menu-section-count tabular">
              {byCategory.get(category).length}
            </span>
          </h3>
          <div className="grid">
            {byCategory.get(category).map((item) => {
              const soldOut = !item.available;
              const qty = qtyInDraft(item._id);
              return (
                <div
                  className={`card menu-card${soldOut ? " sold-out" : ""}`}
                  key={item._id}
                  onClick={soldOut ? undefined : () => onAdd(item)}
                >
                  <h4>{item.name}</h4>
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
        </section>
      ))}
    </div>
  );
}

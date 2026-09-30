import { useEffect, useState } from "react";
import { apiJson } from "../api/client";
import MenuGrid from "./MenuGrid";
import DraftOrder from "./DraftOrder";
import PageHeader from "./PageHeader";

// Waiter view: menu grid, click to add to a draft order, quantity
// controls, submit. The draft state owns the lines + table number;
// the child components render it (props down, events up).
export default function WaiterView() {
  const [menu, setMenu] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [tableNumber, setTableNumber] = useState("");
  const [lines, setLines] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [success, setSuccess] = useState(null);

  useEffect(() => {
    const load = () =>
      apiJson("/menu")
        .then((body) => setMenu(body.data ?? []))
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));

    load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const addToDraft = (item) => {
    setSubmitError(null);
    setSuccess(null);
    setLines((prev) => {
      const existing = prev.find((l) => l.menuItem === item._id);
      if (existing) {
        return prev.map((l) =>
          l.menuItem === item._id ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [
        ...prev,
        {
          menuItem: item._id,
          name: item.name,
          unitPrice: item.price,
          quantity: 1,
          notes: "",
        },
      ];
    });
  };

  const setQty = (menuItem, quantity) => {
    if (quantity < 1) return;
    setLines((prev) =>
      prev.map((l) => (l.menuItem === menuItem ? { ...l, quantity } : l)),
    );
  };

  const removeLine = (menuItem) =>
    setLines((prev) => prev.filter((l) => l.menuItem !== menuItem));

  const setNote = (menuItem, notes) =>
    setLines((prev) =>
      prev.map((l) => (l.menuItem === menuItem ? { ...l, notes } : l)),
    );

  const total = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

  const submit = async (e) => {
    e.preventDefault();
    setSubmitError(null);
    setSuccess(null);
    const table = Number(tableNumber);
    if (!Number.isInteger(table) || table <= 0) {
      setSubmitError("Enter a valid table number");
      return;
    }
    if (lines.length === 0) {
      setSubmitError("Add at least one item");
      return;
    }
    setSubmitting(true);
    try {
      await apiJson("/orders", {
        method: "POST",
        body: JSON.stringify({
          tableNumber: table,
          items: lines.map((l) => ({
            menuItem: l.menuItem,
            quantity: l.quantity,
            notes: l.notes || undefined,
          })),
        }),
      });
      setLines([]);
      setTableNumber("");
      setSuccess(`Order placed for table ${table}`);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="loading">Loading menu…</div>;

  // §11.3: a view that fetches needs a visible error state. This one used
  // to render errors as className="loading", which reads as "still working"
  // rather than "failed" — and with nothing to retry with, it used to sit
  // there permanently. The visibility listener already re-runs this load when
  // the tab comes back, so retrying is just a matter of coming back to it.
  if (error) {
    return (
      <div className="state-error">
        <span className="state-error-title">Could not load the menu</span>
        <span className="state-error-detail">{error}</span>
        <span className="state-error-detail">
          This screen reloads automatically when the tab regains focus.
        </span>
      </div>
    );
  }

  return (
    <section>
      <PageHeader
        eyebrow="Waiter"
        title="Place an order"
        subtitle="Tap a dish to add it to the draft, set the quantity or a note, then send it to the kitchen with the table number."
      />

      {success && (
        <div className="success" role="status">
          {success}
        </div>
      )}

      <div className="waiter-grid">
        <div>
          <div className="section-title">
            <h3>Menu</h3>
            <span className="muted">
              {menu.length} {menu.length === 1 ? "dish" : "dishes"}
            </span>
          </div>
          <MenuGrid items={menu} lines={lines} onAdd={addToDraft} />
        </div>

        <DraftOrder
          lines={lines}
          tableNumber={tableNumber}
          setTableNumber={setTableNumber}
          setQty={setQty}
          removeLine={removeLine}
          setNote={setNote}
          total={total}
          submitting={submitting}
          error={submitError}
          onSubmit={submit}
        />
      </div>
    </section>
  );
}
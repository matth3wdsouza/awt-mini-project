import { useEffect, useState } from "react";
import { apiJson } from "../api/client";
import MenuGrid from "./MenuGrid";
import DraftOrder from "./DraftOrder";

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
  if (error) return <div className="loading">Error: {error}</div>;

  return (
    <section>
      <h2>Waiter — Place an order</h2>
      {success && <div className="success">{success}</div>}
      <MenuGrid items={menu} lines={lines} onAdd={addToDraft} />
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
    </section>
  );
}
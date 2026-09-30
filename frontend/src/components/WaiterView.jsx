import { useEffect, useState } from "react";
import { apiJson } from "../api/client";
import MenuGrid from "./MenuGrid";
import DraftOrder from "./DraftOrder";
import PageHeader from "./PageHeader";
import { Skeleton, SkeletonCard, SkeletonGroup } from "./Skeleton";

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

  // One return, one masthead. The three states differ only in their body, so
  // the header is written once and composed below. Duplicating it per branch
  // meant the eyebrow/title/subtitle could drift apart, and a heading that
  // changes as the page loads is exactly the jank a skeleton is meant to
  // remove. It also gives the error state its masthead back — a failure that
  // replaced the whole screen threw away the context for which screen failed.
  let body;

  if (loading) {
    // Skeleton rather than a spinner: the menu is the biggest region on this
    // screen, and a centred spinner in all that empty space is what made the
    // first paint feel unfinished. The two-column shape is already known, so
    // nothing reflows when the dishes land.
    body = (
      <SkeletonGroup label="Loading menu…">
        <div className="waiter-grid">
          <div className="menu-sections">
            {[0, 1].map((g) => (
              <div className="menu-section" key={g}>
                <div className="menu-section-title">
                  <Skeleton className="sk-line w40" h={16} />
                </div>
                <div className="grid">
                  <SkeletonCard />
                  <SkeletonCard />
                  <SkeletonCard />
                  <SkeletonCard />
                </div>
              </div>
            ))}
          </div>
          <div className="draft">
            <div className="sk-stack">
              <Skeleton className="sk-line w60" h={18} />
              <Skeleton className="sk-line w80" />
              <Skeleton className="sk-line w40" />
            </div>
          </div>
        </div>
      </SkeletonGroup>
    );
  } else if (error) {
    // §11.3: a view that fetches needs a visible error state. This one used
    // to render errors as className="loading", which reads as "still working"
    // rather than "failed" — and with nothing to retry with, it used to sit
    // there permanently. The visibility listener already re-runs this load when
    // the tab comes back, so retrying is just a matter of coming back to it.
    body = (
      <div className="state-error">
        <span className="state-error-title">Could not load the menu</span>
        <span className="state-error-detail">{error}</span>
        <span className="state-error-detail">
          This screen reloads automatically when the tab regains focus.
        </span>
      </div>
    );
  } else {
    body = (
      <>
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
      </>
    );
  }

  return (
    <section>
      <PageHeader
        eyebrow="Waiter"
        title="Place an order"
        subtitle="Tap a dish to add it to the draft, set the quantity or a note, then send it to the kitchen with the table number."
      />
      {body}
    </section>
  );
}
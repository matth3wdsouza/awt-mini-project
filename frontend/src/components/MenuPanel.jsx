import { useCallback, useEffect, useState } from "react";
import { apiJson } from "../api/client";
import MenuItemRow from "./MenuItemRow";
import { SkeletonGroup, SkeletonRow } from "./Skeleton";

// Menu management: managers edit the shared menu. Uses the manager-only
// menu CRUD endpoints — the add form is a controlled form mirroring the
// server's 422 rules, and every write goes through the single data layer.
export default function MenuPanel() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);

  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState({ name: "", category: "", price: "" });
  const [available, setAvailable] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(() => {
    apiJson("/menu")
      .then((body) => {
        setItems(body.data ?? []);
        setError(null); // a successful reload clears the previous failure
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addItem = async (e) => {
    e.preventDefault();
    setActionError(null);
    const price = Number(draft.price);
    if (!draft.name.trim() || !draft.category.trim() || !Number.isFinite(price) || price < 0) {
      setActionError("Name, category and a non-negative price are required");
      return;
    }
    setSubmitting(true);
    try {
      const body = await apiJson("/menu", {
        method: "POST",
        body: JSON.stringify({
          name: draft.name.trim(),
          category: draft.category.trim(),
          price,
          available,
        }),
      });
      setItems((prev) => [...prev, body.data]);
      setDraft({ name: "", category: "", price: "" });
      setAvailable(true);
      setShowAdd(false);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleAvailable = async (item) => {
    setActionError(null);
    try {
      const body = await apiJson(`/menu/${item._id}`, {
        method: "PATCH",
        body: JSON.stringify({ available: !item.available }),
      });
      setItems((prev) => prev.map((i) => (i._id === item._id ? body.data : i)));
    } catch (err) {
      setActionError(err.message);
    }
  };

  const saveItem = async (item, updates) => {
    setActionError(null);
    try {
      const body = await apiJson(`/menu/${item._id}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      setItems((prev) => prev.map((i) => (i._id === item._id ? body.data : i)));
    } catch (err) {
      setActionError(err.message);
    }
  };

  // Two-step delete. `confirmingId` names the single row currently asking
  // for confirmation, so only one row is ever in the "sure?" state. The
  // timeout is the important part: without it a row could be left waiting
  // on a confirmation nobody is looking at, with Delete replaced by
  // "Yes, delete" — the destructive action silently becomes the default.
  const [confirmingId, setConfirmingId] = useState(null);

  useEffect(() => {
    if (!confirmingId) return undefined;
    const id = setTimeout(() => setConfirmingId(null), 5000);
    return () => clearTimeout(id); // clear on unmount (§5)
  }, [confirmingId]);

  const deleteItem = async (item) => {
    setActionError(null);
    setConfirmingId(null);
    try {
      await apiJson(`/menu/${item._id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((i) => i._id !== item._id));
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <div className="mpanel">
      <div className="mpanel-toolbar">
        <h3>Menu management</h3>
        <div className="mpanel-actions">
          <button className="btn" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? "Hide form" : "Add item"}
          </button>
          <button className="btn" onClick={load}>
            Refresh
          </button>
        </div>
      </div>

      {actionError && <div className="error">{actionError}</div>}

      {showAdd && (
        <form className="menu-edit add-form" onSubmit={addItem}>
          <input
            placeholder="Name"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <input
            placeholder="Category"
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          />
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="Price"
            value={draft.price}
            onChange={(e) => setDraft({ ...draft, price: e.target.value })}
          />
          <label className="avail-toggle">
            <input
              type="checkbox"
              checked={available}
              onChange={(e) => setAvailable(e.target.checked)}
            />
            Available
          </label>
          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? "Adding…" : "Add"}
          </button>
        </form>
      )}

      {loading ? (
        <SkeletonGroup label="Loading menu…">
          <div className="sk-group">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        </SkeletonGroup>
      ) : error ? (
        // §11.3 — and not styled as .loading, which would put a spinner
        // beside a failure and imply the work is still going.
        <div className="state-error">
          <span className="state-error-title">Could not load the menu</span>
          <span className="state-error-detail">{error}</span>
          <button className="btn" type="button" onClick={load}>
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="state-empty">No menu items yet — add the first one below.</div>
      ) : (
        items.map((i) => (
          <MenuItemRow
            key={i._id}
            item={i}
            onDelete={() => deleteItem(i)}
            onConfirm={() => setConfirmingId(i._id)}
            onCancel={() => setConfirmingId(null)}
            confirming={confirmingId === i._id}
            onToggleAvailable={() => toggleAvailable(i)}
            onSave={(updates) => saveItem(i, updates)}
          />
        ))
      )}
    </div>
  );
}
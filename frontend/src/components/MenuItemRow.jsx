import { useState } from "react";

// One menu row, with inline edit of name/category/price. Availability is
// toggled separately from the row. All writes go through the parent's
// handlers; the panel owns only this row's edit state.
export default function MenuItemRow({
  item,
  onDelete,
  onConfirm,
  onCancel,
  confirming,
  onToggleAvailable,
  onSave,
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({
    name: item.name,
    category: item.category,
    price: String(item.price),
  });

  const start = () => {
    setDraft({
      name: item.name,
      category: item.category,
      price: String(item.price),
    });
    setEditing(true);
  };

  const save = async (e) => {
    e.preventDefault();
    const price = Number(draft.price);
    if (!draft.name.trim() || !draft.category.trim() || !Number.isFinite(price) || price < 0) {
      return;
    }
    setBusy(true);
    try {
      await onSave({
        name: draft.name.trim(),
        category: draft.category.trim(),
        price,
      });
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <form className="menu-edit" onSubmit={save}>
        <input
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="Name"
        />
        <input
          value={draft.category}
          onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          placeholder="Category"
        />
        <input
          type="number"
          min="0"
          step="0.01"
          value={draft.price}
          onChange={(e) => setDraft({ ...draft, price: e.target.value })}
          placeholder="Price"
        />
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button className="btn remove" type="button" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </form>
    );
  }

  return (
    <div className="mrow menu-row">
      <div className="mrow-main">
        <strong className={item.available ? undefined : "sold-out-name"}>
          {item.name}
        </strong>
        <span className="muted">{item.category}</span>
        <span className="muted">{item.available ? "available" : "sold out"}</span>
      </div>
      <div className="mrow-total">₹{item.price.toFixed(2)}</div>
      <button className="btn qty" onClick={onToggleAvailable}>
        {item.available ? "Mark sold out" : "Mark available"}
      </button>
      <button className="btn qty" onClick={start}>
        Edit
      </button>

      {/* Deleting a dish is irreversible and the button sits right next to
          Edit and the availability toggle, so a stray tap used to destroy a
          menu item with no way back. Two-step inline confirm instead of
          window.confirm(): it keeps the row in place, does not open a modal
          that hides the rest of the panel, and the parent reverts it on a
          timer so the row can never be left stuck in a "sure?" state. */}
      {confirming ? (
        <>
          <span className="confirm-text" role="alert">
            Delete “{item.name}”?
          </span>
          <button className="btn btn-danger" onClick={onDelete} autoFocus>
            Yes, delete
          </button>
          <button className="btn btn-ghost" onClick={onCancel}>
            Keep
          </button>
        </>
      ) : (
        <button className="btn remove" onClick={onConfirm}>
          Delete
        </button>
      )}
    </div>
  );
}
// Draft order summary plus submit. Controlled by the parent (WaiterView):
// the table-number, quantity and note inputs are controlled fields and the
// submit handler is lifted up. Client-side validation mirrors the server.
export default function DraftOrder({
  lines,
  tableNumber,
  setTableNumber,
  setQty,
  removeLine,
  setNote,
  total,
  submitting,
  error,
  onSubmit,
}) {
  return (
    <form className="draft" onSubmit={onSubmit}>
      <div className="section-title">
        <h3>Draft order</h3>
        {lines.length > 0 && (
          <span className="muted tabular">
            {lines.length} {lines.length === 1 ? "line" : "lines"}
          </span>
        )}
      </div>

      {lines.length === 0 && (
        <p className="draft-empty">Nothing yet — tap items on the menu to add them.</p>
      )}

      {lines.map((line) => (
        <div className="draft-row" key={line.menuItem}>
          <div className="draft-line">
            <span className="draft-name">{line.name}</span>
            <span className="draft-price">₹{line.unitPrice.toFixed(2)}</span>
          </div>
          <div className="draft-controls">
            <button
              type="button"
              className="btn qty"
              onClick={() => setQty(line.menuItem, line.quantity - 1)}
              disabled={line.quantity <= 1}
              aria-label={`Decrease ${line.name}`}
            >
              −
            </button>
            <span className="qty-value">{line.quantity}</span>
            <button
              type="button"
              className="btn qty"
              onClick={() => setQty(line.menuItem, line.quantity + 1)}
              aria-label={`Increase ${line.name}`}
            >
              +
            </button>
            <button
              type="button"
              className="btn remove"
              onClick={() => removeLine(line.menuItem)}
            >
              Remove
            </button>
          </div>
          <input
            className="note"
            type="text"
            aria-label={`Note for ${line.name}`}
            placeholder="Note (optional)"
            value={line.notes}
            onChange={(e) => setNote(line.menuItem, e.target.value)}
          />
        </div>
      ))}

      <label className="table-field">
        Table number
        <input
          type="number"
          min="1"
          inputMode="numeric"
          value={tableNumber}
          onChange={(e) => setTableNumber(e.target.value)}
        />
      </label>

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      <div className="draft-footer">
        <span className="draft-total">₹{total.toFixed(2)}</span>
        <button
          className="btn"
          type="submit"
          disabled={submitting || lines.length === 0}
        >
          {submitting ? "Placing…" : "Place order"}
        </button>
      </div>
    </form>
  );
}
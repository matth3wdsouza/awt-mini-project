// Loading placeholders. A spinner over a large empty area reads as "broken"
// and gives no hint of what is arriving; a skeleton shows the shape of the
// content while it loads.
//
// Still only a loading state — BRIEF §11.3 requires that every fetching view
// has a loading state that resolves, not that the state be a spinner. The
// sweep animation is switched off under prefers-reduced-motion (see
// App.css), which leaves plain grey blocks that still convey the layout.
//
// aria-hidden throughout: the surrounding view already renders a
// "Loading…" label for assistive tech, and a pile of empty divs would
// otherwise be announced as nothing useful.
export function Skeleton({ w, h, r, className = "" }) {
  const style = {};
  if (w) style.width = w;
  if (h) style.height = h;
  if (r) style.borderRadius = r;
  return <span aria-hidden="true" className={`skeleton ${className}`} style={style} />;
}

// A menu-card placeholder: category line, two title lines, price, button.
export function SkeletonCard() {
  return (
    <div className="card sk-card" aria-hidden="true">
      <div className="sk-stack">
        <Skeleton className="sk-line w40" />
        <Skeleton className="sk-line w80" />
        <Skeleton className="sk-line w60" />
        <Skeleton className="sk-line w40" h={28} />
      </div>
    </div>
  );
}

// One kitchen order card: table number, a wait chip, item lines, footer.
export function SkeletonOrderCard() {
  return (
    <div className="kcard sk-card" aria-hidden="true">
      <div className="kcard-header">
        <Skeleton className="sk-line w40" h={18} />
        <Skeleton className="sk-line" w={54} h={18} />
      </div>
      <div className="sk-stack">
        <Skeleton className="sk-line w80" />
        <Skeleton className="sk-line w60" />
      </div>
      <Skeleton className="sk-line w40" />
    </div>
  );
}

// A list row, used by the manager's orders and menu panels.
export function SkeletonRow() {
  return (
    <div className="mrow" aria-hidden="true">
      <Skeleton className="sk-line w40" h={16} />
      <Skeleton className="sk-line w60" h={16} />
      <Skeleton className="sk-line" w={70} h={16} />
    </div>
  );
}

// Wraps a skeleton arrangement in the shared loading label, so the
// visible text still says what is happening for anyone who cannot see
// the placeholder.
export function SkeletonGroup({ label, children }) {
  return (
    <div className="loading" role="status">
      <span className="sr-only">{label}</span>
      <div className="loading-body" aria-hidden="true">
        {children}
      </div>
    </div>
  );
}

// Page masthead. Every view used to open with a bare <h2> sitting
// directly on the page background, which gave the eye no entry point
// and left the sections below with no vertical rhythm. This is the
// shared header: an optional eyebrow (usually the role), a title, an
// optional supporting line, and an optional right-hand slot for
// actions (the kitchen board's live-poll indicator lives there).
export default function PageHeader({ eyebrow, title, subtitle, aside }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <span className="page-head-eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {subtitle && <p className="page-head-sub">{subtitle}</p>}
      </div>
      {aside && <div className="page-head-aside">{aside}</div>}
    </header>
  );
}

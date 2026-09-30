// Which roles may open the kitchen board.
//
// The board's only mutating action is PATCH /orders/:id/status, which the
// server restricts to kitchen and manager (see order.routes.ts). A waiter who
// reaches the board therefore sees a screen where every button is a guaranteed
// 403 — a failed action is worse than an absent one, because it looks like the
// kitchen is broken rather than like the waiter simply has no business there.
//
// The route gate and the navbar link both read this list, so they cannot drift
// apart and end up hiding a page that is reachable (or offering one that is
// not). Managers are included deliberately: they may advance orders, so the
// board is legitimately theirs to open.
//
// This is UX only. It is not a security control, and the server enforces the
// real rule independently on every request (§10.4).
export const BOARD_ROLES = ["kitchen", "manager"];

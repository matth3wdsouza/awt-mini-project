import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

// Wraps protected routes. Redirects anonymous users to /login,
// remembering where they were going so we can return after login.
// A `role` prop additionally gates by role: a logged-in user of any
// other role is sent home. This is UX only — every guarded
// endpoint is still rejected server-side (§10.4).
//
// `role` takes a single role or a list. The list form exists because the
// kitchen board is not single-role: a manager may open it, a waiter may
// not. See auth/roles.js for why that distinction matters.
export default function ProtectedRoute({ children, role }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="loading">Loading…</div>;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (role) {
    const allowed = Array.isArray(role) ? role : [role];
    if (!allowed.includes(user.role)) {
      return <Navigate to="/" replace />;
    }
  }

  return children;
}

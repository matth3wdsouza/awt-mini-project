import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

// Wraps protected routes. Redirects anonymous users to /login,
// remembering where they were going so we can return after login.
// An optional `role` prop additionally gates by role: a logged-in user
// of any other role is sent home. This is UX only — every guarded
// endpoint is still rejected server-side (§10.4).
export default function ProtectedRoute({ children, role }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="loading">Loading…</div>;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (role && user.role !== role) {
    return <Navigate to="/" replace />;
  }

  return children;
}

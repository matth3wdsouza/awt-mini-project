import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

// Wraps protected routes. Redirects anonymous users to /login,
// remembering where they were going so we can return after login.
export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="loading">Loading…</div>;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

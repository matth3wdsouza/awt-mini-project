import { NavLink } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

// Navigation adapts to role: different roles see different links.
// Authorization is still enforced server-side; hiding buttons is UX only.
export default function Navbar() {
  const { user, logout } = useAuth();

  return (
    <nav className="navbar">
      <span className="navbar-brand">Restaurant KDS</span>
      {user && (
        <div className="navbar-links">
          {user.role !== "kitchen" && (
            <NavLink to="/">Waiter</NavLink>
          )}
          <NavLink to="/kitchen">Kitchen</NavLink>
          {user.role === "manager" && (
            <NavLink to="/manager">Manager</NavLink>
          )}
          <span>{user.email}</span>
          <button onClick={logout}>Logout</button>
        </div>
      )}
    </nav>
  );
}

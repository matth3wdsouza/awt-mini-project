import { NavLink } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/ThemeContext";

// Navigation adapts to role: different roles see different links.
// Authorization is still enforced server-side; hiding buttons is UX only
// (BRIEF §10.4 — hiding is never the control).
export default function Navbar() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();

  return (
    <nav className="navbar">
      <NavLink to="/" className="navbar-brand">
        <span className="navbar-mark" aria-hidden="true">
          R
        </span>
        Restaurant KDS
      </NavLink>

      <div className="navbar-links">
        {user && (
          <>
            {user.role !== "kitchen" && <NavLink to="/">Waiter</NavLink>}
            <NavLink to="/kitchen">Kitchen</NavLink>
            {user.role === "manager" && <NavLink to="/manager">Manager</NavLink>}

            <span className="navbar-user">
              <span className="navbar-role">{user.role}</span>
              {user.email}
            </span>
            <button type="button" onClick={logout}>
              Log out
            </button>
          </>
        )}

        {/* Theme is a presentation preference, not a role-gated control, so
            it sits outside the auth check and is available on the login
            screen too. The label states the action for screen readers; the
            glyph is decorative and hidden from them. */}
        <button
          type="button"
          className="theme-toggle"
          onClick={toggle}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          title={theme === "dark" ? "Light theme" : "Dark theme"}
        >
          <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
        </button>
      </div>
    </nav>
  );
}

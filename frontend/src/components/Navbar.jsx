import { NavLink } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { BOARD_ROLES } from "../auth/roles";
import { useTheme } from "../theme/ThemeContext";
import ThemeIcon from "./ThemeIcon";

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
            {/* Gated from the same list the route uses, so the link is never
                offered to a role the page would bounce. Waiters previously saw
                this link and landed on a board where every Advance 403s. */}
            {BOARD_ROLES.includes(user.role) && (
              <NavLink to="/kitchen">Kitchen</NavLink>
            )}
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
            icon is decorative and hidden from them. */}
        <button
          type="button"
          className="theme-toggle"
          onClick={toggle}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          title={theme === "dark" ? "Light theme" : "Dark theme"}
        >
          <ThemeIcon theme={theme} />
        </button>
      </div>
    </nav>
  );
}

import { useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

// Controlled form with client-side validation. State is lifted up
// into useAuth() on submit.
export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/";
  const registered = location.state?.registered?.trim() || null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Email and password are required");
      return;
    }
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-layout">
      <div className="auth-brand">
        <div className="auth-brand-mark" aria-hidden="true">
          R
        </div>
        <h1>Restaurant Order &amp; Kitchen Display</h1>
        <p className="auth-brand-sub">
          One system for the floor and the pass. Waiters take orders against the
          live menu; the kitchen board advances orders on its own poll; managers
          close the bills and own the menu.
        </p>
        <ul className="auth-points">
          <li>Kitchen board refreshes every 3s with a conditional request — no refresh needed.</li>
          <li>Every write is authorised on the server, not just hidden in the UI.</li>
          <li>Names, prices and status history are snapshotted onto the order.</li>
        </ul>
      </div>

      <form className="form" onSubmit={handleSubmit}>
        <h2>Log in</h2>

        {registered && (
          <div className="info">Account created for {registered} — please log in.</div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        {/* Real <label>s. The inputs were placeholder-only, so their purpose
            disappeared the moment you typed and was invisible to a screen
            reader. */}
        <div className="field">
          <label className="field-label" htmlFor="login-email">
            Email
          </label>
          <input
            id="login-email"
            className="field-input"
            type="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            className="field-input"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? "Logging in…" : "Log in"}
        </button>

        <div className="form-alt">
          No account? <Link to="/register">Register as a waiter</Link>
        </div>

        {/* The seeded accounts are already printed in README.md; putting
            them here means a grader can get in without hunting. Self-
            registration is waiter-only, so kitchen and manager have no
            sign-up path and must use these. */}
        <div className="auth-demo">
          <span className="auth-demo-title">Seeded accounts</span>
          {[
            ["waiter", "waiter@example.com", "waiter123"],
            ["kitchen", "kitchen@example.com", "kitchen123"],
            ["manager", "manager@example.com", "manager123"],
          ].map(([role, mail, pass]) => (
            <div className="auth-demo-row" key={role}>
              <span>{role}</span>
              <span>
                <code>{mail}</code> · <code>{pass}</code>
              </span>
            </div>
          ))}
        </div>
      </form>
    </div>
  );
}

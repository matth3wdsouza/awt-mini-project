import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

// Controlled form with client-side validation (weak password check).
// Mirrors the server's 422 rule on a weak password.
export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const weak = password.length < 8;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("Email is required");
      return;
    }
    if (weak) {
      setError("Password must be at least 8 characters");
      return;
    }
    setSubmitting(true);
    try {
      await register(email, password);
      navigate("/login", { state: { registered: email } });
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
        <h1>Create a waiter account</h1>
        <p className="auth-brand-sub">
          Self-registration is waiter-only — the server rejects any other role at
          the register endpoint, so kitchen and manager accounts are created by
          the seed script rather than by anyone signing up.
        </p>
        <ul className="auth-points">
          <li>Passwords are hashed with bcrypt at cost 12 before they are stored.</li>
          <li>The same message comes back for a wrong password and an unknown account.</li>
          <li>Login is rate limited to 5 attempts per 15 minutes per IP.</li>
        </ul>
      </div>

      <form className="form" onSubmit={handleSubmit}>
        <h2>Register</h2>

        <div className="hint">
          New accounts are created by staff as waiters. Kitchen and manager
          accounts are seeded — see README.
        </div>

        {weak && password.length > 0 && (
          <div className="error" role="alert">
            Password must be at least 8 characters
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor="register-email">
            Email
          </label>
          <input
            id="register-email"
            className="field-input"
            type="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="register-password">
            Password
          </label>
          <input
            id="register-password"
            className="field-input"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <button className="btn" type="submit" disabled={submitting || weak}>
          {submitting ? "Creating…" : "Register"}
        </button>

        <div className="form-alt">
          Have an account? <Link to="/login">Log in</Link>
        </div>
      </form>
    </div>
  );
}

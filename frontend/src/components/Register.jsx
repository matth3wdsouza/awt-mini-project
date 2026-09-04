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
    <form className="form" onSubmit={handleSubmit}>
      <h2>Register</h2>
      <input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <input
        type="password"
        placeholder="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <div className="hint">New accounts are created by staff as waiters. Kitchen and manager accounts are seeded — see README.</div>
      {weak && password.length > 0 && (
        <div className="error">Password must be at least 8 characters</div>
      )}
      {error && <div className="error">{error}</div>}
      <button className="btn" type="submit" disabled={submitting || weak}>
        {submitting ? "Creating…" : "Register"}
      </button>
      <div>
        Have an account? <Link to="/login">Log in</Link>
      </div>
    </form>
  );
}

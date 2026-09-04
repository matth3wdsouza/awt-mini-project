import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiJson, subscribe, clearAccessToken, setAccessToken } from "../api/client";

const AuthContext = createContext(null);

// Holds the current user. Session survives a page refresh by re-checking
// /api/auth/me on mount.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribe(() => {
      // token changed; nothing to update here beyond user lifecycle
    });

    apiJson("/auth/me")
      .then((body) => setUser(body.data?.user ?? null))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));

    return unsub;
  }, []);

  const login = async (email, password) => {
    const body = await apiJson("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(body.accessToken);
    setUser(body.user);
    return body;
  };

  const register = async (email, password, role) => {
    const body = await apiJson("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, role }),
    });
    setAccessToken(body.accessToken);
    setUser(body.user);
    return body;
  };

  const logout = async () => {
    try {
      await apiJson("/auth/logout", { method: "POST" });
    } finally {
      clearAccessToken();
      setUser(null);
    }
  };

  const value = useMemo(
    () => ({ user, loading, login, register, logout }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

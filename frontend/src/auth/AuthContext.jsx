import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiJson, subscribe, clearAccessToken, setAccessToken, getAccessToken } from "../api/client";

const AuthContext = createContext(null);

// Holds the current user. Session survives a page refresh by re-checking
// /api/auth/me on mount.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // When the client clears the token (failed refresh, explicit logout) the
    // UI must log out too, else the navbar still shows a logged-in user whose
    // every API call now 401s. §10.6 "if the refresh also fails, it logs out".
    const unsub = subscribe(() => {
      if (!getAccessToken()) setUser(null);
    });

    apiJson("/auth/me")
      .then((body) => setUser(body.data ?? null))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));

    return unsub;
  }, []);

  const login = async (email, password) => {
    const body = await apiJson("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    const { accessToken, user } = body.data;
    setAccessToken(accessToken);
    setUser(user);
    return body;
  };

  const register = async (email, password) => {
    const body = await apiJson("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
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

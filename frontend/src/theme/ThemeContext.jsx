import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const ThemeContext = createContext(null);

const STORAGE_KEY = "kds-theme";

// Light/dark theme, hand-rolled to match the AuthContext idiom next door
// and to keep the dependency list at exactly the three packages the brief
// asks for (§9.2 — no UI library, and certainly no theme package).
//
// Resolution order: an explicit choice the user made is remembered in
// localStorage and wins; with no stored choice we follow the OS via
// prefers-color-scheme, and keep following it live if the OS changes while
// the app is open. The actual attribute is written to <html> so CSS can
// key off [data-theme="dark"], which is what lets every component stay
// theme-agnostic — they only ever read semantic tokens.
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "light" || stored === "dark") return stored;
    } catch {
      // Private mode / storage disabled — fall through to the OS preference.
    }
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Non-fatal: the theme still applies for this page view.
    }
  }, [theme]);

  // Follow the OS only while the user has NOT made an explicit choice —
  // an explicit choice must not be silently overridden by the OS.
  useEffect(() => {
    let stored = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      return undefined;
    }
    if (stored) return undefined;

    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return undefined;
    const onChange = (e) => setTheme(e.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggle = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

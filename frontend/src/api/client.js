// @ts-check
// Single frontend data layer. Every fetch() in the app lives here,
// nowhere else. Components must never call fetch directly.
//
// Responsibilities:
//   - attach the access token to every request
//   - on a 401, transparently refresh once and retry
//   - if the refresh also fails, log out
//   - expose a central way to subscribe to auth state (login/logout)
//
// The API contract is the SHARED TypeScript file at shared/types.ts (repo
// root). The @typedef imports below pull the types in directly, so this file
// is typed against the same single source of truth the backend compiles
// against (brief §2 #5 "shared contract"). The claim is enforced — not just
// decorative — by `npm run typecheck` (frontend/tsconfig.json: allowJs +
// checkJs), and by `vite build`.

/**
 * @typedef {import("../../../shared/types").AuthResponse} AuthResponse
 * @typedef {import("../../../shared/types").OrderDoc} OrderDoc
 * @typedef {import("../../../shared/types").MenuItemDoc} MenuItemDoc
 * @typedef {import("../../../shared/types").Role} Role
 */

const API_BASE = "/api";

/** @type {string | null} */
let accessToken = null;
/** @type {Promise<string> | null} */
let refreshPromise = null;

/** @type {Set<() => void>} */
const listeners = new Set();

/**
 * @param {() => void} fn
 * @returns {() => void}
 */
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  listeners.forEach((fn) => fn());
}

/**
 * @param {string} token
 * @returns {void}
 */
export function setAccessToken(token) {
  accessToken = token;
  notify();
}

/**
 * @returns {void}
 */
export function clearAccessToken() {
  accessToken = null;
  notify();
}

// Lets subscribers distinguish "token set" from "token cleared" (logout).
/**
 * @returns {string | null}
 */
export function getAccessToken() {
  return accessToken;
}

/**
 * @returns {Promise<string>}
 */
async function refreshAccessToken() {
  // POST /api/auth/refresh with the httpOnly cookie sent automatically.
  // Exactly one refresh at a time, shared across concurrent 401s.
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("refresh failed");
        const body = /** @type {import("../../../shared/types").ApiResponse<AuthResponse>} */ (
          await res.json()
        );
        const { accessToken: newToken } = /** @type {AuthResponse} */ (body.data);
        setAccessToken(newToken);
        return newToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

/**
 * Low-level fetch with token attach and a single transparent 401 retry.
 * @param {string} path
 * @param {RequestInit} [options]
 * @returns {Promise<Response>}
 */
export async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  let res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  // Transparent single retry on 401.
  if (res.status === 401) {
    const newToken = await refreshAccessToken().catch(() => null);
    if (newToken) {
      headers.set("Authorization", `Bearer ${newToken}`);
      res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
        credentials: "include",
      });
    } else {
      clearAccessToken();
    }
  }

  return res;
}

/**
 * @template T
 * @param {string} path
 * @param {RequestInit} [options]
 * @returns {Promise<import("../../../shared/types").ApiResponse<T>>}
 */
export async function apiJson(path, options) {
  const res = await apiFetch(path, options);
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = /** @type {Error & { status?: number }} */ (
      new Error(body?.error || "Request failed")
    );
    err.status = res.status;
    throw err;
  }
  return body;
}

// Conditional GET for live polling (§5). Sends the last ETag as
// If-None-Match so the server can answer 304 Not Modified when nothing
// changed. Returns { notModified, data, etag } — the caller decides
// whether to re-render, keeping the kitchen board idle on a 304.
/**
 * @template T
 * @param {string} path
 * @param {{ etag?: string | null }} [opts]
 * @returns {Promise<{ notModified: boolean; data: T | null; etag: string | null }>}
 */
export async function apiJsonConditional(path, { etag } = {}) {
  const headers = etag ? { "If-None-Match": etag } : undefined;
  const res = await apiFetch(path, { headers });

  if (res.status === 304) {
    return { notModified: true, data: null, etag: etag ?? null };
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = /** @type {Error & { status?: number }} */ (
      new Error(body?.error || "Request failed")
    );
    err.status = res.status;
    throw err;
  }
  return {
    notModified: false,
    data: body.data ?? null,
    etag: res.headers.get("etag") ?? null,
  };
}
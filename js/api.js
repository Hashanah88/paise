/* ==========================================================================
   Paisa — API client
   Same-origin JSON calls with the app's marker header. Used by the account
   screen and the sync layer; the rest of the app never calls fetch directly.
   ========================================================================== */

const Api = (() => {
  const CLIENT_HEADER = "web";
  let onUnauthorized = null;

  class ApiError extends Error {
    constructor(message, status, details) {
      super(message);
      this.status = status;
      this.details = details || null;
    }
  }

  function setUnauthorizedHandler(fn) {
    onUnauthorized = fn;
  }

  async function request(method, path, body) {
    const headers = { "X-Paisa-Client": CLIENT_HEADER, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let res;
    try {
      res = await fetch(path, {
        method,
        headers,
        credentials: "same-origin",
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      const e = new ApiError("You appear to be offline.", 0);
      e.offline = true;
      throw e;
    }

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (err) {
      data = null;
    }

    if (!res.ok) {
      if (res.status === 401 && onUnauthorized) onUnauthorized();
      throw new ApiError((data && data.error) || `Request failed (${res.status}).`, res.status, data && data.details);
    }

    return {
      data: data || {},
      rev: Number(res.headers.get("X-Paisa-Rev")) || 0,
    };
  }

  const get = (path) => request("GET", path);
  const post = (path, body) => request("POST", path, body === undefined ? {} : body);
  const patch = (path, body) => request("PATCH", path, body || {});
  const put = (path, body) => request("PUT", path, body || {});
  const del = (path) => request("DELETE", path);

  /** Is a Paisa API reachable from this page? False when opened as a file. */
  async function available() {
    if (!/^https?:$/.test(location.protocol)) return false;

    // Cache the answer so reloads don't repeat the probe (and its 404 on static
    // hosts). A positive answer is trusted for a minute; a negative one briefly.
    const KEY = "paisa.api.v1";
    try {
      const cached = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (cached && Date.now() < cached.until) return !!cached.ok;
    } catch (e) {}

    let ok = false;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch("api/health", { signal: controller.signal, credentials: "same-origin" });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        ok = !!(data && data.service === "paisa");
      }
    } catch (err) {
      ok = false;
    }

    try {
      sessionStorage.setItem(KEY, JSON.stringify({ ok, until: Date.now() + (ok ? 60_000 : 30_000) }));
    } catch (e) {}
    return ok;
  }

  return { get, post, patch, put, del, available, setUnauthorizedHandler, ApiError };
})();

/* hub-auth.js — SEC-0.2 client sign-in module (DRAFT, not deployed). Dependency-free; talks to Supabase Auth (GoTrue) over fetch.
 * Purpose: give the three static clients (hub-sync.js, fishing/cloud-sync.js, documents.js) a user access token so the protected functions accept them.
 * No sign-up here (accounts are created by the owner), no passwords stored: only the session {access_token, refresh_token, expires_at}.
 * Usage: HubAuth.init({ authUrl, apikey }); await HubAuth.requireLogin(); const res = await HubAuth.authFetch(url, init);
 */
(function (root) {
  "use strict";
  const state = { authUrl: "", apikey: "", storageKey: "hub-auth-session-v1", storage: null, fetch: null, refreshing: null, onAuthRequired: null, onForbidden: null };
  function init(opts) {
    state.authUrl = String(opts.authUrl || "").replace(/\/+$/, "");
    state.apikey = String(opts.apikey || "");
    state.storage = opts.storage || (typeof localStorage !== "undefined" ? localStorage : memoryStorage());
    state.fetch = opts.fetch || (typeof fetch !== "undefined" ? fetch.bind(root) : null);
    state.onAuthRequired = opts.onAuthRequired || null;
    state.onForbidden = opts.onForbidden || null;
    if (opts.storageKey) state.storageKey = opts.storageKey;
    if (!state.authUrl || !state.apikey || !state.fetch) throw new Error("HubAuth: authUrl, apikey and fetch are required");
  }
  function memoryStorage() { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; }
  function load() { try { return JSON.parse(state.storage.getItem(state.storageKey) || "null"); } catch (_) { return null; } }
  function save(s) { state.storage.setItem(state.storageKey, JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at })); }
  function clear() { state.storage.removeItem(state.storageKey); }
  function toSession(j) { return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600) }; }
  async function authCall(path, body, bearer) {
    const headers = { apikey: state.apikey, "Content-Type": "application/json" };
    if (bearer) headers.Authorization = "Bearer " + bearer;
    return state.fetch(state.authUrl + path, { method: "POST", headers, body: body ? JSON.stringify(body) : undefined });
  }
  async function signIn(email, password) {
    const r = await authCall("/token?grant_type=password", { email: String(email || "").trim(), password: String(password || "") });
    if (!r.ok) { clear(); return { ok: false, status: r.status }; }
    save(toSession(await r.json())); return { ok: true };
  }
  /* Email one-time code. create_user:false => never creates accounts; response is uniform so unknown emails are not revealed. */
  async function requestOtp(email) {
    email = String(email || "").trim();
    if (!email) return { ok: false, status: 400 };
    try {
      const r = await authCall("/otp", { email, create_user: false });
      return { ok: r.status !== 429 && r.status < 500, status: r.status };
    } catch (_) { return { ok: false, status: 0 }; }
  }
  async function verifyOtp(email, code) {
    code = String(code || "").replace(/\s+/g, "");
    if (!/^\d{6,10}$/.test(code)) return { ok: false, status: 400 };
    try {
      const r = await authCall("/verify", { type: "email", email: String(email || "").trim(), token: code });
      if (!r.ok) return { ok: false, status: r.status };
      save(toSession(await r.json())); return { ok: true };
    } catch (_) { return { ok: false, status: 0 }; }
  }
  async function refresh() {
    if (state.refreshing) return state.refreshing;
    const s = load(); if (!s || !s.refresh_token) return false;
    state.refreshing = (async () => {
      try {
        const r = await authCall("/token?grant_type=refresh_token", { refresh_token: s.refresh_token });
        if (!r.ok) { clear(); return false; }
        save(toSession(await r.json())); return true;
      } catch (_) { return false; } finally { state.refreshing = null; }
    })();
    return state.refreshing;
  }
  async function getToken() {
    let s = load(); if (!s) return null;
    if (s.expires_at - 60 <= Math.floor(Date.now() / 1000)) { if (!(await refresh())) return null; s = load(); }
    return s ? s.access_token : null;
  }
  async function authFetch(url, init) {
    init = init || {};
    async function once(tok) { const h = new Headers(init.headers || {}); if (tok) h.set("Authorization", "Bearer " + tok); return state.fetch(url, Object.assign({}, init, { headers: h })); }
    let tok = await getToken();
    if (!tok) { if (state.onAuthRequired) state.onAuthRequired(); return new Response(JSON.stringify({ ok: false, error: "login required" }), { status: 401 }); }
    let res = await once(tok);
    if (res.status === 401) { if (await refresh()) res = await once(await getToken()); if (res.status === 401) { clear(); if (state.onAuthRequired) state.onAuthRequired(); } }
    if (res.status === 403 && state.onForbidden) state.onForbidden();
    return res;
  }
  async function signOut() {
    const s = load(); clear();
    if (s && s.access_token) { try { await authCall("/logout?scope=local", null, s.access_token); } catch (_) { /* local session already cleared */ } }
  }
  function isSignedIn() { return !!load(); }
  /* Minimal login overlay (browser only), email-code flow. Builds DOM with textContent, never innerHTML. Resolves when sign-in succeeds. */
  function requireLogin() {
    if (isSignedIn() || typeof document === "undefined") return Promise.resolve(isSignedIn());
    return new Promise(resolve => {
      const box = document.createElement("div"); box.setAttribute("role", "dialog");
      box.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif";
      const f = document.createElement("form"); f.style.cssText = "background:#fff;padding:20px;border-radius:12px;min-width:280px;display:grid;gap:10px";
      const h = document.createElement("strong"); h.textContent = "Вход по коду из письма";
      const e = document.createElement("input"); e.type = "email"; e.autocomplete = "username"; e.required = true; e.placeholder = "Email";
      const c = document.createElement("input"); c.type = "text"; c.inputMode = "numeric"; c.autocomplete = "one-time-code"; c.maxLength = 10; c.placeholder = "Код из письма"; c.hidden = true;
      const m = document.createElement("div"); m.style.cssText = "color:#b3261e;min-height:1em;font-size:12px";
      const b = document.createElement("button"); b.type = "submit"; b.textContent = "Получить код";
      f.append(h, e, c, m, b); box.append(f); document.body.append(box);
      let step = 1;
      f.addEventListener("submit", async ev => {
        ev.preventDefault(); if (b.disabled) return; b.disabled = true; m.textContent = "";
        if (step === 1) {
          const r = await requestOtp(e.value);
          if (r.ok) { step = 2; e.readOnly = true; c.hidden = false; c.required = true; c.focus(); b.textContent = "Войти"; m.style.color = "#333"; m.textContent = "Если адрес разрешён, код отправлен."; }
          else m.textContent = r.status === 429 ? "Слишком часто, подождите" : "Не удалось отправить код";
          b.disabled = false; return;
        }
        const r = await verifyOtp(e.value, c.value); c.value = "";
        if (r.ok) { box.remove(); resolve(true); } else { m.style.color = "#b3261e"; m.textContent = r.status === 429 ? "Слишком много попыток, подождите" : "Неверный или просроченный код"; b.disabled = false; }
      });
    });
  }
  const api = { init, signIn, requestOtp, verifyOtp, signOut, getToken, authFetch, refresh, requireLogin, isSignedIn, _load: load, _save: save };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HubAuth = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
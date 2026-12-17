/* ==========================================================================
   Paisa — cloud sync
   Diffs the in-memory store against the last synced snapshot, pushes only the
   records that changed, and pulls other devices' changes by revision.
   Everything is queued in localStorage, so edits made offline survive a reload.
   ========================================================================== */

const Cloud = (() => {
  let QUEUE_KEY = null;
  let REV_KEY = null;
  const PULL_EVERY = 45_000;

  let active = false;
  let rev = 0;
  let baseline = null;
  let queue = [];
  let flushing = false;
  let applying = false;
  let timer = null;
  let statusHandler = null;
  let status = "local";

  /* ---------- storage ---------- */

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  /* ---------- snapshots & diff ---------- */

  const clone = (v) => JSON.parse(JSON.stringify(v));

  function snapshot(state) {
    return clone({
      onboarded: !!state.onboarded,
      theme: typeof Store !== "undefined" && Store.getTheme ? Store.getTheme() : "light",
      profile: state.profile,
      rules: state.rules,
      accounts: state.accounts,
      transactions: state.transactions,
      bills: state.bills,
      goals: state.goals,
      categories: state.categories.map((c) => ({ id: c.id, budget: c.budget })),
    });
  }

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function diffCollection(base, next, makeOps) {
    const ops = [];
    const baseMap = new Map(base.map((r) => [r.id, r]));
    const nextMap = new Map(next.map((r) => [r.id, r]));

    for (const row of next) {
      const before = baseMap.get(row.id);
      if (!before) ops.push(makeOps.create(row));
      else if (!same(before, row)) ops.push(makeOps.update(row));
    }
    for (const row of base) {
      if (!nextMap.has(row.id)) ops.push(makeOps.remove(row));
    }
    return ops;
  }

  function buildOps(base, next) {
    if (!base) return [];

    const ops = [];

    ops.push(
      ...diffCollection(base.accounts, next.accounts, {
        create: (a) => ({
          method: "POST",
          path: "api/accounts",
          body: { id: a.id, name: a.name, type: a.type, institution: a.institution, last4: a.last4, opening: a.opening, color: a.color },
        }),
        update: (a) => ({
          method: "PATCH",
          path: "api/accounts/" + encodeURIComponent(a.id),
          body: { name: a.name, type: a.type, institution: a.institution, last4: a.last4, opening: a.opening, color: a.color },
        }),
        remove: (a) => ({ method: "DELETE", path: "api/accounts/" + encodeURIComponent(a.id) + "?force=1" }),
      })
    );

    ops.push(
      ...diffCollection(base.bills, next.bills, {
        create: (b) => ({
          method: "POST",
          path: "api/bills",
          body: { id: b.id, name: b.name, amount: b.amount, dueDay: b.dueDay, categoryId: b.categoryId, accountId: b.accountId, active: b.active !== false },
        }),
        update: (b) => ({
          method: "PATCH",
          path: "api/bills/" + encodeURIComponent(b.id),
          body: { name: b.name, amount: b.amount, dueDay: b.dueDay, categoryId: b.categoryId, accountId: b.accountId, active: b.active !== false },
        }),
        remove: (b) => ({ method: "DELETE", path: "api/bills/" + encodeURIComponent(b.id) }),
      })
    );

    ops.push(
      ...diffCollection(base.goals, next.goals, {
        create: (g) => ({
          method: "POST",
          path: "api/goals",
          body: { id: g.id, name: g.name, emoji: g.emoji, target: g.target, saved: g.saved, categoryId: g.categoryId },
        }),
        update: (g) => ({
          method: "PATCH",
          path: "api/goals/" + encodeURIComponent(g.id),
          body: { name: g.name, emoji: g.emoji, target: g.target, saved: g.saved, categoryId: g.categoryId },
        }),
        remove: (g) => ({ method: "DELETE", path: "api/goals/" + encodeURIComponent(g.id) }),
      })
    );

    // Entries last on create (accounts must exist first) and first on delete.
    const entryOps = diffCollection(base.transactions, next.transactions, {
      create: (t) => ({
        method: "POST",
        path: "api/transactions",
        body: {
          id: t.id,
          clientId: t.id,
          type: t.type,
          amount: t.amount,
          accountId: t.accountId,
          toAccountId: t.toAccountId,
          categoryId: t.categoryId,
          date: t.date,
          note: t.note,
          billId: t.billId || null,
        },
      }),
      update: (t) => ({
        method: "PATCH",
        path: "api/transactions/" + encodeURIComponent(t.id),
        body: { type: t.type, amount: t.amount, accountId: t.accountId, toAccountId: t.toAccountId, categoryId: t.categoryId, date: t.date, note: t.note, billId: t.billId || null },
      }),
      remove: (t) => ({ method: "DELETE", path: "api/transactions/" + encodeURIComponent(t.id) }),
    });
    const entryDeletes = entryOps.filter((o) => o.method === "DELETE");
    const entryUpserts = entryOps.filter((o) => o.method !== "DELETE");
    ops.unshift(...entryDeletes);
    ops.push(...entryUpserts);

    // Budgets are a single call.
    const baseBudgets = new Map(base.categories.map((c) => [c.id, c.budget]));
    const changedBudgets = {};
    for (const c of next.categories) {
      if ((baseBudgets.get(c.id) || null) !== (c.budget || null)) changedBudgets[c.id] = c.budget == null ? null : c.budget;
    }
    if (Object.keys(changedBudgets).length) ops.push({ method: "PUT", path: "api/budgets", body: { budgets: changedBudgets } });

    const p = next.profile || {};
    const bp = base.profile || {};
    if (
      p.name !== bp.name ||
      (p.upiId || "") !== (bp.upiId || "") ||
      p.income !== bp.income ||
      p.payDay !== bp.payDay ||
      p.currency !== bp.currency ||
      p.locale !== bp.locale ||
      !same(p.split || {}, bp.split || {})
    ) {
      ops.push({
        method: "PATCH",
        path: "api/profile",
        body: { name: p.name, upiId: p.upiId || "", income: p.income, payDay: p.payDay, split: p.split, currency: p.currency, locale: p.locale },
      });
    }

    if (!same(next.rules || {}, base.rules || {})) {
      const r = next.rules || {};
      ops.push({ method: "PUT", path: "api/rules", body: { waitHours: r.waitHours, bigPurchase: r.bigPurchase, treat: r.treat } });
    }

    const prefs = {};
    if (!!next.onboarded !== !!base.onboarded) prefs.onboarded = !!next.onboarded;
    if (next.theme && next.theme !== base.theme) prefs.theme = next.theme;
    if (Object.keys(prefs).length) ops.push({ method: "PATCH", path: "api/settings", body: prefs });

    return ops;
  }

  /* ---------- queue ---------- */

  function persistQueue() {
    saveJson(QUEUE_KEY, queue);
  }

  function enqueue(ops) {
    if (!ops.length) return;
    queue.push(...ops);
    persistQueue();
  }

  function setStatus(next) {
    status = next;
    if (statusHandler) {
      try {
        statusHandler(next, queue.length);
      } catch (e) {}
    }
  }

  async function flush() {
    if (!active || flushing || !queue.length) return;
    flushing = true;
    setStatus("syncing");

    let failed = false;

    const send = (op) => {
      switch (op.method) {
        case "POST": return Api.post(op.path, op.body);
        case "PATCH": return Api.patch(op.path, op.body);
        case "PUT": return Api.put(op.path, op.body);
        case "DELETE": return Api.del(op.path);
        default: throw new Error("Unknown method " + op.method);
      }
    };

    while (queue.length) {
      const op = queue[0];
      try {
        const res = await send(op);
        if (res && res.rev > rev) rev = res.rev;
        queue.shift();
        persistQueue();
        saveJson(REV_KEY, rev);
      } catch (err) {
        if (err && err.offline) {
          failed = true;
          setStatus("offline");
          break;
        }
        // Never discard a queued change automatically. Authentication,
        // validation, permission, and server errors need attention; retaining
        // the operation prevents silent loss of the user's data.
        console.warn("Paisa sync: keeping rejected change in queue", op.path, err && err.message);
        failed = true;
        setStatus(err && err.status === 401 ? "auth" : (err && err.offline ? "offline" : "error"));
        break;
      }
    }

    flushing = false;
    if (failed) return;

    baseline = snapshot(Store.state);
    setStatus("synced");
  }

  /** Replace local state with the server's copy after an inconsistency. */
  async function fullResync() {
    try {
      const { data } = await Api.get("api/state");
      applying = true;
      try {
        Store.hydrate(data);
        rev = Number(data.rev) || rev;
        saveJson(REV_KEY, rev);
      } finally {
        applying = false;
      }
      baseline = snapshot(Store.state);
    } catch (err) {
      if (err && err.offline) setStatus("offline");
    }
  }

  /* ---------- pull ---------- */

  function upsert(list, row) {
    const i = list.findIndex((r) => r.id === row.id);
    if (i >= 0) list[i] = row;
    else list.push(row);
  }

  function applyRemote(payload) {
    applying = true;
    try {
      const st = Store.state;
      if (payload.profile) st.profile = { ...st.profile, ...payload.profile, split: { ...st.profile.split, ...(payload.profile.split || {}) } };
      if (payload.rules) st.rules = { ...st.rules, ...payload.rules };
      if (payload.onboarded !== null && payload.onboarded !== undefined) st.onboarded = !!payload.onboarded;
      if ((payload.theme === "dark" || payload.theme === "light") && Store.getTheme() !== payload.theme) {
        Store.setTheme(payload.theme);
      }

      (payload.accounts || []).forEach((r) => upsert(st.accounts, r));
      (payload.transactions || []).forEach((r) => upsert(st.transactions, r));
      (payload.bills || []).forEach((r) => upsert(st.bills, r));
      (payload.goals || []).forEach((r) => upsert(st.goals, r));
      (payload.categories || []).forEach((r) => {
        const c = st.categories.find((x) => x.id === r.id);
        if (c) {
          c.name = r.name;
          c.group = r.group;
          c.icon = r.icon;
          c.weight = r.weight;
          c.budget = r.budget;
        } else {
          st.categories.push({ ...r });
        }
      });

      const del = payload.deleted || {};
      const drop = (list, ids) => {
        if (!ids || !ids.length) return;
        const set = new Set(ids);
        for (let i = list.length - 1; i >= 0; i--) if (set.has(list[i].id)) list.splice(i, 1);
      };
      drop(st.accounts, del.accounts);
      drop(st.transactions, del.transactions);
      drop(st.bills, del.bills);
      drop(st.goals, del.goals);

      if (payload.rev) rev = payload.rev;
      saveJson(REV_KEY, rev);
      Store.commit();
    } finally {
      applying = false;
    }
    baseline = snapshot(Store.state);
  }

  async function pull() {
    if (!active || flushing || queue.length) return;
    try {
      const { data } = await Api.get("api/sync?since=" + rev);
      if (data.rev && data.rev > rev) applyRemote(data);
      setStatus("synced");
    } catch (err) {
      if (err && err.offline) setStatus("offline");
    }
  }

  async function syncNow() {
    if (!active) return;
    await flush();
    await pull();
  }

  /* ---------- lifecycle ---------- */

  function onLocalChange() {
    if (!active || applying) return;
    const ops = buildOps(baseline, snapshot(Store.state));
    if (ops.length) {
      enqueue(ops);
      // Optimistically move the baseline so the same diff is not queued twice
      // while the request is in flight.
      baseline = snapshot(Store.state);
      flush();
    }
  }

  async function start({ onStatus } = {}) {
    if (active) return;
    statusHandler = onStatus || null;
    // Keep each account's offline queue and revision separate. A different
    // user signing in on the same browser must never upload the previous
    // user's pending operations under the new session.
    let user;
    try {
      // Supabase restores the cached session locally, so this remains usable
      // when the device starts offline.
      const { data, error } = await window.PaisaSupabase.auth.getSession();
      if (error) throw error;
      user = data && data.session && data.session.user;
      if (!user || !user.id) throw new Error("Could not identify the signed-in account.");
    } catch (err) {
      setStatus(err && /fetch|network|offline/i.test(String(err && err.message || "")) ? "offline" : "error");
      return;
    }
    QUEUE_KEY = "paisa.queue.v1." + user.id;
    REV_KEY = "paisa.rev.v1." + user.id;
    active = true;
    rev = Number(loadJson(REV_KEY, 0)) || 0;
    queue = loadJson(QUEUE_KEY, []);
    baseline = snapshot(Store.state);

    window.addEventListener("store:change", onLocalChange);
    window.addEventListener("online", () => syncNow());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") syncNow();
    });

    timer = setInterval(() => {
      if (document.visibilityState === "visible") syncNow();
    }, PULL_EVERY);

    setStatus(queue.length ? "syncing" : "synced");
    flush().then(pull);
  }

  function stop() {
    active = false;
    if (timer) clearInterval(timer);
    timer = null;
    window.removeEventListener("store:change", onLocalChange);
    // Keep this user's pending queue and revision on sign-out. The next
    // session for the same account can safely resume it; another account uses
    // a different pair of storage keys.
    queue = [];
    baseline = null;
    setStatus("local");
  }

  function setRev(next) {
    rev = Number(next) || 0;
    saveJson(REV_KEY, rev);
  }

  /**
   * Replace local state with an authoritative server copy (after import, a
   * sign-in, or a forced resync) without queuing the difference as edits.
   */
  function adopt(state, nextRev) {
    applying = true;
    try {
      Store.hydrate(state);
      if (nextRev !== undefined && nextRev !== null) rev = Number(nextRev) || rev;
      else if (state && state.rev) rev = Number(state.rev) || rev;
      baseline = snapshot(Store.state);
    } finally {
      applying = false;
    }
    saveJson(REV_KEY, rev);
    if (state && (state.theme === "dark" || state.theme === "light") && Store.getTheme() !== state.theme) {
      Store.setTheme(state.theme);
    }
    setStatus(active ? "synced" : "local");
  }

  return {
    start,
    stop,
    syncNow,
    setRev,
    adopt,
    resetBaseline: () => {
      baseline = snapshot(Store.state);
    },
    get active() {
      return active;
    },
    get status() {
      return status;
    },
    get pending() {
      return queue.length;
    },
  };
})();

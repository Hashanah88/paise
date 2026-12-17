/* ==========================================================================
   Paisa — data store, money math, and persistence
   All data lives in this browser (localStorage). No network calls.
   ========================================================================== */

const Store = (() => {
  const KEY = "paisa.state.v2";
  const THEME_KEY = "paisa.theme";

  /* ---------- small utilities ---------- */

  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const uid = (p = "id") =>
    p + "_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

  function iso(date = new Date()) {
    const d = new Date(date);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }
  function todayISO() {
    return iso(new Date());
  }
  function addDays(dateStr, days) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d + days);
    return iso(dt);
  }
  function monthKey(dateStr) {
    return (dateStr || todayISO()).slice(0, 7);
  }
  function thisMonth() {
    return todayISO().slice(0, 7);
  }
  function shiftMonth(mk, n) {
    const [y, m] = mk.split("-").map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return iso(d).slice(0, 7);
  }
  function daysInMonth(mk) {
    const [y, m] = mk.split("-").map(Number);
    return new Date(y, m, 0).getDate();
  }
  function monthName(mk, style = "long") {
    const [y, m] = mk.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(state.profile.locale || "en-IN", {
      month: style,
      year: "numeric",
    });
  }
  function dayMonthLabel(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(state.profile.locale || "en-IN", {
      day: "numeric",
      month: "short",
    });
  }
  function weekdayLabel(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(state.profile.locale || "en-IN", {
      weekday: "short",
    });
  }
  function elapsedFraction(mk) {
    const today = todayISO();
    if (monthKey(today) !== mk) {
      return mk < thisMonth() ? 1 : 0;
    }
    const day = Number(today.slice(8, 10));
    return Math.min(1, day / daysInMonth(mk));
  }
  function daysLeftInMonth() {
    const day = Number(todayISO().slice(8, 10));
    return Math.max(1, daysInMonth(thisMonth()) - day + 1);
  }

  /* ---------- catalogs ---------- */

  const GROUPS = {
    needs: { label: "Needs", short: "Needs", color: "var(--needs)", blurb: "Bills, food, transport — the essentials." },
    wants: { label: "Wants", short: "Wants", color: "var(--wants)", blurb: "Joy, convenience, and nice-to-haves." },
    savings: { label: "Savings", short: "Savings", color: "var(--savings)", blurb: "Money kept for later." },
    income: { label: "Income", short: "Income", color: "var(--good)", blurb: "Money coming in." },
  };

  const DEFAULT_CATEGORIES = [
    { id: "rent", name: "Rent & housing", group: "needs", icon: "🏠", weight: 28 },
    { id: "groceries", name: "Groceries", group: "needs", icon: "🛒", weight: 16 },
    { id: "utilities", name: "Utilities", group: "needs", icon: "💡", weight: 6 },
    { id: "transport", name: "Transport", group: "needs", icon: "🚌", weight: 8 },
    { id: "health", name: "Health", group: "needs", icon: "💊", weight: 6 },
    { id: "insurance", name: "Insurance", group: "needs", icon: "🛡️", weight: 5 },
    { id: "education", name: "Education", group: "needs", icon: "🎓", weight: 4 },
    { id: "loans", name: "Loan EMI", group: "needs", icon: "🏦", weight: 5 },
    { id: "dining", name: "Dining out", group: "wants", icon: "🍽️", weight: 9 },
    { id: "shopping", name: "Shopping", group: "wants", icon: "🛍️", weight: 7 },
    { id: "entertainment", name: "Entertainment", group: "wants", icon: "🎬", weight: 4 },
    { id: "subscriptions", name: "Subscriptions", group: "wants", icon: "🔁", weight: 3 },
    { id: "travel", name: "Travel", group: "wants", icon: "✈️", weight: 4 },
    { id: "personal", name: "Personal care", group: "wants", icon: "💅", weight: 3 },
    { id: "gifts", name: "Gifts & giving", group: "wants", icon: "🎁", weight: 3 },
    { id: "fitness", name: "Fitness", group: "wants", icon: "🏋️", weight: 3 },
    { id: "emergency", name: "Emergency fund", group: "savings", icon: "🛟", weight: 10 },
    { id: "invest", name: "Investments", group: "savings", icon: "📈", weight: 8 },
    { id: "retirement", name: "Retirement", group: "savings", icon: "🌱", weight: 2 },
    { id: "salary", name: "Salary", group: "income", icon: "💼" },
    { id: "freelance", name: "Freelance", group: "income", icon: "💻" },
    { id: "interest", name: "Interest", group: "income", icon: "🪙" },
    { id: "other-income", name: "Other income", group: "income", icon: "➕" },
  ];

  const ACCOUNT_TYPES = {
    bank: { label: "Bank account", icon: "bank", color: "#116b4f" },
    cash: { label: "Cash", icon: "cash", color: "#a9781f" },
    card: { label: "Credit card", icon: "card", color: "#b0432d" },
    wallet: { label: "Wallet / UPI", icon: "wallet", color: "#4b6aa8" },
    savings: { label: "Savings / deposits", icon: "piggy", color: "#2c8a63" },
  };

  const CURRENCIES = [
    { code: "INR", locale: "en-IN" },
    { code: "USD", locale: "en-US" },
    { code: "EUR", locale: "de-DE" },
    { code: "GBP", locale: "en-GB" },
    { code: "AED", locale: "en-AE" },
    { code: "AUD", locale: "en-AU" },
    { code: "CAD", locale: "en-CA" },
    { code: "SGD", locale: "en-SG" },
    { code: "JPY", locale: "ja-JP" },
  ];

  /* ---------- default state ---------- */

  function blankState() {
    return {
      version: 2,
      onboarded: false,
      profile: {
        name: "",
        upiId: "",
        income: 0,
        payDay: 1,
        split: { needs: 50, wants: 30, savings: 20 },
        currency: "INR",
        locale: "en-IN",
      },
      accounts: [],
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, budget: null })),
      transactions: [],
      bills: [],
      goals: [],
      rules: { waitHours: 24, bigPurchase: 3000, treat: 300 },
      createdAt: new Date().toISOString(),
    };
  }

  /* ---------- persistence ---------- */

  function normalize(raw) {
    const base = blankState();
    const s = { ...base, ...(raw || {}) };
    s.profile = { ...base.profile, ...(raw && raw.profile ? raw.profile : {}) };
    s.profile.split = { ...base.profile.split, ...(raw && raw.profile && raw.profile.split ? raw.profile.split : {}) };
    s.rules = { ...base.rules, ...(raw && raw.rules ? raw.rules : {}) };
    s.accounts = Array.isArray(s.accounts) ? s.accounts : [];
    s.transactions = Array.isArray(s.transactions) ? s.transactions : [];
    s.bills = Array.isArray(s.bills) ? s.bills : [];
    s.goals = Array.isArray(s.goals) ? s.goals : [];
    const storedCats = Array.isArray(raw && raw.categories) ? raw.categories : [];
    s.categories = DEFAULT_CATEGORIES.map((def) => {
      const old = storedCats.find((c) => c && c.id === def.id);
      return old ? { ...def, ...old } : { ...def, budget: null };
    });
    storedCats.filter((c) => c && !DEFAULT_CATEGORIES.some((d) => d.id === c.id)).forEach((c) => s.categories.push(c));
    return s;
  }

  let state;
  try {
    const raw = localStorage.getItem(KEY);
    state = raw ? normalize(JSON.parse(raw)) : blankState();
  } catch (err) {
    console.warn("Paisa: could not read saved data, starting fresh.", err);
    state = blankState();
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.warn("Paisa: could not save data.", err);
      return false;
    }
  }

  function commit() {
    save();
    window.dispatchEvent(new CustomEvent("store:change"));
  }

  /** Replace the whole state from the server, keeping the UI consistent. */
  function hydrate(next) {
    state = normalize(next);
    save();
    window.dispatchEvent(new CustomEvent("store:change"));
  }

  /* ---------- formatting ---------- */

  function fmt(n, opts = {}) {
    const value = Number(n) || 0;
    const currency = state.profile.currency || "INR";
    const locale = state.profile.locale || "en-IN";
    const hasCents = Math.abs(value - Math.round(value)) > 0.004;
    const maxDigits = opts.decimals === 2 || hasCents ? 2 : 0;
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        maximumFractionDigits: maxDigits,
        minimumFractionDigits: opts.decimals === 2 ? 2 : 0,
        notation: opts.compact ? "compact" : "standard",
        signDisplay: opts.sign ? "exceptZero" : "auto",
      }).format(value);
    } catch (e) {
      return (opts.sign && value > 0 ? "+" : "") + value.toFixed(0);
    }
  }

  function currencySymbol() {
    try {
      const parts = new Intl.NumberFormat(state.profile.locale || "en-IN", {
        style: "currency",
        currency: state.profile.currency || "INR",
        currencyDisplay: "narrowSymbol",
      }).formatToParts(0);
      const p = parts.find((x) => x.type === "currency");
      return p ? p.value : "₹";
    } catch (e) {
      return "₹";
    }
  }

  function pct(n, digits = 0) {
    if (!isFinite(n)) return "0%";
    return Number(n).toFixed(digits) + "%";
  }

  /* ---------- UPI ---------- */

  const UPI_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z][A-Za-z0-9.-]{1,63}$/;

  function normalizeUpiId(value) {
    return String(value == null ? "" : value).trim();
  }

  function validUpiId(value) {
    return UPI_RE.test(normalizeUpiId(value));
  }

  /** Build a upi://pay link. Never stores bank secrets; the UPI app handles payment. */
  function upiPayLink({ upiId, name, amount, note }) {
    const params = [
      ["pa", normalizeUpiId(upiId)],
      ["pn", String(name || "").trim()],
      ["am", amount ? Number(amount).toFixed(2) : ""],
      ["cu", state.profile.currency || "INR"],
      ["tn", String(note || "").trim()],
    ];
    return (
      "upi://pay?" +
      params
        .filter(([, v]) => v !== "")
        .map(([k, v]) => k + "=" + encodeURIComponent(v))
        .join("&")
    );
  }

  /* ---------- lookups ---------- */

  const cat = (id) => state.categories.find((c) => c.id === id) || { id, name: "Uncategorised", group: "wants", icon: "•" };
  const acct = (id) => state.accounts.find((a) => a.id === id) || { id, name: "Unknown account", type: "bank", opening: 0 };
  const catGroup = (id) => cat(id).group;
  const accountType = (type) => ACCOUNT_TYPES[type] || ACCOUNT_TYPES.bank;

  const categoriesByGroup = (group) => state.categories.filter((c) => c.group === group);

  /* ---------- balances ---------- */

  function balanceOf(accountId) {
    const a = state.accounts.find((x) => x.id === accountId);
    if (!a) return 0;
    let bal = Number(a.opening) || 0;
    for (const t of state.transactions) {
      const amt = Number(t.amount) || 0;
      if (t.type === "income" && t.accountId === accountId) bal += amt;
      else if (t.type === "expense" && t.accountId === accountId) bal -= amt;
      else if (t.type === "transfer") {
        if (t.accountId === accountId) bal -= amt;
        if (t.toAccountId === accountId) bal += amt;
      }
    }
    return round2(bal);
  }

  function balances() {
    const out = {};
    state.accounts.forEach((a) => (out[a.id] = balanceOf(a.id)));
    return out;
  }

  function netWorth() {
    return round2(state.accounts.reduce((sum, a) => sum + balanceOf(a.id), 0));
  }

  function assetsAndDebts() {
    let assets = 0;
    let debts = 0;
    state.accounts.forEach((a) => {
      const b = balanceOf(a.id);
      if (b >= 0) assets += b;
      else debts += -b;
    });
    return { assets: round2(assets), debts: round2(debts) };
  }

  function cardDebt() {
    return round2(
      state.accounts
        .filter((a) => a.type === "card")
        .reduce((sum, a) => sum + Math.max(0, -balanceOf(a.id)), 0)
    );
  }

  /* ---------- month summaries ---------- */

  function txInMonth(mk) {
    return state.transactions.filter((t) => monthKey(t.date) === mk);
  }

  function summary(mk = thisMonth()) {
    const txs = txInMonth(mk);
    let income = 0;
    let expense = 0;
    const byCat = {};
    const byGroup = { needs: 0, wants: 0, savings: 0, income: 0 };
    let expenseCount = 0;
    for (const t of txs) {
      const amt = Number(t.amount) || 0;
      if (t.type === "income") {
        income += amt;
        byGroup.income += amt;
      } else if (t.type === "expense") {
        expense += amt;
        expenseCount += 1;
        const g = catGroup(t.categoryId);
        if (byGroup[g] === undefined) byGroup[g] = 0;
        byGroup[g] += amt;
        byCat[t.categoryId || "?"] = (byCat[t.categoryId || "?"] || 0) + amt;
      }
    }
    const consumption = byGroup.needs + byGroup.wants;
    const savingsRate = income > 0 ? ((income - consumption) / income) * 100 : 0;
    return {
      month: mk,
      hasIncome: income > 0,
      txs,
      income: round2(income),
      expense: round2(expense),
      consumption: round2(consumption),
      needs: round2(byGroup.needs || 0),
      wants: round2(byGroup.wants || 0),
      savings: round2(byGroup.savings || 0),
      byCat,
      byGroup,
      expenseCount,
      savingsRate: Math.max(-999, Math.min(100, savingsRate)),
    };
  }

  function rangeMonths(n, endMk = thisMonth()) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(shiftMonth(endMk, -i));
    return out;
  }

  function planIncome() {
    const planned = Number(state.profile.income) || 0;
    if (planned > 0) return planned;
    const months = rangeMonths(3).map((mk) => summary(mk).income).filter((x) => x > 0);
    if (!months.length) return 0;
    return round2(months.reduce((a, b) => a + b, 0) / months.length);
  }

  function split() {
    const s = state.profile.split || { needs: 50, wants: 30, savings: 20 };
    return { needs: Number(s.needs) || 0, wants: Number(s.wants) || 0, savings: Number(s.savings) || 0 };
  }

  function groupTarget(group) {
    return round2((planIncome() * (split()[group] || 0)) / 100);
  }

  function groupWeight(group) {
    return categoriesByGroup(group).reduce((sum, c) => sum + (Number(c.weight) || 1), 0);
  }

  function budgetFor(categoryId) {
    const c = cat(categoryId);
    if (c.budget !== null && c.budget !== undefined && c.budget !== "") return Number(c.budget) || 0;
    const w = groupWeight(c.group);
    if (!w) return 0;
    return round2(groupTarget(c.group) * ((Number(c.weight) || 1) / w));
  }

  function monthStats(mk = thisMonth()) {
    const s = summary(mk);
    const planned = planIncome();
    const targetSavings = round2((planned * split().savings) / 100);
    // What is still free after the savings target and this month's consumption?
    const comfort = round2(planned - targetSavings - s.needs - s.wants);
    const targetNeeds = groupTarget("needs");
    const targetWants = groupTarget("wants");
    const isCurrent = mk === thisMonth();
    const daysLeft = isCurrent ? daysLeftInMonth() : 0;
    const dailyAllowance = isCurrent ? Math.round(Math.max(0, comfort) / Math.max(1, daysLeft)) : 0;
    const income = s.income > 0 ? s.income : planned;
    const retained = round2(income - s.consumption);
    const savedPctOfPlan = planned > 0 ? (retained / planned) * 100 : 0;
    return {
      ...s,
      planned,
      targetSavings,
      targetNeeds,
      targetWants,
      comfort,
      dailyAllowance,
      daysLeft,
      elapsed: elapsedFraction(mk),
      incomeBasis: income,
      retained,
      savedPctOfPlan,
      needsPct: planned ? (s.needs / planned) * 100 : 0,
      wantsPct: planned ? (s.wants / planned) * 100 : 0,
      savingsPct: planned ? (Math.max(0, retained) / planned) * 100 : 0,
    };
  }

  function topCategories(mk = thisMonth(), group = null, limit = 5) {
    const s = summary(mk);
    return Object.entries(s.byCat)
      .filter(([id]) => !group || catGroup(id) === group)
      .map(([id, amount]) => ({ category: cat(id), amount: round2(amount), budget: budgetFor(id) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, limit);
  }

  function monthlyTrend(n = 6) {
    return rangeMonths(n).map((mk) => {
      const s = summary(mk);
      return { month: mk, income: s.income, spend: s.needs + s.wants, savings: s.savings };
    });
  }

  function averageWants(months = 3) {
    const list = rangeMonths(months, shiftMonth(thisMonth(), -1)).map((mk) => summary(mk).wants);
    const filled = list.filter((n) => n > 0);
    return filled.length ? round2(filled.reduce((a, b) => a + b, 0) / filled.length) : 0;
  }

  /* ---------- statements ---------- */

  function statement({ accountId = "all", from, to }) {
    const start = from || shiftMonth(thisMonth(), -1) + "-01";
    const end = to || todayISO();
    const all = accountId === "all";
    const opening = (() => {
      if (all) {
        let bal = state.accounts.reduce((sum, a) => sum + (Number(a.opening) || 0), 0);
        for (const t of state.transactions) {
          if (t.date >= start) continue;
          const amt = Number(t.amount) || 0;
          if (t.type === "income") bal += amt;
          else if (t.type === "expense") bal -= amt;
          // Transfers net to zero across all accounts.
        }
        return round2(bal);
      }
      let bal = Number((state.accounts.find((a) => a.id === accountId) || {}).opening) || 0;
      for (const t of state.transactions) {
        if (t.date >= start) continue;
        const amt = Number(t.amount) || 0;
        if (t.type === "income" && t.accountId === accountId) bal += amt;
        else if (t.type === "expense" && t.accountId === accountId) bal -= amt;
        else if (t.type === "transfer") {
          if (t.accountId === accountId) bal -= amt;
          if (t.toAccountId === accountId) bal += amt;
        }
      }
      return round2(bal);
    })();

    const rows = [];
    for (const t of state.transactions) {
      if (t.date < start || t.date > end) continue;
      const amt = Number(t.amount) || 0;
      if (t.type === "income") {
        if (all || t.accountId === accountId) {
          rows.push({
            ...t,
            signed: amt,
            label: cat(t.categoryId).name,
            accountLabel: acct(t.accountId).name,
          });
        }
      } else if (t.type === "expense") {
        if (all || t.accountId === accountId) {
          rows.push({
            ...t,
            signed: -amt,
            label: cat(t.categoryId).name,
            accountLabel: acct(t.accountId).name,
          });
        }
      } else if (!all) {
        if (t.accountId === accountId) {
          rows.push({ ...t, signed: -amt, label: "Transfer to " + acct(t.toAccountId).name, accountLabel: acct(t.accountId).name });
        } else if (t.toAccountId === accountId) {
          rows.push({ ...t, signed: amt, label: "Transfer from " + acct(t.accountId).name, accountLabel: acct(t.accountId).name });
        }
      }
    }
    rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.createdAt || "").localeCompare(String(b.createdAt || ""))));
    let running = opening;
    rows.forEach((r) => {
      running = round2(running + r.signed);
      r.running = running;
    });
    const totalIn = round2(rows.filter((r) => r.signed > 0).reduce((s, r) => s + r.signed, 0));
    const totalOut = round2(rows.filter((r) => r.signed < 0).reduce((s, r) => s + Math.abs(r.signed), 0));
    return {
      rows: rows.slice().reverse(),
      opening,
      totalIn,
      totalOut,
      closing: round2(opening + totalIn - totalOut),
      from: start,
      to: end,
      accountId,
    };
  }

  /* ---------- bills ---------- */

  function billStatus(bill, mk = thisMonth()) {
    const dim = daysInMonth(mk);
    const dueDay = Math.min(Number(bill.dueDay) || 1, dim);
    const dueDate = `${mk}-${String(dueDay).padStart(2, "0")}`;
    const paid = state.transactions.some((t) => t.billId === bill.id && monthKey(t.date) === mk);
    const diff = Math.round(
      (new Date(dueDate + "T00:00:00") - new Date(todayISO() + "T00:00:00")) / 86400000
    );
    let status = "upcoming";
    if (paid) status = "paid";
    else if (mk === thisMonth() && diff < 0) status = "overdue";
    else if (mk === thisMonth() && diff <= 3) status = "due";
    return { dueDate, dueDay, paid, diff, status };
  }

  function upcomingBills(days = null) {
    if (!state.accounts.length) return [];
    return state.bills
      .filter((b) => b.active !== false)
      .map((b) => ({ ...b, ...billStatus(b) }))
      .filter((b) => !b.paid)
      .filter((b) => (days === null ? true : b.status === "overdue" || b.diff <= days))
      .sort((a, b) => a.diff - b.diff);
  }

  function billsDueSoonTotal(days = 7) {
    return round2(
      upcomingBills()
        .filter((b) => b.diff <= days)
        .reduce((s, b) => s + (Number(b.amount) || 0), 0)
    );
  }

  /* ---------- goals ---------- */

  function goalProgress(goal) {
    const target = Number(goal.target) || 0;
    const saved = Number(goal.saved) || 0;
    return {
      pct: target > 0 ? Math.min(100, Math.max(0, (saved / target) * 100)) : 0,
      remaining: Math.max(0, target - saved),
    };
  }

  /* ---------- quick-add helpers ---------- */

  function addTransaction(tx) {
    const entry = {
      id: uid("tx"),
      createdAt: new Date().toISOString(),
      date: tx.date || todayISO(),
      type: tx.type,
      amount: round2(Math.abs(Number(tx.amount) || 0)),
      accountId: tx.accountId,
      categoryId: tx.categoryId || null,
      note: (tx.note || "").trim(),
      toAccountId: tx.toAccountId || null,
      billId: tx.billId || null,
    };
    if (entry.type === "transfer" && entry.accountId === entry.toAccountId) return null;
    state.transactions.push(entry);
    commit();
    return entry;
  }

  function updateTransaction(id, patch) {
    const t = state.transactions.find((x) => x.id === id);
    if (!t) return;
    Object.assign(t, patch);
    t.amount = round2(Math.abs(Number(t.amount) || 0));
    commit();
  }

  function deleteTransaction(id) {
    const i = state.transactions.findIndex((t) => t.id === id);
    if (i >= 0) state.transactions.splice(i, 1);
    commit();
  }

  /* ---------- backup ---------- */

  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  function importJSON(text) {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.transactions)) {
      throw new Error("This does not look like a Paisa backup file.");
    }
    state = normalize(parsed);
    commit();
    return state;
  }

  function reset({ keepTheme = true } = {}) {
    const theme = state.settings && state.settings.theme;
    state = blankState();
    if (keepTheme && theme) state.settings = { theme };
    commit();
  }

  function csvCell(v) {
    return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  }

  function statementCSV(st) {
    const head = ["Date", "Description", "Type", "Account", "Amount", "Balance"];
    const lines = st.rows
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .map((r) =>
        [r.date, r.note ? `${r.label} — ${r.note}` : r.label, r.type, r.accountLabel, r.signed.toFixed(2), r.running.toFixed(2)]
          .map(csvCell)
          .join(",")
      );
    const meta = [
      ["Paisa statement"],
      ["Period", st.from, st.to],
      ["Opening", st.opening.toFixed(2)],
      ["Money in", st.totalIn.toFixed(2)],
      ["Money out", st.totalOut.toFixed(2)],
      ["Closing", st.closing.toFixed(2)],
      [],
    ]
      .map((r) => r.map(csvCell).join(","))
      .join("\n");
    return meta + "\n" + [head.map(csvCell).join(","), ...lines].join("\n");
  }

  /* ---------- demo ---------- */

  function demoState() {
    const s = blankState();
    s.onboarded = true;
    s.profile = {
      name: "Divya",
      income: 85000,
      payDay: 1,
      split: { needs: 50, wants: 30, savings: 20 },
      currency: "INR",
      locale: "en-IN",
    };
    s.accounts = [
      { id: "acc_hdfc", name: "HDFC Bank", type: "bank", institution: "HDFC", last4: "4821", opening: 42000, color: "#116b4f" },
      { id: "acc_cash", name: "Cash wallet", type: "cash", institution: "", last4: "", opening: 3500, color: "#a9781f" },
      { id: "acc_savings", name: "ICICI Savings", type: "savings", institution: "ICICI", last4: "9034", opening: 120000, color: "#2c8a63" },
      { id: "acc_card", name: "Axis Credit Card", type: "card", institution: "Axis", last4: "1187", opening: 0, color: "#b0432d" },
    ];
    s.bills = [
      { id: "bill_rent", name: "Rent", amount: 22000, dueDay: 3, categoryId: "rent", accountId: "acc_hdfc", active: true },
      { id: "bill_power", name: "Electricity", amount: 2400, dueDay: 8, categoryId: "utilities", accountId: "acc_hdfc", active: true },
      { id: "bill_net", name: "Internet", amount: 999, dueDay: 12, categoryId: "utilities", accountId: "acc_hdfc", active: true },
      { id: "bill_card", name: "Card payment", amount: 948, dueDay: 15, categoryId: "loans", accountId: "acc_hdfc", active: true },
      { id: "bill_mobile", name: "Mobile plan", amount: 599, dueDay: 20, categoryId: "utilities", accountId: "acc_cash", active: true },
    ];
    s.goals = [
      { id: "goal_ef", name: "Emergency fund", emoji: "🛟", target: 300000, saved: 120000, categoryId: "emergency" },
      { id: "goal_trip", name: "Japan trip", emoji: "🗾", target: 150000, saved: 35000, categoryId: "invest" },
    ];

    const today = new Date();
    const todayStr = todayISO();
    let txSeq = 0;
    const push = (monthOffset, day, tx) => {
      const base = new Date(today.getFullYear(), today.getMonth() - monthOffset, 1);
      const dim = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
      const dateStr = iso(new Date(base.getFullYear(), base.getMonth(), Math.min(day, dim)));
      if (dateStr > todayStr) return;
      s.transactions.push({
        id: "tx_demo_" + txSeq,
        createdAt: new Date(base.getFullYear(), base.getMonth(), Math.min(day, dim), 9, (txSeq * 7) % 60).toISOString(),
        date: dateStr,
        type: tx.type || "expense",
        amount: tx.amount,
        accountId: tx.accountId || "acc_hdfc",
        toAccountId: tx.toAccountId || null,
        categoryId: tx.categoryId,
        note: tx.note || "",
        billId: tx.billId || null,
      });
      txSeq++;
    };

    for (let m = 5; m >= 0; m--) {
      push(m, 1, { type: "income", amount: 85000, accountId: "acc_hdfc", categoryId: "salary", note: "Monthly salary" });
      push(m, 2, { amount: 8000, categoryId: "invest", note: "Index fund SIP" });
      push(m, 2, { amount: 5000, categoryId: "emergency", note: "Emergency fund top-up" });
      push(m, 3, { amount: 22000, categoryId: "rent", note: "Rent", billId: "bill_rent" });
      push(m, 4, { type: "transfer", amount: 8000, accountId: "acc_hdfc", toAccountId: "acc_cash", note: "Cash top-up" });
      push(m, 5, { type: "transfer", amount: 5000, accountId: "acc_hdfc", toAccountId: "acc_savings", note: "Monthly savings move" });
      push(m, 4, { amount: 1800, categoryId: "groceries", accountId: "acc_cash", note: "Weekly groceries" });
      push(m, 6, { amount: m === 1 ? 1250 : 890, categoryId: "dining", note: "Dinner with friends" });
      push(m, 8, { amount: 2400, categoryId: "utilities", note: "Electricity", billId: "bill_power" });
      push(m, 9, { amount: 2650, categoryId: "groceries", accountId: "acc_cash", note: "Groceries" });
      push(m, 10, { amount: 260, categoryId: "transport", accountId: "acc_cash", note: "Metro card" });
      push(m, 12, { amount: 948, categoryId: "subscriptions", accountId: "acc_card", note: "Streaming + music" });
      push(m, 14, { amount: 650, categoryId: "health", note: "Pharmacy" });
      push(m, 15, { type: "transfer", amount: 948, accountId: "acc_hdfc", toAccountId: "acc_card", note: "Card payment", billId: "bill_card" });
      push(m, 17, { amount: 1950, categoryId: "groceries", accountId: "acc_cash", note: "Groceries" });
      push(m, 18, { amount: m === 0 ? 2799 : 1600, categoryId: "shopping", note: "Clothes" });
      push(m, 20, { amount: 700, categoryId: "entertainment", note: "Movie night" });
      push(m, 21, { amount: 380, categoryId: "dining", accountId: "acc_cash", note: "Lunch" });
      push(m, 22, { amount: 299, categoryId: "subscriptions", accountId: "acc_card", note: "Cloud storage" });
      push(m, 23, { amount: 480, categoryId: "personal", note: "Haircut" });
      push(m, 24, { amount: 3100, categoryId: "groceries", note: "Monthly stock-up" });
      if (m !== 0) {
        push(m, 26, { amount: 1250, categoryId: "dining", note: "Weekend brunch" });
        push(m, 27, { amount: 420, categoryId: "transport", accountId: "acc_cash", note: "Auto rides" });
        if (m === 2) push(m, 28, { amount: 4500, categoryId: "travel", note: "Weekend trip" });
        if (m === 1) push(m, 29, { amount: 1500, categoryId: "gifts", note: "Birthday gift" });
      } else {
        push(m, 2, { amount: 120, categoryId: "dining", accountId: "acc_cash", note: "Chai run" });
        push(m, 5, { amount: 240, categoryId: "dining", accountId: "acc_cash", note: "Coffee and pastry" });
        push(m, 7, { amount: 180, categoryId: "dining", accountId: "acc_cash", note: "Evening snack" });
        push(m, 8, { amount: 2100, categoryId: "dining", note: "Dinner with family" });
        push(m, 9, { amount: 260, categoryId: "dining", accountId: "acc_cash", note: "Coffee with a friend" });
      }
    }
    s.transactions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt.localeCompare(b.createdAt)));
    return s;
  }

  function loadDemo() {
    state = demoState();
    commit();
  }

  function markOnboarded() {
    state.onboarded = true;
    commit();
  }

  /* ---------- theme ---------- */

  function getTheme() {
    try {
      return localStorage.getItem(THEME_KEY) || "light";
    } catch (e) {
      return "light";
    }
  }
  function setTheme(mode) {
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch (e) {}
    document.documentElement.setAttribute("data-theme", mode);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", mode === "dark" ? "#0d1512" : "#f4f0e6");
  }

  /* ---------- public API ---------- */

  return {
    get state() {
      return state;
    },
    setState(next) {
      state = normalize(next);
      commit();
    },
    save,
    commit,
    hydrate,
    reset,
    loadDemo,
    demoState,
    markOnboarded,
    exportJSON,
    importJSON,
    // utilities
    uid,
    round2,
    iso,
    todayISO,
    addDays,
    monthKey,
    thisMonth,
    shiftMonth,
    daysInMonth,
    monthName,
    dayMonthLabel,
    weekdayLabel,
    elapsedFraction,
    daysLeftInMonth,
    // catalog
    GROUPS,
    ACCOUNT_TYPES,
    CURRENCIES,
    accountType,
    cat,
    acct,
    catGroup,
    categoriesByGroup,
    // format
    fmt,
    currencySymbol,
    pct,
    // math
    balanceOf,
    balances,
    netWorth,
    assetsAndDebts,
    cardDebt,
    summary,
    monthStats,
    topCategories,
    monthlyTrend,
    averageWants,
    planIncome,
    split,
    groupTarget,
    budgetFor,
    rangeMonths,
    // records
    statement,
    statementCSV,
    billStatus,
    upcomingBills,
    billsDueSoonTotal,
    goalProgress,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    // UPI
    normalizeUpiId,
    validUpiId,
    upiPayLink,
    // theme
    getTheme,
    setTheme,
  };
})();

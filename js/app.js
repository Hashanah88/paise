/* ==========================================================================
   Paisa — app bootstrap, routing, actions
   ========================================================================== */

(function () {
  const PAGES = [
    { id: "home", label: "Home", icon: "home", title: "Home" },
    { id: "accounts", label: "Accounts", icon: "wallet", title: "Accounts" },
    { id: "statement", label: "Statements", icon: "receipt", title: "Statements" },
    { id: "coach", label: "Coach", icon: "spark", title: "Coach" },
    { id: "plan", label: "Plan", icon: "target", title: "Plan" },
    { id: "learn", label: "Learn", icon: "book", title: "Learn" },
    { id: "settings", label: "Settings", icon: "settings", title: "Settings" },
  ];
  const NAV_GROUPS = [
    { label: "Money", pages: ["home", "accounts", "statement"] },
    { label: "Guidance", pages: ["coach", "plan", "learn"] },
  ];
  const BOTTOM = ["home", "accounts", "statement", "coach"];

  let lastView = null;
  let deferredInstall = null;

  const $ = (sel, root = document) => root.querySelector(sel);

  function pageMeta(view) {
    return PAGES.find((p) => p.id === view) || PAGES[0];
  }

  function currentView() {
    const hash = location.hash.replace(/^#\/?/, "");
    return PAGES.some((p) => p.id === hash) ? hash : "home";
  }

  function closeAllModals() {
    UI.closeModals();
  }

  const cloudActive = () => typeof Cloud !== "undefined" && Cloud.active;

  /** Replace account data atomically on the server (import, demo, restore). */
  async function replaceInCloud(data, message) {
    const res = await Api.post("api/import", { data });
    Cloud.adopt(res.data.state, res.data.rev);
    UI.toast(message);
    navigate("home");
  }

  /** Password change keeps this device signed in and revokes the rest. */
  async function submitPasswordChange(vals, form, close) {
    const box = form.querySelector("[data-pw-error]");
    const show = (message) => {
      if (!box) return;
      box.textContent = message;
      box.hidden = !message;
    };
    show("");

    const current = String(vals.current || "");
    const next = String(vals.next || "");
    if (!current || !next) return show("Enter your current and new password.");
    if (next.length < 8) return show("Use at least 8 characters for your new password.");
    if (next === current) return show("Choose a password different from your current one.");

    const btn = form.querySelector('[type="submit"]');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Updating…";

    try {
      await Api.post("api/auth/password", { currentPassword: current, newPassword: next });
      close();
      UI.toast("Password updated.");
    } catch (err) {
      show(err && err.message ? err.message : "Could not update your password. Try again.");
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  function navigate(view, opts = {}) {
    closeAllModals();
    const target = `#/${view}`;
    if (location.hash === target) {
      render();
    } else {
      location.hash = target;
    }
    if (opts.top !== false) {
      window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
    }
  }

  /* ---------- shell ---------- */

  function navLink(page, active) {
    return `<a class="nav-link ${active === page.id ? "active" : ""}" href="#/${page.id}" ${active === page.id ? 'aria-current="page"' : ""}>
      <span class="nav-ic">${UI.icon(page.icon)}</span>
      <span class="nav-label">${page.label}</span>
      ${page.id === "coach" ? `<span class="nav-dot" aria-hidden="true"></span>` : ""}
    </a>`;
  }

  function renderShell() {
    const active = currentView();
    const st = Store.monthStats();
    const sidebar = $("#sidebar");
    sidebar.innerHTML = `
      <a class="brand" href="#/home" aria-label="Paisa home">
        <span class="brand-mark">P</span>
        <span class="brand-text"><span class="brand-name">Paisa</span><span class="brand-tag">spend with intention</span></span>
      </a>
      ${NAV_GROUPS.map(
        (g) => `<div class="nav-group-label">${g.label}</div>
        ${g.pages.map((id) => navLink(pageMeta(id), active)).join("")}`
      ).join("")}
      <div class="sidebar-foot">
        <div class="side-note">
          <div class="k">Safe to spend today</div>
          <div class="v">${esc(Store.fmt(st.dailyAllowance))}</div>
          <div class="s">${esc(Store.fmt(Math.max(0, st.comfort)))} left this month · ${st.daysLeft} days</div>
        </div>
        ${navLink(pageMeta("settings"), active)}
      </div>`;

    const bottom = $("#bottomnav");
    const bottomLink = (id, label) => {
      const p = pageMeta(id);
      return `<a class="bn-item ${active === id ? "active" : ""}" href="#/${id}" ${active === id ? 'aria-current="page"' : ""}>
        ${UI.icon(p.icon)}<span>${label}</span></a>`;
    };
    bottom.innerHTML = `<div class="bottomnav-inner">
      ${bottomLink("home", "Home")}
      ${bottomLink("accounts", "Accounts")}
      <div><button class="bn-add" data-action="tx-new" aria-label="Add entry">${UI.icon("plus")}</button>
        <div class="tiny" style="text-align:center;color:var(--muted);font-size:9px;margin-top:2px">Add</div></div>
      ${bottomLink("statement", "Statement")}
      ${bottomLink("coach", "Coach")}
    </div>`;
  }

  /* ---------- render ---------- */

  function render() {
    const view = currentView();
    const main = $("#main");
    const meta = pageMeta(view);
    document.title = `${meta.title} · Paisa`;
    const titleEl = $("#pageTitle");
    if (titleEl) titleEl.textContent = meta.title;

    try {
      main.innerHTML = Views[view] ? Views[view]() : Views.home();
    } catch (err) {
      console.error("Paisa render error", err);
      main.innerHTML = `<div class="view stack"><div class="banner danger"><span>${UI.icon("alert")}</span>
        <div><b>Something went sideways.</b> Your data is still saved. Reload the page, or reset from Settings if this keeps happening.</div></div></div>`;
    }
    UI.hydrateIcons(document);
    renderShell();

    if (lastView !== view) {
      window.scrollTo(0, 0);
      lastView = view;
    }
  }

  function syncThemeIcon() {
    const btn = document.querySelector('[data-action="theme-toggle"]');
    if (!btn) return;
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    btn.innerHTML = UI.icon(dark ? "sun" : "moon");
    btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    btn.title = dark ? "Light mode" : "Dark mode";
  }

  function applyTheme(mode) {
    Store.setTheme(mode);
    syncThemeIcon();
  }

  /* ---------- helpers ---------- */

  function download(filename, content, type = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function openTransfer(preset = {}) {
    if (Store.state.accounts.length < 2) {
      UI.toast("Add at least two accounts to move money.");
      openAccountForm();
      return;
    }
    const savings = Store.state.accounts.find((a) => a.type === "savings" && a.id !== preset.accountId);
    const from = Store.state.accounts.find((a) => a.type !== "card") || Store.state.accounts[0];
    UI.openTransaction({
      type: "transfer",
      preset: {
        accountId: preset.accountId || from.id,
        toAccountId: preset.toAccountId || (savings ? savings.id : Store.state.accounts.find((a) => a.id !== from.id).id),
      },
    });
  }

  function openAccountForm(account) {
    const a = account || {};
    const isEdit = !!a.id;
    UI.formModal({
      title: isEdit ? "Edit account" : "Add account",
      subtitle: isEdit ? "Opening balance is what was there before your recorded entries." : "Start with where your income lands.",
      values: {
        name: a.name || "",
        type: a.type || "bank",
        institution: a.institution || "",
        last4: a.last4 || "",
        opening: a.opening !== undefined ? a.opening : 0,
      },
      fields: [
        { name: "name", label: "Account name", type: "text", placeholder: "e.g. HDFC Bank", required: true, span: 2 },
        {
          name: "type",
          label: "Type",
          type: "select",
          options: Object.entries(Store.ACCOUNT_TYPES).map(([value, meta]) => ({ value, label: meta.label })),
        },
        { name: "opening", label: "Opening balance", type: "number", step: "0.01", prefix: Store.currencySymbol() },
        { name: "institution", label: "Bank / provider (optional)", type: "text", placeholder: "HDFC" },
        { name: "last4", label: "Last 4 digits (optional)", type: "text", placeholder: "4821" },
      ],
      submitLabel: isEdit ? "Save account" : "Add account",
      deleteLabel: isEdit ? "Delete account" : null,
      onDelete: isEdit
        ? () =>
            UI.confirm({
              title: `Delete ${a.name}?`,
              message: `This removes the account and all of its entries from this app. Balances and statements will update. This cannot be undone.`,
              confirmLabel: "Delete account",
              onConfirm: () => {
                Store.state.accounts = Store.state.accounts.filter((x) => x.id !== a.id);
                Store.state.transactions = Store.state.transactions.filter(
                  (t) => t.accountId !== a.id && t.toAccountId !== a.id
                );
                Store.state.bills = Store.state.bills.filter((b) => b.accountId !== a.id);
                if (Views.ui.statement.accountId === a.id) Views.ui.statement.accountId = "all";
                Store.commit();
                UI.toast("Account deleted");
                render();
              },
            })
        : null,
      onSubmit(vals) {
        const name = (vals.name || "").trim();
        if (!name) {
          UI.toast("Give the account a name.");
          return false;
        }
        const type = vals.type || "bank";
        const payload = {
          name,
          type,
          institution: (vals.institution || "").trim(),
          last4: (vals.last4 || "").trim().slice(0, 4),
          opening: Number(vals.opening) || 0,
          color: a.color || Store.accountType(type).color,
        };
        if (isEdit) {
          Object.assign(a, payload);
        } else {
          Store.state.accounts.push({ id: Store.uid("acc"), ...payload });
        }
        Store.commit();
        UI.toast(isEdit ? "Account updated" : "Account added");
        return true;
      },
    });
  }

  function openBillForm(bill) {
    const b = bill || {};
    const isEdit = !!b.id;
    if (!Store.state.accounts.length) {
      UI.toast("Add an account first.");
      openAccountForm();
      return;
    }
    UI.formModal({
      title: isEdit ? "Edit bill" : "Add a recurring bill",
      subtitle: "Rent, utilities, EMIs — the costs that arrive on a schedule.",
      values: {
        name: b.name || "",
        amount: b.amount !== undefined ? b.amount : "",
        dueDay: b.dueDay || 1,
        categoryId: b.categoryId || "utilities",
        accountId: b.accountId || Store.state.accounts[0].id,
      },
      fields: [
        { name: "name", label: "Bill name", type: "text", placeholder: "Electricity", required: true, span: 2 },
        { name: "amount", label: "Amount", type: "number", min: 0, step: "0.01", prefix: Store.currencySymbol(), required: true },
        { name: "dueDay", label: "Due day of month", type: "number", min: 1, max: 28, required: true },
        {
          name: "categoryId",
          label: "Category",
          type: "select",
          groups: [
            { label: "Needs", options: UI.categoryOptions(b.categoryId, "needs") },
            { label: "Wants", options: UI.categoryOptions(b.categoryId, "wants") },
          ],
          required: true,
        },
        { name: "accountId", label: "Paid from", type: "select", options: UI.accountOptions(b.accountId).options, required: true },
      ],
      submitLabel: isEdit ? "Save bill" : "Add bill",
      deleteLabel: isEdit ? "Delete bill" : null,
      onDelete: isEdit
        ? () =>
            UI.confirm({
              title: "Delete this bill?",
              message: "Past entries stay in your statements. Only the recurring reminder is removed.",
              confirmLabel: "Delete bill",
              onConfirm: () => {
                Store.state.bills = Store.state.bills.filter((x) => x.id !== b.id);
                Store.commit();
                UI.toast("Bill deleted");
                render();
              },
            })
        : null,
      onSubmit(vals) {
        const payload = {
          name: (vals.name || "").trim(),
          amount: Number(vals.amount) || 0,
          dueDay: Math.min(28, Math.max(1, Number(vals.dueDay) || 1)),
          categoryId: vals.categoryId,
          accountId: vals.accountId,
          active: true,
        };
        if (!payload.name || payload.amount <= 0) {
          UI.toast("Add a name and an amount.");
          return false;
        }
        if (isEdit) Object.assign(b, payload);
        else Store.state.bills.push({ id: Store.uid("bill"), ...payload });
        Store.commit();
        UI.toast(isEdit ? "Bill updated" : "Bill added");
        return true;
      },
    });
  }

  function openGoalForm(goal) {
    const g = goal || {};
    const isEdit = !!g.id;
    UI.formModal({
      title: isEdit ? "Edit goal" : "Create a goal",
      subtitle: "Name the money and it gets harder to spend by accident.",
      values: {
        name: g.name || "",
        emoji: g.emoji || "🛟",
        target: g.target !== undefined ? g.target : "",
        saved: g.saved !== undefined ? g.saved : 0,
        categoryId: g.categoryId || "emergency",
      },
      fields: [
        { name: "name", label: "Goal name", type: "text", placeholder: "Emergency fund", required: true, span: 2 },
        { name: "emoji", label: "Emoji", type: "emoji", placeholder: "🛟" },
        { name: "target", label: "Target amount", type: "number", min: 1, step: "100", prefix: Store.currencySymbol(), required: true },
        { name: "saved", label: "Already set aside", type: "number", min: 0, step: "100", prefix: Store.currencySymbol() },
        {
          name: "categoryId",
          label: "Counts under",
          type: "select",
          options: UI.categoryOptions(g.categoryId || "emergency", "savings"),
        },
      ],
      submitLabel: isEdit ? "Save goal" : "Create goal",
      deleteLabel: isEdit ? "Delete goal" : null,
      onDelete: isEdit
        ? () =>
            UI.confirm({
              title: "Delete this goal?",
              message: "The goal disappears, but any entries you recorded stay in your statements.",
              confirmLabel: "Delete goal",
              onConfirm: () => {
                Store.state.goals = Store.state.goals.filter((x) => x.id !== g.id);
                Store.commit();
                UI.toast("Goal deleted");
                render();
              },
            })
        : null,
      onSubmit(vals) {
        const payload = {
          name: (vals.name || "").trim(),
          emoji: (vals.emoji || "🎯").slice(0, 4),
          target: Number(vals.target) || 0,
          saved: Math.max(0, Number(vals.saved) || 0),
          categoryId: vals.categoryId || "emergency",
        };
        if (!payload.name || payload.target <= 0) {
          UI.toast("Add a name and a target.");
          return false;
        }
        if (isEdit) Object.assign(g, payload);
        else Store.state.goals.push({ id: Store.uid("goal"), ...payload });
        Store.commit();
        UI.toast(isEdit ? "Goal updated" : "Goal created");
        return true;
      },
    });
  }

  function openGoalAdd(goalId) {
    const goal = Store.state.goals.find((g) => g.id === goalId);
    if (!goal) return;
    const accounts = Store.state.accounts;
    if (!accounts.length) {
      UI.toast("Add an account first.");
      openAccountForm();
      return;
    }
    UI.formModal({
      title: `Add to ${goal.name}`,
      subtitle: `${Store.fmt(goal.saved)} of ${Store.fmt(goal.target)} already set aside.`,
      values: { amount: "", accountId: accounts[0].id },
      fields: [
        { name: "amount", label: "Amount to set aside", type: "number", min: 1, step: "100", prefix: Store.currencySymbol(), required: true, span: 2 },
        { name: "accountId", label: "From account", type: "select", options: UI.accountOptions(accounts[0].id).options, required: true },
      ],
      submitLabel: "Set aside",
      onSubmit(vals) {
        const amount = Number(vals.amount) || 0;
        if (amount <= 0) {
          UI.toast("Enter an amount.");
          return false;
        }
        const created = Store.addTransaction({
          type: "expense",
          amount,
          accountId: vals.accountId,
          categoryId: goal.categoryId || "emergency",
          note: `Goal · ${goal.name}`,
          date: Store.todayISO(),
        });
        if (created) {
          goal.saved = Store.round2((Number(goal.saved) || 0) + amount);
          Store.commit();
          UI.toast(`${Store.fmt(amount)} set aside for ${goal.name}`);
        }
        return true;
      },
    });
  }

  function openUpiPay() {
    const upiId = Store.normalizeUpiId(Store.state.profile.upiId);
    if (!Store.validUpiId(upiId)) {
      UI.toast("Add a valid UPI ID in Settings first.");
      navigate("settings");
      return;
    }
    UI.formModal({
      title: "Pay with UPI",
      subtitle: `Opens your UPI app to pay ${upiId}. Paisa does not move money itself.`,
      values: { amount: "", note: "" },
      fields: [
        { name: "amount", label: "Amount", type: "number", min: 1, step: "0.01", prefix: Store.currencySymbol(), required: true, span: 2 },
        { name: "note", label: "Note (optional)", type: "text", placeholder: "What is this for?", span: 2 },
      ],
      submitLabel: "Open UPI app",
      onSubmit(vals) {
        const amount = Number(vals.amount) || 0;
        if (amount <= 0) {
          UI.toast("Enter an amount.");
          return false;
        }
        const link = Store.upiPayLink({
          upiId,
          name: Store.state.profile.name || "Paisa",
          amount,
          note: (vals.note || "").trim(),
        });
        window.location.href = link;
        UI.toast("Opening your UPI app…");
        return true;
      },
    });
  }

  function openMoreSheet() {
    const items = [
      { view: "plan", icon: "target", label: "Plan & budgets" },
      { view: "learn", icon: "book", label: "Learn money basics" },
      { view: "settings", icon: "settings", label: "Settings & data" },
    ];
    UI.openModal({
      title: "More",
      subtitle: "Everything else, one tap away.",
      body: `<div class="more-list">
        ${items
          .map(
            (i) => `<button type="button" class="more-item" data-action="nav" data-view="${i.view}">
              <span class="nav-ic">${UI.icon(i.icon)}</span>${esc(i.label)}<span class="arrow">${UI.icon("arrow")}</span>
            </button>`
          )
          .join("")}
        <hr class="divider" />
        <button type="button" class="more-item" data-action="tx-new">
          <span class="nav-ic">${UI.icon("plus")}</span>Add entry<span class="arrow">${UI.icon("arrow")}</span>
        </button>
        <button type="button" class="more-item" data-action="acct-new">
          <span class="nav-ic">${UI.icon("bank")}</span>Add account<span class="arrow">${UI.icon("arrow")}</span>
        </button>
        <button type="button" class="more-item" data-action="export-json">
          <span class="nav-ic">${UI.icon("download")}</span>Back up data<span class="arrow">${UI.icon("arrow")}</span>
        </button>
      </div>`,
    });
  }

  function openOnboarding() {
    UI.formModal({
      title: "Welcome to Paisa",
      subtitle: cloudActive()
        ? "Two minutes now, calmer money later. Saved to your account and synced across your devices."
        : "Two minutes now, calmer money later. Everything stays on this device.",
      wide: true,
      values: { name: "", income: "", currency: "INR", accountName: "", accountType: "bank", opening: "" },
      fields: [
        { name: "name", label: "What should we call you?", type: "text", placeholder: "Your first name", span: 2 },
        { name: "income", label: "Monthly take-home income", type: "number", min: 0, step: "100", hint: "Approximate is fine, in the currency you choose below. Used to shape your 50/30/20 plan." },
        {
          name: "currency",
          label: "Currency",
          type: "select",
          options: Store.CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} · ${c.locale}` })),
        },
        { name: "accountName", label: "First account", type: "text", placeholder: "e.g. HDFC Bank", span: 2 },
        {
          name: "accountType",
          label: "Account type",
          type: "select",
          options: Object.entries(Store.ACCOUNT_TYPES).map(([value, meta]) => ({ value, label: meta.label })),
        },
        { name: "opening", label: "Balance right now", type: "number", step: "0.01", hint: "Optional. Leave blank if you'd rather start from zero." },
      ],
      submitLabel: "Start tracking",
      footer: `<button class="btn btn-ghost" type="button" data-action="demo-onboard" style="margin-right:auto;color:var(--accent)">Explore with sample data</button>`,
      onMount(el, close) {
        const demoBtn = el.querySelector('[data-action="demo-onboard"]');
        if (demoBtn)
          demoBtn.addEventListener("click", () => {
            close();
            Store.loadDemo();
            UI.toast("Sample data loaded — change anything you like.");
            navigate("home");
          });
      },
      onSubmit(vals) {
        const currency = Store.CURRENCIES.find((c) => c.code === vals.currency) || Store.CURRENCIES[0];
        Store.state.profile.name = (vals.name || "").trim();
        Store.state.profile.income = Number(vals.income) || 0;
        Store.state.profile.currency = currency.code;
        Store.state.profile.locale = currency.locale;
        const accountName = (vals.accountName || "").trim() || "Main account";
        if (!Store.state.accounts.length) {
          Store.state.accounts.push({
            id: Store.uid("acc"),
            name: accountName,
            type: vals.accountType || "bank",
            institution: "",
            last4: "",
            opening: Number(vals.opening) || 0,
            color: Store.accountType(vals.accountType).color,
          });
        }
        Store.state.onboarded = true;
        Store.commit();
        UI.toast(`Welcome${Store.state.profile.name ? ", " + Store.state.profile.name : ""}. Add an entry whenever you're ready.`);
        navigate("home");
        return true;
      },
    });
  }

  /* ---------- statement export ---------- */

  function currentStatement() {
    const f = Views.ui.statement;
    return Store.statement({ accountId: f.accountId, ...statementRange() });
  }

  function exportStatementCSV() {
    const st = currentStatement();
    const csv = Store.statementCSV(st);
    const name = Views.ui.statement.accountId === "all" ? "all-accounts" : Store.acct(Views.ui.statement.accountId).name.replace(/\s+/g, "-").toLowerCase();
    download(`paisa-statement-${name}-${Store.todayISO()}.csv`, "\ufeff" + csv, "text/csv;charset=utf-8");
    UI.toast("Statement exported as CSV");
  }

  /* ---------- actions ---------- */

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el) {
      const pwBtn = e.target.closest("[data-pw-toggle]");
      if (pwBtn) {
        e.preventDefault();
        UI.togglePassword(pwBtn);
      }
      return;
    }
    const action = el.dataset.action;
    const modalActions = new Set([
      "tx-new",
      "tx-edit",
      "transfer-new",
      "acct-new",
      "acct-edit",
      "bill-new",
      "bill-edit",
      "bill-pay",
      "goal-new",
      "goal-edit",
      "goal-add",
      "more-sheet",
    ]);
    if (modalActions.has(action)) closeAllModals();

    switch (action) {
      case "nav":
        navigate(el.dataset.view);
        break;
      case "nav-statement": {
        if (el.dataset.account) {
          Views.ui.statement.accountId = el.dataset.account;
          Views.ui.statement.period = Views.ui.statement.period || "this_month";
        }
        navigate("statement");
        break;
      }
      case "tx-new": {
        const preset = {};
        if (el.dataset.account) preset.accountId = el.dataset.account;
        UI.openTransaction({ type: "expense", preset });
        break;
      }
      case "tx-edit": {
        const tx = Store.state.transactions.find((t) => t.id === el.dataset.id);
        if (tx) UI.openTransaction({ type: tx.type, tx });
        break;
      }
      case "transfer-new":
        openTransfer(el.dataset.account ? { accountId: el.dataset.account } : {});
        break;
      case "acct-new":
        openAccountForm();
        break;
      case "upi-pay":
        openUpiPay();
        break;
      case "acct-edit": {
        const a = Store.state.accounts.find((x) => x.id === el.dataset.id);
        if (a) openAccountForm(a);
        break;
      }
      case "bill-new":
        openBillForm();
        break;
      case "bill-edit": {
        const b = Store.state.bills.find((x) => x.id === el.dataset.id);
        if (b) openBillForm(b);
        break;
      }
      case "bill-pay": {
        const b = Store.state.bills.find((x) => x.id === el.dataset.id);
        if (!b) break;
        const status = Store.billStatus(b);
        if (status.paid) {
          UI.toast("This bill is already recorded for this month.");
          break;
        }
        UI.confirm({
          title: `Record ${b.name}?`,
          message: `Add ${Store.fmt(b.amount)} as an expense from ${esc(Store.acct(b.accountId).name)} today. You can edit or delete it later from the statement.`,
          confirmLabel: "Record payment",
          danger: false,
          onConfirm: () => {
            Store.addTransaction({
              type: "expense",
              amount: b.amount,
              accountId: b.accountId,
              categoryId: b.categoryId,
              note: b.name,
              date: Store.todayISO(),
              billId: b.id,
            });
            UI.toast(`${b.name} recorded`);
          },
        });
        break;
      }
      case "goal-new":
        openGoalForm();
        break;
      case "goal-edit": {
        const g = Store.state.goals.find((x) => x.id === el.dataset.id);
        if (g) openGoalForm(g);
        break;
      }
      case "goal-add":
        openGoalAdd(el.dataset.id);
        break;
      case "do": {
        const what = el.dataset.do;
        if (what !== "nav") closeAllModals();
        if (what === "nav") {
          if (el.dataset.query) {
            Views.ui.statement.q = el.dataset.query;
            Views.ui.statement.period = "this_month";
            Views.ui.statement.accountId = "all";
          }
          navigate(el.dataset.view || "home");
        } else if (what === "tx-new") UI.openTransaction({ type: "expense" });
        else if (what === "transfer") openTransfer();
        else if (what === "acct-new") openAccountForm();
        else if (what === "goal-add") openGoalAdd(el.dataset.id);
        else if (what === "goal-new") openGoalForm();
        else if (what === "afford") {
          navigate("coach");
          setTimeout(() => {
            const card = document.getElementById("affordCard");
            if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
            const amt = document.getElementById("affordAmount");
            if (amt) amt.focus({ preventScroll: true });
          }, 120);
        }
        break;
      }
      case "theme-toggle": {
        const dark = document.documentElement.getAttribute("data-theme") === "dark";
        applyTheme(dark ? "light" : "dark");
        break;
      }
      case "set-theme":
        applyTheme(el.dataset.theme === "dark" ? "dark" : "light");
        render();
        break;
      case "more-sheet":
        openMoreSheet();
        break;
      case "statement-csv":
        exportStatementCSV();
        break;
      case "clear-search":
        Views.ui.statement.q = "";
        render();
        break;
      case "statement-print":
        window.print();
        break;
      case "export-json":
        download(`paisa-backup-${Store.todayISO()}.json`, Store.exportJSON(), "application/json");
        UI.toast("Backup downloaded");
        closeAllModals();
        break;
      case "import-json": {
        const input = document.getElementById("importFile");
        if (input) input.click();
        break;
      }
      case "demo-load":
        closeAllModals();
        UI.confirm({
          title: "Load sample data?",
          message: "This replaces everything currently in the app with a demo household. Export a backup first if you want to keep your data.",
          confirmLabel: "Load sample",
          danger: false,
          onConfirm: () => {
            if (cloudActive()) {
              replaceInCloud(Store.demoState(), "Sample data loaded").catch((err) =>
                UI.toast(err && err.message ? err.message : "Could not load sample data.")
              );
              return;
            }
            Store.loadDemo();
            navigate("home");
            UI.toast("Sample data loaded");
          },
        });
        break;
      case "reset-data":
        closeAllModals();
        UI.confirm({
          title: "Delete everything?",
          message: "All accounts, entries, budgets, bills, and goals will be removed from this browser. There is no undo unless you have a backup file.",
          confirmLabel: "Reset app",
          onConfirm: () => {
            Store.reset();
            navigate("home");
            UI.toast("App reset");
            setTimeout(openOnboarding, 400);
          },
        });
        break;
      case "install": {
        if (deferredInstall) {
          deferredInstall.prompt();
          deferredInstall.userChoice.then((choice) => {
            if (choice.outcome === "accepted") UI.toast("Installing Paisa…");
            deferredInstall = null;
          });
        } else {
          const hint = document.getElementById("installHint");
          if (hint) hint.textContent = "Use your browser menu → “Install app” or “Add to Home Screen”. On iPhone, use Share → Add to Home Screen.";
          else UI.toast("Use your browser menu → Install app / Add to Home Screen.");
        }
        break;
      }
      case "cloud-sync": {
        if (typeof Cloud === "undefined" || !Cloud.active) {
          UI.toast("Sign in to sync across devices");
          break;
        }
        Cloud.syncNow()
          .then(() => {
            if (Cloud.pending) UI.toast(`Synced — ${Cloud.pending} change${Cloud.pending === 1 ? "" : "s"} still queued`);
            else UI.toast("Everything is up to date");
            render();
          })
          .catch(() => UI.toast("Could not reach the server. Your changes are saved here."));
        break;
      }
      case "sign-in":
        if (typeof AuthGate === "undefined") UI.toast("Sign-in is unavailable in this build");
        else if (AuthGate.serverAvailable === false) {
          UI.toast("Accounts need the Paisa server. This copy is running without one.");
        } else AuthGate.show();
        break;
      case "change-password": {
        if (typeof AuthGate === "undefined" || !AuthGate.user) {
          UI.toast("Sign in to change your password");
          break;
        }
        UI.formModal({
          title: "Change password",
          subtitle: "Changing it signs every other device out. You will stay signed in here.",
          fields: [
            { name: "current", label: "Current password", type: "password", span: 2 },
            {
              name: "next",
              label: "New password",
              type: "password",
              span: 2,
              hint: "At least 8 characters. A short phrase is easier to remember than one word.",
            },
          ],
          submitLabel: "Update password",
          footer: `<p class="tiny" data-pw-error role="alert" hidden style="margin-right:auto;color:var(--danger)"></p>`,
          onSubmit: (vals, form, close) => {
            submitPasswordChange(vals, form, close);
            return false;
          },
        });
        break;
      }
      case "sign-out":
        if (typeof AuthGate === "undefined") break;
        UI.confirm({
          title: "Sign out of this device?",
          message: "Your data stays on the server. Pending changes are kept on this device and will resume syncing when you sign back into the same account.",
          confirmLabel: "Sign out",
          danger: true,
          onConfirm: () => AuthGate.signOut(),
        });
        break;
      default:
        break;
    }
  });

  /* ---------- forms in views ---------- */

  document.addEventListener("submit", (e) => {
    const form = e.target;
    const kind = form.dataset.form;
    if (!kind || kind === "generic" || kind === "tx") return;
    e.preventDefault();
    const fd = new FormData(form);

    if (kind === "plan") {
      const income = Math.max(0, Number(fd.get("income")) || 0);
      const payDay = Math.min(28, Math.max(1, Number(fd.get("payDay")) || 1));
      const split = {
        needs: Math.max(0, Number(fd.get("needs")) || 0),
        wants: Math.max(0, Number(fd.get("wants")) || 0),
        savings: Math.max(0, Number(fd.get("savings")) || 0),
      };
      if (split.needs + split.wants + split.savings !== 100) {
        UI.toast("Needs, wants, and savings must add up to 100%.");
        return;
      }
      Store.state.profile.income = income;
      Store.state.profile.payDay = payDay;
      Store.state.profile.split = split;
      Store.commit();
      UI.toast("Plan updated");
      render();
      return;
    }

    if (kind === "profile") {
      const upiId = Store.normalizeUpiId(fd.get("upiId"));
      if (upiId && !Store.validUpiId(upiId)) {
        UI.toast("Enter a valid UPI ID like name@bank.");
        return;
      }
      Store.state.profile.name = (fd.get("name") || "").trim();
      Store.state.profile.upiId = upiId;
      Store.state.profile.payDay = Math.min(28, Math.max(1, Number(fd.get("payDay")) || 1));
      const cur = Store.CURRENCIES.find((c) => c.code === fd.get("currency")) || Store.CURRENCIES[0];
      if (Store.state.profile.currency !== cur.code) {
        Store.state.profile.currency = cur.code;
        Store.state.profile.locale = cur.locale;
      }
      Store.commit();
      UI.toast("Details saved");
      render();
      return;
    }

    if (kind === "link-account") {
      const bankName = (fd.get("bankName") || "").trim();
      const last4 = (fd.get("last4") || "").trim();
      const rawBalance = String(fd.get("balance") == null ? "" : fd.get("balance")).trim();
      if (!bankName) {
        UI.toast("Enter the bank name.");
        return;
      }
      if (!/^\d{4}$/.test(last4)) {
        UI.toast("Enter the last 4 digits of the account number.");
        return;
      }
      const balance = Number(rawBalance);
      if (rawBalance === "" || !isFinite(balance)) {
        UI.toast("Enter the account balance.");
        return;
      }
      Store.state.accounts.push({
        id: Store.uid("acc"),
        name: bankName,
        type: "bank",
        institution: bankName,
        last4,
        opening: Store.round2(balance),
        color: Store.accountType("bank").color,
      });
      Store.commit();
      UI.toast("Bank account linked");
      render();
      return;
    }

    if (kind === "rules") {
      Store.state.rules.waitHours = Math.min(168, Math.max(1, Number(fd.get("waitHours")) || 24));
      Store.state.rules.bigPurchase = Math.max(0, Number(fd.get("bigPurchase")) || 0);
      Store.state.rules.treat = Math.max(0, Number(fd.get("treat")) || 0);
      Store.commit();
      UI.toast("Rules saved");
      render();
      return;
    }

    if (kind === "afford") {
      const amount = Number(fd.get("amount")) || 0;
      const group = fd.get("group") === "needs" ? "needs" : "wants";
      const essential = fd.get("essential") === "on" || group === "needs";
      Views.afford = { amount, group, essential, result: Coach.afford(amount, { group, essential }) };
      render();
      setTimeout(() => {
        const card = document.getElementById("affordCard");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
      return;
    }
  });

  /* ---------- filters ---------- */

  document.addEventListener("change", (e) => {
    const el = e.target;

    const filter = el.closest("[data-filter]");
    if (filter) {
      const key = filter.dataset.filter;
      Views.ui.statement[key] = filter.value;
      if (key === "period" && filter.value === "custom") {
        const mk = Store.thisMonth();
        Views.ui.statement.from = mk + "-01";
        Views.ui.statement.to = Store.todayISO();
      }
      render();
      return;
    }

    if (el.matches("[data-budget]")) {
      const cat = Store.state.categories.find((c) => c.id === el.dataset.budget);
      if (!cat) return;
      const raw = el.value;
      const value = raw === "" ? null : Math.max(0, Number(raw) || 0);
      cat.budget = value;
      Store.commit();
      UI.toast(value === null ? "Budget set to auto" : "Budget updated");
      render();
      return;
    }

    if (el.id === "importFile" && el.files && el.files[0]) {
      const file = el.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        UI.confirm({
          title: "Restore this backup?",
          message: "Everything currently in the app will be replaced by the contents of the file.",
          confirmLabel: "Restore backup",
          danger: false,
          onConfirm: async () => {
            const text = String(reader.result);
            let parsed = null;
            try {
              parsed = JSON.parse(text);
            } catch (e) {
              parsed = null;
            }

            if (cloudActive()) {
              try {
                const data = parsed && parsed.data && parsed.data.profile
                  ? parsed.data
                  : parsed && parsed.state && parsed.state.profile
                  ? parsed.state
                  : parsed;
                if (!data || !data.profile) throw new Error("That file is not a Paisa backup.");
                await replaceInCloud(data, "Backup restored to your account");
              } catch (err) {
                UI.toast(err && err.message ? err.message : "That file could not be read.");
              }
              return;
            }

            try {
              Store.importJSON(text);
              UI.toast("Backup restored");
              navigate("home");
            } catch (err) {
              UI.toast("That file could not be read. It may not be a Paisa backup.");
              console.error(err);
            }
          },
        });
      };
      reader.readAsText(file);
      el.value = "";
    }
  });

  /* ---------- wiring ---------- */

  window.addEventListener("store:change", () => {
    render();
  });

  window.addEventListener("hashchange", () => {
    render();
  });

  window.addEventListener("paisa:add-account", () => openAccountForm());

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
  });

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    const typing = /INPUT|TEXTAREA|SELECT/.test(tag);
    if (!typing && !document.querySelector(".modal-backdrop") && (e.key === "n" || e.key === "N")) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      UI.openTransaction({ type: "expense" });
    }
  });

  /* ---------- boot ---------- */

  function boot(mode) {
    render();
    syncThemeIcon();

    if (mode === "cloud" && typeof Cloud !== "undefined") {
      Cloud.start();

      // A revoked or expired session should land on the sign-in screen, not
      // silently stop saving. The offline queue survives the reload.
      let ended = false;
      if (typeof Api !== "undefined" && Api.setUnauthorizedHandler) {
        Api.setUnauthorizedHandler(() => {
          if (ended) return;
          ended = true;
          UI.toast("Your session ended. Sign in again to keep syncing.");
          setTimeout(() => location.reload(), 900);
        });
      }
    }

    if (!Store.state.onboarded) {
      setTimeout(openOnboarding, 400);
    }

    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("sw.js").catch((err) => console.warn("Paisa: offline setup failed", err));
      });
    }
  }

  function init() {
    applyTheme(Store.getTheme());

    // Without a server (or in the test sandbox) the app boots synchronously.
    if (typeof AuthGate === "undefined") {
      boot("local");
      return;
    }

    AuthGate.start()
      .then((mode) => boot(mode === "cloud" ? "cloud" : "local"))
      .catch((err) => {
        console.warn("Paisa: account check failed, using this device only.", err);
        boot("local");
      });
  }

  init();
})();

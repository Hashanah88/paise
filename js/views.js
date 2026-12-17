/* ==========================================================================
   Paisa — views: home, accounts, statements
   ========================================================================== */

const esc = UI.esc;

const Views = {
  ui: {
    statement: {
      accountId: "all",
      period: "this_month",
      from: "",
      to: "",
      q: "",
    },
  },
};

/* ---------- shared bits ---------- */

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Still up";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 21) return "Good evening";
  return "Good night";
}

function firstName() {
  const name = (Store.state.profile.name || "").trim();
  return name ? name.split(/\s+/)[0] : "there";
}

function sectionHead(title, sub = "", right = "") {
  const pageTitle = document.getElementById("pageTitle");
  const dupe = !!pageTitle && pageTitle.textContent.trim() === title.trim();
  return `<div class="section-head${dupe ? " dedupe" : ""}">
    <div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ""}</div>
    ${right ? `<div class="row wrap">${right}</div>` : ""}
  </div>`;
}

function groupChip(group) {
  const g = Store.GROUPS[group] || Store.GROUPS.wants;
  return `<span class="chip ${group}">${esc(g.short)}</span>`;
}

function accountChip(id) {
  const a = Store.acct(id);
  return `<span class="chip soft">${esc(a.name)}</span>`;
}

function txTitle(t) {
  if (t.note) return t.note;
  if (t.type === "transfer") return "Transfer";
  return Store.cat(t.categoryId).name;
}

function txRow(t, { showAccount = true } = {}) {
  const c = Store.cat(t.categoryId);
  const isTransfer = t.type === "transfer";
  const emoji = isTransfer ? "🔁" : c.icon || "•";
  const amount = Number(t.amount) || 0;
  const sign = t.type === "expense" ? "−" : t.type === "income" ? "+" : "";
  const meta = [];
  meta.push(Store.dayMonthLabel(t.date));
  if (showAccount) meta.push(Store.acct(t.accountId).name);
  if (isTransfer) meta.push(`→ ${Store.acct(t.toAccountId).name}`);
  else if (t.type === "expense") meta.push(c.name);
  return `<button type="button" class="tx tx-button" data-action="tx-edit" data-id="${esc(t.id)}" aria-label="Edit ${esc(txTitle(t))}">
    <span class="tx-ic" aria-hidden="true">${emoji}</span>
    <span class="tx-main">
      <span class="tx-title">${esc(txTitle(t))}</span>
      <span class="tx-meta">${meta.map((m) => esc(m)).join(" · ")}</span>
    </span>
    <span class="tx-amt ${t.type}">${sign}${esc(Store.fmt(amount))}
      <span class="s">${isTransfer ? "internal" : t.type === "income" ? "in" : "out"}</span>
    </span>
  </button>`;
}

function insightCard(i) {
  return `<article class="insight ${esc(i.tone)}">
    <div class="ic">${UI.icon(i.icon || "spark")}</div>
    <div class="grow">
      <h4>${esc(i.title)}</h4>
      <p>${esc(i.body)}</p>
      ${i.action ? `<div class="act"><button type="button" data-action="do" data-do="${esc(i.action.do)}" ${i.action.view ? `data-view="${esc(i.action.view)}"` : ""} ${i.action.query ? `data-query="${esc(i.action.query)}"` : ""} ${i.action.id ? `data-id="${esc(i.action.id)}"` : ""}>${esc(i.action.label)} →</button></div>` : ""}
    </div>
  </article>`;
}

function accountCard(a) {
  const type = Store.accountType(a.type);
  const bal = Store.balanceOf(a.id);
  const isCard = a.type === "card";
  const owed = isCard && bal < 0;
  return `<article class="card acct-card" style="--acct-color:${esc(a.color || type.color)}">
    <div class="acct-head">
      <div class="acct-badge">${UI.icon(type.icon)}</div>
      <div class="grow">
        <div class="acct-name">${esc(a.name)}</div>
        <div class="acct-meta">${esc(type.label)}${a.institution ? " · " + esc(a.institution) : ""}${a.last4 ? " ·•• " + esc(a.last4) : ""}</div>
      </div>
      <button class="icon-btn" style="width:30px;height:30px;box-shadow:none;background:transparent" data-action="acct-edit" data-id="${esc(a.id)}" aria-label="Edit ${esc(a.name)}">${UI.icon("edit")}</button>
    </div>
    <div>
      <div class="acct-balance ${bal < 0 ? "neg" : ""}">${esc(Store.fmt(bal))}</div>
      <div class="tiny muted">${owed ? "Outstanding — pay before interest" : isCard ? "Available / settled" : "Current balance"}</div>
    </div>
    <div class="acct-foot">
      <button class="linklike tiny" data-action="nav-statement" data-account="${esc(a.id)}">View statement →</button>
      <div class="acct-actions">
        <button class="btn btn-ghost btn-sm" data-action="tx-new" data-account="${esc(a.id)}">Add</button>
        <button class="btn btn-ghost btn-sm" data-action="transfer-new" data-account="${esc(a.id)}">Move</button>
      </div>
    </div>
  </article>`;
}

/* ---------- home ---------- */

Views.home = function home() {
  const mk = Store.thisMonth();
  const st = Store.monthStats(mk);
  const settings = Store.state.profile;
  const focus = Coach.weeklyFocus();
  const insights = Coach.insights(mk).slice(0, 2);
  const bills = Store.upcomingBills(10).slice(0, 3);
  const net = Store.netWorth();
  const { assets } = Store.assetsAndDebts();
  const cardOwed = Store.cardDebt();
  const recent = Store.state.transactions
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(b.createdAt || "").localeCompare(String(a.createdAt || ""))))
    .slice(0, 5);

  const needsUsed = st.needsPct;
  const wantsUsed = st.wantsPct;
  const savingsPct = st.targetSavings > 0 ? (Math.max(0, st.retained) / st.targetSavings) * 100 : 0;

  const hero = `<section class="hero">
    <div class="hero-top">
      <div>
        <div class="hero-label">Net worth · ${esc(Store.monthName(mk, "short"))}</div>
        <div class="hero-balance">${esc(Store.fmt(net))}</div>
        <div class="hero-sub">
          ${Store.state.accounts.length} account${Store.state.accounts.length === 1 ? "" : "s"}
          ${cardOwed > 0 ? ` · ${esc(Store.fmt(cardOwed))} owed on cards` : ""}
          · ${esc(Store.fmt(assets))} in assets
        </div>
      </div>
      <span class="hero-pill"><span class="dot"></span>${esc(Store.fmt(st.dailyAllowance))} safe / day</span>
    </div>
    <div class="hero-chips">
      <div class="hero-chip"><div class="k">In this month</div><div class="v pos">${esc(Store.fmt(st.income))}</div></div>
      <div class="hero-chip"><div class="k">Out this month</div><div class="v">${esc(Store.fmt(st.consumption))}</div></div>
      <div class="hero-chip"><div class="k">Kept</div><div class="v ${st.retained >= 0 ? "pos" : "neg"}">${esc(Store.fmt(st.retained))}</div></div>
    </div>
  </section>`;

  const stats = `<div class="stat-grid">
    <div class="stat"><div class="k">Monthly income</div><div class="v">${esc(Store.fmt(Store.planIncome()))}</div><div class="d">${st.income > 0 ? esc(Store.fmt(st.income)) + " logged" : "planned"}</div></div>
    <div class="stat"><div class="k">Needs + wants</div><div class="v">${esc(Store.fmt(st.consumption))}</div><div class="d">${esc(Store.pct(st.income > 0 ? (st.consumption / st.income) * 100 : 0, 0))} of income</div></div>
    <div class="stat"><div class="k">Savings rate</div><div class="v">${esc(Store.pct(st.savingsRate, 0))}</div><div class="d">${esc(Store.pct(settings.split.savings, 0))} target</div></div>
  </div>`;

  const splitCard = `<section class="card card-pad">
    <div class="card-head">
      <div>
        <div class="card-title">This month's shape</div>
        <div class="card-sub">${esc(Store.monthName(mk))} · ${esc(Store.pct(st.elapsed * 100, 0))} of the month gone</div>
      </div>
      <button class="btn btn-ghost btn-sm" data-action="nav" data-view="plan">Adjust plan</button>
    </div>
    <div class="split-row">
      <div class="split-top"><span><i class="split-dot dot-needs"></i>Needs</span><span class="amt">${esc(Store.fmt(st.needs))} / ${esc(Store.fmt(st.targetNeeds))}</span></div>
      ${UI.meter(needsUsed, "needs", needsUsed > 100)}
    </div>
    <div class="split-row">
      <div class="split-top"><span><i class="split-dot dot-wants"></i>Wants</span><span class="amt">${esc(Store.fmt(st.wants))} / ${esc(Store.fmt(st.targetWants))}</span></div>
      ${UI.meter(wantsUsed, "wants", wantsUsed > 100)}
    </div>
    <div class="split-row" style="margin-bottom:0">
      <div class="split-top"><span><i class="split-dot dot-savings"></i>Saved</span><span class="amt">${esc(Store.fmt(st.retained))} / ${esc(Store.fmt(st.targetSavings))}</span></div>
      ${UI.meter(savingsPct, "savings", st.retained < 0)}
    </div>
    <div class="row-between" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
      <span class="tiny muted">Needs ${esc(Store.pct(settings.split.needs, 0))} · Wants ${esc(Store.pct(settings.split.wants, 0))} · Savings ${esc(Store.pct(settings.split.savings, 0))}</span>
      <span class="tiny ${st.comfort >= 0 ? "muted" : "danger-text"}">${st.comfort >= 0 ? esc(Store.fmt(st.comfort)) + " still free" : esc(Store.fmt(-st.comfort)) + " over plan"}</span>
    </div>
  </section>`;

  const focusCard = `<section class="card card-pad" style="border-color:var(--accent-line);background:linear-gradient(160deg, var(--accent-soft), var(--surface) 70%)">
    <div class="row-between" style="align-items:flex-start">
      <div>
        <div class="hero-label" style="color:var(--accent)">Today's focus</div>
        <div class="card-title" style="font-family:var(--font-display);font-size:21px;font-weight:500;margin-top:4px;letter-spacing:-.02em">${esc(focus.title)}</div>
      </div>
      <span class="chip good"><span class="dot"></span>Coach</span>
    </div>
    <p class="small muted" style="margin-top:6px">${esc(focus.body)}</p>
    ${focus.action ? `<button class="btn btn-primary btn-sm" style="margin-top:14px" data-action="do" data-do="${esc(focus.action.do)}" ${focus.action.view ? `data-view="${esc(focus.action.view)}"` : ""}>${esc(focus.action.label)}</button>` : ""}
  </section>`;

  const signals = `<section class="card card-pad">
    <div class="card-head"><div class="card-title">Signals worth noticing</div><button class="linklike tiny" data-action="nav" data-view="coach">All insights</button></div>
    <div class="stack-sm">${insights.map(insightCard).join("")}</div>
  </section>`;

  const billsCard = bills.length
    ? `<section class="card card-pad">
        <div class="card-head"><div class="card-title">Bills coming up</div><button class="linklike tiny" data-action="nav" data-view="plan">Manage</button></div>
        ${bills
          .map((b) => {
            const days = b.diff;
            const label = b.status === "overdue" ? `${Math.abs(days)}d over` : days === 0 ? "today" : `in ${days}d`;
            const d = new Date(b.dueDate + "T00:00:00");
            return `<div class="bill-row">
              <div class="bill-date ${b.status}"><span class="d">${d.getDate()}</span><span class="m">${d.toLocaleDateString(Store.state.profile.locale || "en-IN", { month: "short" })}</span></div>
              <div class="grow"><div class="small" style="font-weight:550">${esc(b.name)}</div><div class="tiny muted">${esc(Store.fmt(b.amount))} · ${esc(Store.acct(b.accountId).name)} · ${esc(label)}</div></div>
              <button class="btn btn-soft btn-sm" data-action="bill-pay" data-id="${esc(b.id)}">Pay</button>
            </div>`;
          })
          .join("")}
      </section>`
    : `<section class="card card-pad">
        <div class="card-head"><div class="card-title">Bills coming up</div><button class="linklike tiny" data-action="bill-new">Add</button></div>
        <p class="small muted">No bills tracked yet. Add rent and utilities to see what's due before it surprises you.</p>
      </section>`;

  const spendSegments = [
    { label: "Needs", value: st.needs, color: "var(--needs)" },
    { label: "Wants", value: st.wants, color: "var(--wants)" },
    { label: "Savings", value: st.savings, color: "var(--savings)" },
  ];
  const spendTotal = st.needs + st.wants + st.savings;
  const donutCard = `<section class="card card-pad">
    <div class="card-head"><div><div class="card-title">Where it went</div><div class="card-sub">${esc(Store.monthName(mk))}</div></div><button class="linklike tiny" data-action="nav" data-view="statement">Statement</button></div>
    <div class="donut-wrap">
      ${UI.donut(spendSegments, esc(Store.fmt(spendTotal)), "out this month")}
      <div class="stack-sm">
        ${spendSegments
          .map(
            (s) => `<div class="row-between tiny">
              <span class="row" style="gap:7px"><i class="legend-swatch" style="background:${s.color}"></i>${esc(s.label)}</span>
              <span class="tnum">${esc(Store.fmt(s.value))} <span class="muted">${spendTotal ? esc(Store.pct((s.value / spendTotal) * 100, 0)) : ""}</span></span>
            </div>`
          )
          .join("")}
      </div>
    </div>
    <p class="tiny muted" style="margin-top:12px">Savings counts contributions you recorded, not money left sitting in your spending account.</p>
  </section>`;

  const recentCard = recent.length
    ? `<section class="card card-pad">
        <div class="card-head"><div class="card-title">Recent entries</div><button class="linklike tiny" data-action="nav" data-view="statement">See all</button></div>
        <div class="tx-list">${recent.map((t) => txRow(t)).join("")}</div>
      </section>`
    : `<section class="card card-pad">
        <div class="card-head"><div class="card-title">Recent entries</div></div>
        ${UI.empty({ emoji: "🧾", title: "No entries yet", text: "Add your first expense or income. Three entries are enough to start seeing patterns.", actionLabel: "Add entry", action: "tx-new" })}
      </section>`;

  const trend = Store.monthlyTrend(6);
  const trendCard = `<section class="card card-pad">
    <div class="card-head">
      <div><div class="card-title">Six-month rhythm</div><div class="card-sub">Income vs needs + wants</div></div>
      <div class="legend"><span class="legend-item"><i class="legend-swatch" style="background:var(--savings);opacity:.4"></i>In</span><span class="legend-item"><i class="legend-swatch" style="background:var(--wants)"></i>Out</span></div>
    </div>
    ${UI.trendBars(trend)}
    <div class="row-between" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line)">
      <span class="tiny muted">Average monthly spending</span>
      <span class="tiny tnum">${esc(Store.fmt(Math.round(trend.reduce((s, m) => s + m.spend, 0) / Math.max(1, trend.filter((m) => m.spend > 0).length))))}</span>
    </div>
  </section>`;

  const goals = Store.state.goals.slice(0, 2);
  const goalsCard = goals.length
    ? `<section class="card card-pad">
        <div class="card-head"><div class="card-title">Goals</div><button class="linklike tiny" data-action="goal-new">Add</button></div>
        <div class="stack-sm">
          ${goals
            .map((g) => {
              const p = Store.goalProgress(g);
              return `<div class="row" style="gap:12px">
                ${UI.ring(p.pct, 44, 4, "var(--savings)")}
                <div class="grow"><div class="small" style="font-weight:550">${esc(g.emoji || "🎯")} ${esc(g.name)}</div>
                <div class="tiny muted">${esc(Store.fmt(g.saved))} of ${esc(Store.fmt(g.target))} · ${esc(Store.fmt(p.remaining))} left</div></div>
                <button class="btn btn-ghost btn-sm" data-action="goal-add" data-id="${esc(g.id)}">Add</button>
              </div>`;
            })
            .join("")}
        </div>
      </section>`
    : "";

  return `<div class="view stack">
    ${sectionHead(
      `${greeting()}, ${firstName()}`,
      `${new Date().toLocaleDateString(Store.state.profile.locale || "en-IN", { weekday: "long", day: "numeric", month: "long" })} · a calm look at your money.`,
      `<button class="btn btn-sm" data-action="transfer-new">${UI.icon("transfer")} Move money</button>`
    )}
    ${Store.state.accounts.length ? "" : `<div class="banner"><span>${UI.icon("info")}</span><div><b>No accounts yet.</b> Add a bank account and cash to make the numbers real. <button class="linklike" data-action="acct-new" style="color:inherit">Add an account</button></div></div>`}
    <div class="grid grid-home">
      <div class="stack">
        ${hero}
        ${stats}
        ${splitCard}
        ${recentCard}
      </div>
      <div class="stack">
        ${focusCard}
        ${billsCard}
        ${signals}
        ${goalsCard}
      </div>
    </div>
    ${Store.state.accounts.length ? `<section class="grid grid-2">${donutCard}${trendCard}</section>` : ""}
  </div>`;
};

/* ---------- accounts ---------- */

Views.accounts = function accounts() {
  const accounts = Store.state.accounts;
  const net = Store.netWorth();
  const { assets } = Store.assetsAndDebts();
  const cardOwed = Store.cardDebt();
  return `<div class="view stack">
    ${sectionHead(
      "Accounts",
      "Every place your money lives, in one view. Balances update as you record entries.",
      `<button class="btn btn-sm" data-action="upi-pay">${UI.icon("arrow")} Pay</button>
       <button class="btn btn-sm" data-action="transfer-new">${UI.icon("transfer")} Move money</button>
       <button class="btn btn-primary btn-sm" data-action="acct-new">${UI.icon("plus")} Add account</button>`
    )}

    <section class="card card-pad">
      <div class="row-between wrap" style="align-items:flex-start">
        <div>
          <div class="card-sub">Net worth across all accounts</div>
          <div style="font-family:var(--font-display);font-size:38px;letter-spacing:-.025em;line-height:1.1;margin-top:2px" class="tnum">${esc(Store.fmt(net))}</div>
          <div class="tiny muted" style="margin-top:4px">${esc(Store.fmt(assets))} assets${cardOwed > 0 ? ` · ${esc(Store.fmt(cardOwed))} card debt` : ""}</div>
        </div>
        <div class="row wrap" style="gap:8px">
          <span class="chip">${accounts.filter((a) => a.type !== "card").length} spending / savings</span>
          <span class="chip ${cardOwed > 0 ? "warn" : "good"}">${cardOwed > 0 ? "Card balance open" : "No card debt"}</span>
        </div>
      </div>
    </section>

    ${
      accounts.length
        ? `<section class="grid grid-accounts">${accounts.map(accountCard).join("")}</section>`
        : UI.empty({
            emoji: "🏦",
            title: "No accounts yet",
            text: "Start with the account your income arrives in. Add cash, wallets, cards, and savings after.",
            actionLabel: "Add your first account",
            action: "acct-new",
          })
    }

    <section class="card card-pad" id="linkAccountCard">
      <div class="card-head">
        <div>
          <div class="card-title">Link a bank account</div>
          <div class="card-sub">Add a bank account by hand. It saves to your account and syncs across devices. We never ask for bank passwords.</div>
        </div>
        <span class="chip soft">${UI.icon("bank")} Link account</span>
      </div>
      <form data-form="link-account" class="stack-sm" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="linkBankName">Bank name</label>
            <input class="input" id="linkBankName" name="bankName" type="text" maxlength="80" placeholder="e.g. HDFC Bank" required/>
          </div>
          <div class="field">
            <label for="linkLast4">Last 4 digits of account number</label>
            <input class="input" id="linkLast4" name="last4" type="text" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="4821" required/>
          </div>
          <div class="field">
            <label for="linkBalance">Current balance</label>
            <div class="input-group">
              <span class="prefix">${esc(Store.currencySymbol())}</span>
              <input class="input" id="linkBalance" name="balance" type="number" step="0.01" inputmode="decimal" placeholder="0" required/>
            </div>
          </div>
        </div>
        <div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">${UI.icon("plus")} Link account</button></div>
      </form>
    </section>

    <section class="card card-pad">
      <div class="card-head"><div><div class="card-title">How balances work</div><div class="card-sub">A quick note so nothing feels mysterious</div></div></div>
      <div class="grid grid-2" style="gap:12px">
        <div class="tiny muted"><b style="color:var(--ink)">Opening balance</b><br/>What was in the account before you started recording. Edit it any time under the account details.</div>
        <div class="tiny muted"><b style="color:var(--ink)">Credit cards</b><br/>Spending on a card makes the balance negative — that's money you owe, not money you have.</div>
        <div class="tiny muted"><b style="color:var(--ink)">Transfers</b><br/>Moving money between your own accounts never changes net worth. It only shifts where it sits.</div>
        <div class="tiny muted"><b style="color:var(--ink)">Savings contributions</b><br/>Recording an investment or emergency-fund top-up counts it as saved, and keeps it out of spending totals.</div>
      </div>
    </section>
  </div>`;
};

/* ---------- statement ---------- */

function statementRange() {
  const f = Views.ui.statement;
  const today = Store.todayISO();
  const mk = Store.thisMonth();
  if (f.period === "this_month") return { from: mk + "-01", to: today };
  if (f.period === "last_month") {
    const lm = Store.shiftMonth(mk, -1);
    return { from: lm + "-01", to: `${lm}-${Store.daysInMonth(lm)}` };
  }
  if (f.period === "last_3") return { from: Store.shiftMonth(mk, -2) + "-01", to: today };
  if (f.period === "this_year") return { from: today.slice(0, 4) + "-01-01", to: today };
  if (f.period === "all") return { from: "2000-01-01", to: today };
  return { from: f.from || mk + "-01", to: f.to || today };
}

Views.statement = function statement() {
  const f = Views.ui.statement;
  const range = statementRange();
  const st = Store.statement({ accountId: f.accountId, ...range });
  const q = (f.q || "").trim().toLowerCase();
  const rows = q
    ? st.rows.filter((r) =>
        [r.label, r.note, r.accountLabel, Store.fmt(r.amount)].join(" ").toLowerCase().includes(q)
      )
    : st.rows;
  const acctName = f.accountId === "all" ? "All accounts" : Store.acct(f.accountId).name;
  const isCustom = f.period === "custom";
  const periodCaption =
    f.period === "all"
      ? "All recorded entries"
      : `${Store.dayMonthLabel(st.from)} – ${Store.dayMonthLabel(st.to)}`;

  const exportBtn = `<button class="btn btn-sm" data-action="statement-csv">${UI.icon("download")} CSV</button>`;
  const printBtn = `<button class="btn btn-sm" data-action="statement-print">${UI.icon("print")} Print / PDF</button>`;
  const addBtn = `<button class="btn btn-primary btn-sm" data-action="tx-new">${UI.icon("plus")} Add entry</button>`;

  return `<div class="view stack">
    <div class="print-only" style="margin-bottom:18px">
      <h2 style="font-family:var(--font-display);font-size:24px">Paisa statement</h2>
      <p class="small muted">${esc(acctName)} · ${esc(periodCaption)}</p>
    </div>
    ${sectionHead("Statements", "A plain record of what came in, what went out, and what's left.", exportBtn + printBtn)}

    <section class="card card-pad no-print">
      <div class="filter-bar">
        <div class="field">
          <label for="stAccount">Account</label>
          <select class="select" id="stAccount" data-filter="accountId">
            <option value="all" ${f.accountId === "all" ? "selected" : ""}>All accounts</option>
            ${Store.state.accounts
              .map((a) => `<option value="${esc(a.id)}" ${f.accountId === a.id ? "selected" : ""}>${esc(a.name)}</option>`)
              .join("")}
          </select>
        </div>
        <div class="field">
          <label for="stPeriod">Period</label>
          <select class="select" id="stPeriod" data-filter="period">
            <option value="this_month" ${f.period === "this_month" ? "selected" : ""}>This month</option>
            <option value="last_month" ${f.period === "last_month" ? "selected" : ""}>Last month</option>
            <option value="last_3" ${f.period === "last_3" ? "selected" : ""}>Last 3 months</option>
            <option value="this_year" ${f.period === "this_year" ? "selected" : ""}>This year</option>
            <option value="all" ${f.period === "all" ? "selected" : ""}>Everything</option>
            <option value="custom" ${f.period === "custom" ? "selected" : ""}>Custom dates</option>
          </select>
        </div>
        ${
          isCustom
            ? `<div class="field"><label for="stFrom">From</label><input class="input" type="date" id="stFrom" data-filter="from" value="${esc(range.from)}"/></div>
               <div class="field"><label for="stTo">To</label><input class="input" type="date" id="stTo" data-filter="to" value="${esc(range.to)}"/></div>`
            : ""
        }
        <div class="field grow">
          <label for="stSearch">Search</label>
          <input class="input" id="stSearch" type="search" placeholder="Note, category, amount…" data-filter="q" value="${esc(f.q)}"/>
        </div>
        ${f.q ? `<button class="btn btn-ghost btn-sm" type="button" data-action="clear-search" style="margin-bottom:1px">Clear</button>` : ""}
      </div>
      ${f.accountId !== "all" ? `<p class="tiny muted" style="margin-top:8px">Balance shown is the running balance of this account. Transfers are included as money in/out.</p>` : `<p class="tiny muted" style="margin-top:8px">Internal transfers are hidden so totals aren't double-counted. They still appear inside each account's own statement.</p>`}
    </section>

    <section class="grid grid-4">
      <div class="stat"><div class="k">Opening</div><div class="v">${esc(Store.fmt(st.opening))}</div><div class="d">${esc(f.period === "all" ? "Before records" : Store.dayMonthLabel(range.from))}</div></div>
      <div class="stat"><div class="k">Money in</div><div class="v" style="color:var(--good)">${esc(Store.fmt(st.totalIn))}</div><div class="d">${esc(Store.dayMonthLabel(range.to))}</div></div>
      <div class="stat"><div class="k">Money out</div><div class="v">${esc(Store.fmt(st.totalOut))}</div><div class="d">${rows.filter((r) => r.signed < 0).length} entries</div></div>
      <div class="stat"><div class="k">Closing</div><div class="v">${esc(Store.fmt(st.closing))}</div><div class="d">net ${st.closing - st.opening >= 0 ? "+" : ""}${esc(Store.fmt(st.closing - st.opening))}</div></div>
    </section>

    <section class="card">
      <div class="card-head" style="padding:18px 20px 0;margin-bottom:10px">
        <div>
          <div class="card-title">${esc(acctName)}</div>
          <div class="card-sub">${esc(periodCaption)} · ${rows.length} entr${rows.length === 1 ? "y" : "ies"}</div>
        </div>
        <span class="chip no-print">${esc(Store.state.profile.currency)}</span>
      </div>
      <div class="table-wrap">
        <table class="data">
          <thead><tr>
            <th>Date</th>
            <th>Details</th>
            <th class="hide-sm">Category</th>
            <th class="hide-sm">Account</th>
            <th class="right">Amount</th>
            ${f.accountId !== "all" ? `<th class="right hide-sm">Balance</th>` : ""}
          </tr></thead>
          <tbody>
            ${
              rows.length
                ? rows
                    .map((r) => {
                      const c = Store.cat(r.categoryId);
                      const group = r.type === "transfer" ? "" : c.group;
                      return `<tr>
                        <td class="nowrap tiny muted">${esc(Store.dayMonthLabel(r.date))}<div class="tiny muted" style="font-size:10px">${esc(Store.weekdayLabel(r.date))}</div></td>
                        <td>
                          <div class="row-title">${esc(r.note || (r.type === "transfer" ? r.label : c.name))}</div>
                          <div class="row-sub">${r.type === "transfer" ? esc(r.label) : esc(c.name)}</div>
                        </td>
                        <td class="hide-sm">${group ? `<span class="chip ${group}">${esc(Store.GROUPS[group].short)}</span>` : `<span class="chip soft">Transfer</span>`}</td>
                        <td class="hide-sm tiny muted">${esc(r.accountLabel)}</td>
                        <td class="amt ${r.signed > 0 ? "pos" : "neg"}">
                          <button class="linklike" data-action="tx-edit" data-id="${esc(r.id)}" style="text-decoration:none;font-variant-numeric:tabular-nums;
                            color:${r.signed > 0 ? "var(--good)" : "var(--ink)"}">${r.signed > 0 ? "+" : "−"}${esc(Store.fmt(Math.abs(r.signed)))}</button>
                        </td>
                        ${f.accountId !== "all" ? `<td class="amt hide-sm tnum">${esc(Store.fmt(r.running))}</td>` : ""}
                      </tr>`;
                    })
                    .join("")
                : `<tr><td colspan="6" style="padding:26px 12px;text-align:center;color:var(--muted)">No entries match this view.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      <div class="table-scroll-hint">Swipe the table sideways for balances.</div>
      ${
        rows.length && f.accountId !== "all"
          ? `<div class="row-between" style="padding:14px 20px;border-top:1px solid var(--line)">
              <span class="small muted">Closing balance</span>
              <strong class="tnum">${esc(Store.fmt(st.closing))}</strong>
            </div>`
          : ""
      }
    </section>
    <p class="tiny muted no-print">Recorded by you, stored only in this browser. Print this page or export CSV for a permanent copy.</p>
  </div>`;
};

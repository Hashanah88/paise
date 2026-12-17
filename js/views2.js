/* ==========================================================================
   Paisa — views: coach, plan, learn, settings
   ========================================================================== */

Views.afford = { amount: "", group: "wants", essential: false, result: null };

/* ---------- coach ---------- */

function affordResultHTML() {
  const res = Views.afford.result;
  if (!res) return "";
  if (!res.value) return "";
  return `<div class="afford-result ${esc(res.level)}">
    <div class="verdict">${esc(res.headline)}</div>
    <p class="small" style="margin-top:4px;opacity:.85">${esc(res.body)}</p>
    <div class="afford-facts">
      ${res.facts.map((f) => `<div class="afford-fact"><div class="k">${esc(f.k)}</div><div class="v">${esc(f.v)}</div></div>`).join("")}
    </div>
    ${res.tips.length ? `<ul class="small" style="margin:12px 0 0;padding-left:18px;opacity:.85">${res.tips.map((t) => `<li style="margin-bottom:4px">${esc(t)}</li>`).join("")}</ul>` : ""}
    <p class="tiny" style="margin-top:12px;opacity:.7">A pause is free. If it still matters tomorrow, decide then.</p>
  </div>`;
}

Views.coach = function coach() {
  const st = Store.monthStats();
  const insights = Coach.insights();
  const focus = Coach.weeklyFocus();
  const a = Views.afford;
  const rules = Store.state.rules;

  return `<div class="view stack">
    ${sectionHead("Coach", "Guidance from your own numbers — not a generic rulebook.", `<button class="btn btn-sm" data-action="nav" data-view="learn">${UI.icon("book")} Learn the why</button>`)}

    <section class="coach-hero">
      <div class="row-between wrap" style="align-items:flex-start;gap:16px">
        <div class="grow">
          <div class="eyebrow">Today's guidance</div>
          <div class="headline">You can spend <em>${esc(Store.fmt(st.dailyAllowance))}</em> a day<br/>and still keep your plan.</div>
          <p class="body">${esc(focus.body)}</p>
        </div>
        <div class="stack-sm" style="min-width:180px">
          <div class="kv"><span class="k">Free this month</span><span class="v">${esc(Store.fmt(Math.max(0, st.comfort)))}</span></div>
          <div class="kv"><span class="k">Days left</span><span class="v">${st.daysLeft}</span></div>
          <div class="kv"><span class="k">Savings target</span><span class="v">${esc(Store.fmt(st.targetSavings))}</span></div>
          <button class="btn btn-primary btn-sm btn-block" data-action="transfer-new">${UI.icon("transfer")} Move to savings</button>
        </div>
      </div>
    </section>

    <div class="grid grid-home">
      <div class="stack">
        <section class="card card-pad">
          <div class="card-head">
            <div><div class="card-title">What your money is saying</div><div class="card-sub">${insights.length} signal${insights.length === 1 ? "" : "s"} this month</div></div>
            <span class="chip soft">${esc(Store.monthName(Store.thisMonth()))}</span>
          </div>
          <div class="stack-sm">${insights.map(insightCard).join("")}</div>
        </section>

        <section class="card card-pad">
          <div class="card-head"><div><div class="card-title">When to spend, when to wait</div><div class="card-sub">A simple timing cheat sheet</div></div></div>
          <div class="grid grid-2" style="gap:14px">
            <div style="border-left:3px solid var(--good);padding-left:12px">
              <div class="small" style="font-weight:600;margin-bottom:4px">Spend without guilt</div>
              <ul class="tiny muted" style="margin:0;padding-left:16px;line-height:1.7">
                <li>Needs that are already due — rent, food, medicine.</li>
                <li>Wants you planned for, after savings is moved.</li>
                <li>Things that prevent a bigger cost later: repairs, health, insurance.</li>
              </ul>
            </div>
            <div style="border-left:3px solid var(--wants);padding-left:12px">
              <div class="small" style="font-weight:600;margin-bottom:4px">Wait, or skip</div>
              <ul class="tiny muted" style="margin:0;padding-left:16px;line-height:1.7">
                <li>Unplanned wants over ${esc(Store.fmt(rules.bigPurchase))} — use ${rules.waitHours} hours.</li>
                <li>Anything you'd need credit to afford this month.</li>
                <li>Renewals you forgot existed. Audit, then decide.</li>
              </ul>
            </div>
          </div>
          <div class="banner" style="margin-top:14px"><span>${UI.icon("info")}</span><div>Order matters more than timing: needs → savings → debt → goals → wants. Spend on wants last, not never.</div></div>
        </section>
      </div>

      <div class="stack">
        <section class="card card-pad" id="affordCard">
          <div class="card-head"><div><div class="card-title">Can I afford this?</div><div class="card-sub">Test a purchase before you make it</div></div><span class="emoji-badge">🤔</span></div>
          <form data-form="afford" class="stack-sm" novalidate>
            <div class="field">
              <label for="affordAmount">Amount</label>
              <div class="input-group">
                <span class="prefix">${esc(Store.currencySymbol())}</span>
                <input class="input" id="affordAmount" name="amount" type="number" min="0" step="any" inputmode="decimal" placeholder="0" value="${a.amount ? esc(a.amount) : ""}" required/>
              </div>
            </div>
            <div class="form-grid">
              <div class="field">
                <label for="affordGroup">Type</label>
                <select class="select" id="affordGroup" name="group">
                  <option value="wants" ${a.group === "wants" ? "selected" : ""}>A want</option>
                  <option value="needs" ${a.group === "needs" ? "selected" : ""}>A need</option>
                </select>
              </div>
              <div class="field" style="justify-content:flex-end">
                <label class="check" style="padding-bottom:10px"><input type="checkbox" name="essential" ${a.essential ? "checked" : ""}/> It's essential</label>
              </div>
            </div>
            <button class="btn btn-primary btn-block" type="submit">${UI.icon("spark")} Check it</button>
          </form>
          ${affordResultHTML()}
        </section>

        <section class="card card-pad">
          <div class="card-head"><div><div class="card-title">Your spending rules</div><div class="card-sub">Small fences that protect big goals</div></div><button class="linklike tiny" data-action="nav" data-view="settings">Edit</button></div>
          <div class="kv"><span class="k">Cooling-off period</span><span class="v">${rules.waitHours} hours</span></div>
          <div class="kv"><span class="k">Big purchase above</span><span class="v">${esc(Store.fmt(rules.bigPurchase))}</span></div>
          <div class="kv"><span class="k">Small-treat threshold</span><span class="v">${esc(Store.fmt(rules.treat))}</span></div>
          <p class="tiny muted" style="margin-top:10px">Rules are reminders, not punishment. If a rule keeps breaking, the rule is wrong — change it.</p>
        </section>

        <section class="card card-pad">
          <div class="card-head"><div class="card-title">The order of operations</div></div>
          <ol class="small" style="margin:0;padding-left:18px;line-height:1.85;color:var(--ink-soft)">
            <li>Cover this month's needs</li>
            <li>Move the savings target</li>
            <li>Pay expensive debt above minimums</li>
            <li>Fund medium-term goals</li>
            <li>Spend on wants — deliberately</li>
          </ol>
          <p class="tiny muted" style="margin-top:12px">If a month goes wrong, protect steps 1 and 2 first. Pause the rest, in reverse order.</p>
        </section>
      </div>
    </div>
  </div>`;
};

/* ---------- plan ---------- */

function budgetGroupTable(group, st) {
  const cats = Store.categoriesByGroup(group);
  const totalBudget = cats.reduce((sum, c) => sum + Store.budgetFor(c.id), 0);
  const spent = group === "needs" ? st.needs : group === "wants" ? st.wants : st.savings;
  const target = Store.groupTarget(group);
  const usedPct = totalBudget > 0 ? (spent / totalBudget) * 100 : 0;
  return `<div class="budget-group">
    <div class="budget-group-head">
      <div>
        <span class="split-dot dot-${group}" style="margin-right:6px"></span>
        <strong class="small">${esc(Store.GROUPS[group].label)}</strong>
        <span class="tiny muted">· ${esc(Store.pct(Store.split()[group], 0))} of income · target ${esc(Store.fmt(target))}</span>
      </div>
      <span class="tiny ${usedPct > 100 ? "danger-text" : "muted"}">${esc(Store.fmt(spent))} spent</span>
    </div>
    ${UI.meter(usedPct, group, usedPct > 100)}
    <div class="budget-rows">
      ${cats
        .map((c) => {
          const auto = (() => {
            if (c.budget !== null && c.budget !== undefined && c.budget !== "") return false;
            return true;
          })();
          const budget = Store.budgetFor(c.id);
          const catSpent = Number(st.byCat[c.id]) || 0;
          const over = budget > 0 && catSpent > budget;
          return `<div class="budget-row">
            <div class="budget-cat">
              <span class="emoji-badge" style="width:30px;height:30px;font-size:14px">${esc(c.icon)}</span>
              <span class="grow">
                <span class="small" style="font-weight:550">${esc(c.name)}</span>
                <span class="tiny muted" style="display:block">${esc(Store.fmt(catSpent))} spent${over ? " · over" : ""}</span>
              </span>
            </div>
            <div class="budget-bar hide-xs">${UI.meter(budget > 0 ? (catSpent / budget) * 100 : 0, group, over)}</div>
            <div class="budget-input-wrap">
              <div class="input-group">
                <span class="prefix" style="font-size:12px">${esc(Store.currencySymbol())}</span>
                <input class="input budget-input ${auto ? "is-auto" : ""}" type="number" min="0" step="50" inputmode="decimal"
                  data-budget="${esc(c.id)}" value="${c.budget !== null && c.budget !== undefined && c.budget !== "" ? esc(c.budget) : ""}"
                  placeholder="Auto" aria-label="Monthly budget for ${esc(c.name)}" title="${auto ? "Auto budget: " + esc(Store.fmt(Store.budgetFor(c.id))) : "Custom budget"}" />
              </div>
            </div>
          </div>`;
        })
        .join("")}
    </div>
  </div>`;
}

Views.plan = function plan() {
  const p = Store.state.profile;
  const split = Store.split();
  const st = Store.monthStats();
  const bills = Store.upcomingBills();
  const goals = Store.state.goals;

  const splitSum = split.needs + split.wants + split.savings;
  const splitInvalid = splitSum !== 100;

  return `<div class="view stack">
    ${sectionHead("Plan", "Decide once a month, then stop negotiating with yourself daily.", `<button class="btn btn-sm" data-action="goal-new">${UI.icon("target")} New goal</button><button class="btn btn-primary btn-sm" data-action="bill-new">${UI.icon("calendar")} Add bill</button>`)}

    <section class="card card-pad">
      <div class="card-head">
        <div><div class="card-title">Income & allocation</div><div class="card-sub">Your plan is a shape, not a cage. Update it when life changes.</div></div>
        <span class="chip ${splitInvalid ? "danger" : "good"}">${splitInvalid ? "Percentages must total 100" : "Balanced"}</span>
      </div>
      <form data-form="plan" novalidate>
        <div class="form-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <div class="field span-2"><label for="planIncome">Monthly take-home income</label>
            <div class="input-group"><span class="prefix">${esc(Store.currencySymbol())}</span>
              <input class="input" id="planIncome" name="income" type="number" min="0" step="100" inputmode="decimal" value="${esc(p.income)}" required/></div>
            <span class="hint">After tax, the amount that actually arrives.</span>
          </div>
          <div class="field"><label for="planPayDay">Payday (day of month)</label>
            <input class="input" id="planPayDay" name="payDay" type="number" min="1" max="28" value="${esc(p.payDay)}" required/>
          </div>
          <div class="field"><label>This month so far</label>
            <div class="input" style="background:var(--surface-2);display:flex;align-items:center;justify-content:space-between">
              <span class="tiny muted">Saved</span>
              <strong class="tnum">${esc(Store.fmt(st.retained))}</strong>
            </div>
          </div>
        </div>
        <div class="form-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-top:12px">
          <div class="field"><label for="splitNeeds">Needs %</label><input class="input" id="splitNeeds" name="needs" type="number" min="0" max="100" value="${split.needs}"/></div>
          <div class="field"><label for="splitWants">Wants %</label><input class="input" id="splitWants" name="wants" type="number" min="0" max="100" value="${split.wants}"/></div>
          <div class="field"><label for="splitSavings">Savings %</label><input class="input" id="splitSavings" name="savings" type="number" min="0" max="100" value="${split.savings}"/></div>
        </div>
        <div class="row-between wrap" style="margin-top:12px;gap:10px">
          <span class="tiny muted">At ${esc(Store.fmt(Store.planIncome()))} a month: needs ${esc(Store.fmt(Store.groupTarget("needs")))}, wants ${esc(Store.fmt(Store.groupTarget("wants")))}, savings ${esc(Store.fmt(Store.groupTarget("savings")))}.</span>
          <button class="btn btn-primary btn-sm" type="submit">Save plan</button>
        </div>
      </form>
    </section>

    <section class="card card-pad">
      <div class="card-head">
        <div><div class="card-title">Monthly budgets</div><div class="card-sub">Blank means auto — split evenly by importance within each group.</div></div>
        <span class="chip soft">${esc(Store.monthName(Store.thisMonth()))}</span>
      </div>
      <div class="stack" style="gap:22px">
        ${budgetGroupTable("needs", st)}
        ${budgetGroupTable("wants", st)}
        ${budgetGroupTable("savings", st)}
      </div>
    </section>

    <div class="grid grid-2">
      <section class="card card-pad">
        <div class="card-head"><div><div class="card-title">Bills & fixed costs</div><div class="card-sub">${bills.filter((b) => !b.paid && b.status !== "paid").length} still expected this month</div></div><button class="linklike tiny" data-action="bill-new">Add</button></div>
        ${
          Store.state.bills.length
            ? `<div>${Store.state.bills
                .map((b) => {
                  const status = Store.billStatus(b);
                  const d = new Date(status.dueDate + "T00:00:00");
                  const label = status.paid ? "paid" : status.status === "overdue" ? "overdue" : status.diff === 0 ? "today" : `in ${status.diff}d`;
                  return `<div class="bill-row">
                    <div class="bill-date ${status.status}"><span class="d">${status.dueDay}</span><span class="m">${d.toLocaleDateString(Store.state.profile.locale || "en-IN", { month: "short" })}</span></div>
                    <div class="grow">
                      <div class="small" style="font-weight:550">${esc(b.name)} ${status.paid ? `<span class="chip good tiny">Paid</span>` : ""}</div>
                      <div class="tiny muted">${esc(Store.fmt(b.amount))} · ${esc(Store.acct(b.accountId).name)} · ${esc(label)}</div>
                    </div>
                    <div class="row" style="gap:2px">
                      ${status.paid ? "" : `<button class="btn btn-soft btn-sm" data-action="bill-pay" data-id="${esc(b.id)}">Pay</button>`}
                      <button class="icon-btn" style="width:30px;height:30px;box-shadow:none;background:transparent" data-action="bill-edit" data-id="${esc(b.id)}" aria-label="Edit ${esc(b.name)}">${UI.icon("edit")}</button>
                    </div>
                  </div>`;
                })
                .join("")}</div>`
            : UI.empty({ emoji: "📅", title: "No bills tracked", text: "Rent, electricity, internet, EMIs. Add them once and stop being surprised.", actionLabel: "Add a bill", action: "bill-new" })
        }
        <div class="row-between" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
          <span class="tiny muted">Yet to pay this month</span>
          <strong class="tnum small">${esc(Store.fmt(bills.filter((b) => !b.paid).reduce((s, b) => s + Number(b.amount || 0), 0)))}</strong>
        </div>
      </section>

      <section class="card card-pad">
        <div class="card-head"><div><div class="card-title">Goals</div><div class="card-sub">Named money is harder to waste</div></div><button class="linklike tiny" data-action="goal-new">New goal</button></div>
        ${
          goals.length
            ? `<div class="stack-sm">${goals
                .map((g) => {
                  const pr = Store.goalProgress(g);
                  return `<div class="row" style="gap:12px;align-items:flex-start;padding-bottom:12px;border-bottom:1px solid var(--line)">
                    <div style="position:relative">${UI.ring(pr.pct, 48, 4, "var(--savings)")}<span style="position:absolute;inset:0;display:grid;place-items:center;font-size:12px">${esc(g.emoji || "🎯")}</span></div>
                    <div class="grow">
                      <div class="row-between"><span class="small" style="font-weight:550">${esc(g.name)}</span><span class="tiny tnum">${esc(Store.pct(pr.pct, 0))}</span></div>
                      <div class="tiny muted">${esc(Store.fmt(g.saved))} of ${esc(Store.fmt(g.target))} · ${esc(Store.fmt(pr.remaining))} to go</div>
                      ${UI.meter(pr.pct, "savings")}
                    </div>
                    <div class="stack-sm" style="gap:4px">
                      <button class="btn btn-soft btn-sm" data-action="goal-add" data-id="${esc(g.id)}">Add</button>
                      <button class="linklike tiny" data-action="goal-edit" data-id="${esc(g.id)}">Edit</button>
                    </div>
                  </div>`;
                })
                .join("")}</div>`
            : UI.empty({ emoji: "🎯", title: "No goals yet", text: "An emergency fund is the best first goal. Three months of essentials is the usual target.", actionLabel: "Create a goal", action: "goal-new" })
        }
      </section>
    </div>
  </div>`;
};

/* ---------- learn ---------- */

Views.learn = function learn() {
  const income = Store.planIncome();
  return `<div class="view stack">
    ${sectionHead("Learn", "Short, practical lessons. Read one, try it once, keep what works.")}
    <section class="coach-hero">
      <div class="eyebrow">Money, without the guilt</div>
      <div class="headline" style="max-width:22ch">A budget is a plan for spending — <em>not</em> a punishment.</div>
      <p class="body">You don't need to be perfect with money. You need a handful of habits that survive a bad week: pay yourself first, know the difference between needs and wants, keep a buffer, and pause before big wants. Everything below is in service of that.</p>
      <div class="row wrap" style="margin-top:16px;gap:8px">
        <span class="chip good">Pay yourself first</span>
        <span class="chip">50 / 30 / 20</span>
        <span class="chip">3-month buffer</span>
        <span class="chip">24-hour pause</span>
      </div>
    </section>

    <div class="grid grid-home">
      <div class="stack">
        ${Coach.lessons
          .map(
            (l, i) => `<details class="lesson" ${i === 0 ? "open" : ""}>
              <summary>
                <span class="num">${String(i + 1).padStart(2, "0")}</span>
                <span class="grow">
                  <h3>${esc(l.title)}</h3>
                  <span class="tiny muted">${esc(l.kicker)}</span>
                </span>
                <span class="chev">${UI.icon("chevron")}</span>
              </summary>
              <div class="lesson-body">
                <ul>${l.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
                <div class="try"><b>Try this</b>${esc(l.practice)}</div>
              </div>
            </details>`
          )
          .join("")}
      </div>

      <div class="stack">
        <section class="card card-pad">
          <div class="card-head"><div><div class="card-title">Your split, in money</div><div class="card-sub">The 50/30/20 frame applied to your plan</div></div></div>
          <div class="kv"><span class="k">Income used</span><span class="v">${esc(Store.fmt(income))}</span></div>
          <div class="kv"><span class="k">Needs · ${Store.split().needs}%</span><span class="v" style="color:var(--needs)">${esc(Store.fmt(Store.groupTarget("needs")))}</span></div>
          <div class="kv"><span class="k">Wants · ${Store.split().wants}%</span><span class="v" style="color:var(--wants)">${esc(Store.fmt(Store.groupTarget("wants")))}</span></div>
          <div class="kv"><span class="k">Savings · ${Store.split().savings}%</span><span class="v" style="color:var(--savings)">${esc(Store.fmt(Store.groupTarget("savings")))}</span></div>
          <hr class="divider" style="margin:10px 0"/>
          <p class="tiny muted">This uses the split you set. A high-rent city often needs 60/20/20 — what matters is that savings isn't zero.</p>
          <button class="btn btn-sm" style="margin-top:12px" data-action="nav" data-view="plan">Adjust the split</button>
        </section>

        <section class="card card-pad">
          <div class="card-head"><div><div class="card-title">Small maths, big effect</div></div></div>
          <div class="kv"><span class="k">${esc(Store.fmt(200))} a day on small wants</span><span class="v">${esc(Store.fmt(200 * 365))} / year</span></div>
          <div class="kv"><span class="k">One ${esc(Store.fmt(649))} subscription</span><span class="v">${esc(Store.fmt(649 * 12))} / year</span></div>
          <div class="kv"><span class="k">Saving ${esc(Store.fmt(5000))} a month</span><span class="v">${esc(Store.fmt(5000 * 12))} / year</span></div>
          <p class="tiny muted" style="margin-top:10px">Not an argument to cut joy. An argument to choose it on purpose.</p>
        </section>

        <section class="card card-pad">
          <div class="card-head"><div><div class="card-title">A five-minute monthly review</div></div></div>
          <ol class="small" style="margin:0;padding-left:18px;line-height:1.9;color:var(--ink-soft)">
            <li>Check every account balance matches reality.</li>
            <li>Read last month's statement top category.</li>
            <li>Cancel or pause one thing you didn't use.</li>
            <li>Move the savings target on payday.</li>
            <li>Pick one want to enjoy without guilt.</li>
          </ol>
        </section>

        <p class="tiny muted">This app offers general education and arithmetic, not personalised financial advice. For debt, tax, or investment decisions, talk to a qualified professional in your country.</p>
      </div>
    </div>
  </div>`;
};

/* ---------- settings ---------- */

Views.settings = function settings() {
  const p = Store.state.profile;
  const rules = Store.state.rules;
  const theme = Store.getTheme();
  const counts = {
    tx: Store.state.transactions.length,
    accounts: Store.state.accounts.length,
    goals: Store.state.goals.length,
  };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const cloudOn = typeof Cloud !== "undefined" && Cloud.active;
  const accountCard = (() => {
    const cloud = typeof Cloud !== "undefined";
    const gate = typeof AuthGate !== "undefined";
    if (!cloud && !gate) return "";

    const signedIn = cloud && Cloud.active;
    const status = signedIn ? Cloud.status : "local";
    const labels = {
      synced: "Synced",
      syncing: Cloud && Cloud.pending ? `Syncing ${Cloud.pending} change${Cloud.pending === 1 ? "" : "s"}…` : "Syncing…",
      offline: "Offline — changes saved here",
      local: "This device only",
    };
    const tone = status === "synced" ? "good" : status === "offline" ? "warn" : "soft";
    const email = gate && AuthGate.user ? AuthGate.user.email : "";
    const canSignIn = !(gate && AuthGate.serverAvailable === false);

    return `<section class="card card-pad">
      <div class="card-head">
        <div>
          <div class="card-title">${signedIn ? "Your account" : "Sync & backup"}</div>
          <div class="card-sub">${
            signedIn ? "Signed in — your data follows you to other devices." : "Sign in to sync across devices, or keep everything local."
          }</div>
        </div>
        <span class="chip ${tone}">${esc(labels[status] || status)}</span>
      </div>
      ${
        signedIn
          ? `<div class="row-between wrap" style="gap:10px">
              <div>
                <div class="small" style="font-weight:550">${esc(email)}</div>
                <div class="tiny muted">Changes save here first, then sync when you're online.</div>
              </div>
              <div class="row" style="gap:8px">
                <button class="btn btn-sm" data-action="cloud-sync">Sync now</button>
                <button class="btn btn-sm btn-danger" data-action="sign-out">Sign out</button>
              </div>
            </div>
            <div class="row-between wrap" style="gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
              <div class="tiny muted">Update your password any time. Other devices get signed out.</div>
              <button class="btn btn-sm" data-action="change-password">Change password</button>
            </div>`
          : `<div class="row-between wrap" style="gap:10px">
              <div class="tiny muted" style="max-width:52ch">An account keeps your statements on the server so you can sign in from a phone or another computer. Local mode keeps working without one.</div>
              ${
                canSignIn
                  ? `<button class="btn btn-primary btn-sm" data-action="sign-in">Sign in or create an account</button>`
                  : `<span class="tiny muted">Start <code class="code-chip">node server/index.js</code> to turn on accounts.</span>`
              }
            </div>`
      }
    </section>`;
  })();

  return `<div class="view stack">
    ${sectionHead("Settings", "Your details, your rules, your data.")}

    ${accountCard}

    <div class="grid grid-2">
      <section class="card card-pad">
        <div class="card-head"><div><div class="card-title">Your details</div><div class="card-sub">Used for greetings and currency formatting</div></div></div>
        <form data-form="profile" class="stack-sm" novalidate>
          <div class="field"><label for="setName">Name</label><input class="input" id="setName" name="name" value="${esc(p.name)}" placeholder="Your name" autocomplete="given-name"/></div>
          <div class="field"><label for="setUpiId">UPI ID</label><input class="input" id="setUpiId" name="upiId" value="${esc(p.upiId || "")}" placeholder="name@bank" autocomplete="off" spellcheck="false"/>
            <span class="hint">Used by the Pay button to open your UPI app. Format: name@bank. Nothing is sent to your bank by Paisa.</span>
          </div>
          <div class="form-grid">
            <div class="field"><label for="setCurrency">Currency</label>
              <select class="select" id="setCurrency" name="currency">
                ${Store.CURRENCIES.map((c) => `<option value="${c.code}" ${p.currency === c.code ? "selected" : ""}>${c.code} — ${c.locale}</option>`).join("")}
              </select>
              <span class="hint">Changes the symbol only — balances are not converted.</span>
            </div>
            <div class="field"><label for="setPayDay">Payday</label><input class="input" id="setPayDay" name="payDay" type="number" min="1" max="28" value="${esc(p.payDay)}"/></div>
          </div>
          <div class="row-between" style="margin-top:6px">
            <span class="tiny muted">${plural(counts.accounts, "account", "accounts")} · ${plural(counts.tx, "entry", "entries")} · ${plural(counts.goals, "goal", "goals")}</span>
            <button class="btn btn-primary btn-sm" type="submit">Save details</button>
          </div>
        </form>
      </section>

      <section class="card card-pad">
        <div class="card-head"><div><div class="card-title">Appearance</div><div class="card-sub">Light or dark — your choice</div></div></div>
        <div class="segmented" role="group" aria-label="Theme">
          <label class="${theme === "light" ? "on" : ""}"><button type="button" class="btn btn-ghost btn-sm" data-action="set-theme" data-theme="light" style="width:100%">Light</button></label>
          <label class="${theme === "dark" ? "on" : ""}"><button type="button" class="btn btn-ghost btn-sm" data-action="set-theme" data-theme="dark" style="width:100%">Dark</button></label>
        </div>
        <p class="tiny muted" style="margin-top:12px">The app also works offline once loaded. Add it to your home screen from your browser menu for a full-screen, app-like experience.</p>
        <button class="btn btn-sm" style="margin-top:12px" data-action="install">${UI.icon("download")} Install on this device</button>
        <p class="tiny muted" style="margin-top:8px" id="installHint"></p>
      </section>

      <section class="card card-pad">
        <div class="card-head"><div><div class="card-title">Spending rules</div><div class="card-sub">Used by the coach and affordability check</div></div></div>
        <form data-form="rules" class="stack-sm" novalidate>
          <div class="form-grid">
            <div class="field"><label for="ruleWait">Cooling-off hours</label><input class="input" id="ruleWait" name="waitHours" type="number" min="1" max="168" value="${esc(rules.waitHours)}"/></div>
            <div class="field"><label for="ruleBig">Big purchase above</label>
              <div class="input-group"><span class="prefix">${esc(Store.currencySymbol())}</span><input class="input" id="ruleBig" name="bigPurchase" type="number" min="0" step="100" value="${esc(rules.bigPurchase)}"/></div>
            </div>
            <div class="field span-2"><label for="ruleTreat">Small-treat threshold</label>
              <div class="input-group"><span class="prefix">${esc(Store.currencySymbol())}</span><input class="input" id="ruleTreat" name="treat" type="number" min="0" step="50" value="${esc(rules.treat)}"/></div>
              <span class="hint">Spends at or below this count as small treats in your insights.</span>
            </div>
          </div>
          <div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Save rules</button></div>
        </form>
      </section>

      <section class="card card-pad">
        <div class="card-head"><div><div class="card-title">Your data</div><div class="card-sub">${
          cloudOn ? "Kept on your account and on this device." : "Stored only in this browser. No sign-in, no server."
        }</div></div></div>
        <div class="stack-sm">
          <div class="row-between"><div><div class="small" style="font-weight:550">Back up everything</div><div class="tiny muted">A JSON file you can keep or move to another device.</div></div><button class="btn btn-sm" data-action="export-json">${UI.icon("download")} Export</button></div>
          <hr class="divider"/>
          <div class="row-between"><div><div class="small" style="font-weight:550">Restore a backup</div><div class="tiny muted">Replaces current data after a confirmation.</div></div><button class="btn btn-sm" data-action="import-json">${UI.icon("upload")} Import</button></div>
          <hr class="divider"/>
          <div class="row-between"><div><div class="small" style="font-weight:550">Try sample data</div><div class="tiny muted">Load a demo household to explore. Replaces current data.</div></div><button class="btn btn-sm" data-action="demo-load">Load demo</button></div>
          <hr class="divider"/>
          <div class="row-between"><div><div class="small" style="font-weight:550;color:var(--danger)">Reset everything</div><div class="tiny muted">${
            cloudOn ? "Delete all accounts and entries from your account on every device." : "Delete all accounts and entries from this browser."
          }</div></div><button class="btn btn-danger btn-sm" data-action="reset-data">Reset</button></div>
        </div>
        <input type="file" id="importFile" accept="application/json,.json" hidden />
      </section>
    </div>

    <section class="card card-pad">
      <div class="card-head"><div><div class="card-title">About Paisa</div><div class="card-sub">Version 2.0 · ${
        cloudOn ? "an expense tracker with sync across your devices" : "a private, offline-first money notebook"
      }</div></div><span class="chip ${cloudOn ? "good" : "soft"}"><span class="dot"></span>${cloudOn ? "Synced" : "Local only"}</span></div>
      <div class="grid grid-3">
        <div class="tiny muted"><b style="color:var(--ink)">Privacy</b><br/>${
          cloudOn
            ? "Your data is stored on your own Paisa server, scoped to your account. No analytics, no third parties."
            : "Nothing leaves your device. There is no account, no analytics, and no server holding your balances."
        }</div>
        <div class="tiny muted"><b style="color:var(--ink)">Backups</b><br/>Clearing browser data deletes the app's memory. Export a backup regularly, or before switching devices.</div>
        <div class="tiny muted"><b style="color:var(--ink)">Not advice</b><br/>Guidance is general and arithmetic-based. It can't know your full situation. For major decisions, consult a professional.</div>
      </div>
    </section>
  </div>`;
};

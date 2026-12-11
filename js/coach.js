/* ==========================================================================
   Paisa — coaching engine
   Plain-language, rule-based guidance built from your own numbers.
   Not financial advice; a nudge in the right direction.
   ========================================================================== */

const Coach = (() => {
  const S = Store;

  const toneRank = { bad: 0, warn: 1, tip: 2, good: 3 };
  const iconFor = {
    pace: "trend",
    wants: "spark",
    category: "tag",
    subs: "repeat",
    treats: "coffee",
    card: "card",
    bills: "calendar",
    buffer: "shield",
    surplus: "target",
    payday: "bolt",
    timing: "clock",
    noSpend: "leaf",
    income: "wallet",
    goal: "flag",
  };

  function hoursOfWork(amount) {
    const income = S.planIncome();
    if (!income) return null;
    const hourly = income / (22 * 8);
    return amount / hourly;
  }

  function liquidCash() {
    return S.state.accounts
      .filter((a) => a.type !== "card" && a.type !== "savings")
      .reduce((sum, a) => sum + Math.max(0, S.balanceOf(a.id)), 0);
  }

  function wantsWeekPattern() {
    const start = S.addDays(S.todayISO(), -75);
    const buckets = [0, 0, 0, 0];
    S.state.transactions.forEach((t) => {
      if (t.type !== "expense" || t.date < start) return;
      if (S.catGroup(t.categoryId) !== "wants") return;
      const day = Number(t.date.slice(8, 10));
      buckets[Math.min(3, Math.floor((day - 1) / 7))] += Number(t.amount) || 0;
    });
    const total = buckets.reduce((a, b) => a + b, 0);
    if (total < 500) return null;
    const peak = buckets.indexOf(Math.max(...buckets));
    return { buckets, total, peak, share: buckets[peak] / total };
  }

  function insights(mk = S.thisMonth()) {
    const st = S.monthStats(mk);
    const out = [];
    const add = (item) => out.push(item);

    if (!S.state.accounts.length) {
      return [
        {
          id: "start",
          tone: "tip",
          icon: "spark",
          title: "Add your first account",
          body: "Start with the account your salary lands in, and one for cash. Everything else can wait.",
          action: { label: "Add an account", do: "acct-new" },
        },
      ];
    }

    if (S.state.transactions.length === 0) {
      return [
        {
          id: "first-entry",
          tone: "tip",
          icon: "bolt",
          title: "Log one week of spending",
          body: "Add what you spent in the last few days. The coaching gets specific once it can see your habits — even a rough record helps.",
          action: { label: "Add an expense", do: "tx-new" },
        },
      ];
    }

    /* --- overall pace --- */
    if (st.income > 0 && st.planned > 0) {
      const spentShare = (st.consumption / st.income) * 100;
      if (st.elapsed < 0.95 && spentShare > st.elapsed * 100 + 12) {
        add({
          id: "pace",
          tone: "warn",
          icon: iconFor.pace,
          title: "Spending is ahead of the month",
          body: `You've used ${S.pct(spentShare, 0)} of this month's income, but only ${S.pct(st.elapsed * 100, 0)} of the month has passed. Slowing down now keeps your savings target intact.`,
          action: { label: "See where it went", do: "nav", view: "statement" },
        });
      }
    }

    /* --- savings pace --- */
    if (st.planned > 0) {
      const targetNow = st.targetSavings * Math.max(st.elapsed, 0.15);
      if (st.retained >= targetNow && st.targetSavings > 0) {
        add({
          id: "saving-ahead",
          tone: "good",
          icon: iconFor.buffer,
          title: "Savings are on track",
          body: `You've kept ${S.fmt(st.retained)} so far against a ${S.fmt(st.targetSavings)} monthly savings target. You're pacing ${S.fmt(Math.max(0, st.retained - targetNow))} ahead.`,
        });
      } else if (st.hasIncome || st.income > 0) {
        const gap = Math.max(0, st.targetSavings - st.retained);
        add({
          id: "saving-behind",
          tone: "warn",
          icon: iconFor.target,
          title: `Savings are ${S.fmt(gap)} behind plan`,
          body: `Move a little on purpose, not whatever is left. A transfer of ${S.fmt(Math.min(gap, Math.max(500, gap)))} today gets you back on pace.`,
          action: { label: "Move to savings", do: "transfer" },
        });
      }
    }

    /* --- wants pacing --- */
    if (st.targetWants > 0 && st.wants > 0) {
      const used = (st.wants / st.targetWants) * 100;
      if (used > Math.max(35, st.elapsed * 100 + 15) && used <= 100) {
        add({
          id: "wants-hot",
          tone: "warn",
          icon: iconFor.wants,
          title: "Wants are running hot",
          body: `You've used ${S.pct(used, 0)} of your ${S.fmt(st.targetWants)} wants budget with ${st.daysLeft} day${st.daysLeft === 1 ? "" : "s"} to go — about ${S.fmt(Math.max(0, st.targetWants - st.wants) / Math.max(1, st.daysLeft))} a day left for fun.`,
        });
      } else if (used >= 100) {
        add({
          id: "wants-over",
          tone: "bad",
          icon: iconFor.wants,
          title: "Wants budget used up",
          body: `You've spent ${S.fmt(st.wants)} on wants against a ${S.fmt(st.targetWants)} plan. The rest of the month is needs-only, or pull from next month's fun budget on purpose.`,
        });
      }
    }

    /* --- one category ahead of plan --- */
    const hot = S.topCategories(mk, "wants", 8)
      .filter((c) => c.amount > 400 && c.budget > 0 && c.amount > c.budget * Math.max(0.3, st.elapsed) * 1.25)
      .sort((a, b) => b.amount / b.budget - a.amount / a.budget)[0];
    if (hot) {
      add({
        id: "category-hot",
        tone: "warn",
        icon: iconFor.category,
        title: `${hot.category.icon} ${hot.category.name} is ahead of plan`,
        body: `${S.fmt(hot.amount)} so far against a ${S.fmt(hot.budget)} budget. Trimming ${S.fmt(Math.max(0, hot.amount - hot.budget * st.elapsed) / Math.max(1, st.daysLeft))} a day brings it back in line.`,
        action: { label: "View these entries", do: "nav", view: "statement", query: hot.category.name },
      });
    }

    /* --- subscriptions --- */
    if (st.byCat.subscriptions > 0) {
      const entries = st.txs.filter((t) => t.type === "expense" && t.categoryId === "subscriptions").length;
      add({
        id: "subs",
        tone: "tip",
        icon: iconFor.subs,
        title: "Subscriptions are quietly compounding",
        body: `${S.fmt(st.byCat.subscriptions)} this month across ${entries} charge${entries === 1 ? "" : "s"} — about ${S.fmt(st.byCat.subscriptions * 12)} a year. Cancel one you wouldn't pay for again today.`,
        action: { label: "Open statements", do: "nav", view: "statement", query: "Subscriptions" },
      });
    }

    /* --- small treats --- */
    const treats = st.txs.filter(
      (t) => t.type === "expense" && S.catGroup(t.categoryId) === "wants" && Number(t.amount) <= (S.state.rules.treat || 300)
    );
    if (treats.length >= 4) {
      const treatTotal = treats.reduce((s, t) => s + Number(t.amount), 0);
      add({
        id: "treats",
        tone: "tip",
        icon: iconFor.treats,
        title: `${treats.length} small treats this month`,
        body: `Little spends of ${S.fmt(S.state.rules.treat)} or less add up to ${S.fmt(treatTotal)}. Kept up all year, that's roughly ${S.fmt(treatTotal * 12)}. Not bad — just make it a choice.`,
      });
    }

    /* --- credit card --- */
    const cards = S.state.accounts.filter((a) => a.type === "card");
    cards.forEach((c) => {
      const bal = S.balanceOf(c.id);
      if (bal < -1) {
        const owed = -bal;
        add({
          id: "card-" + c.id,
          tone: owed > st.planned * 0.3 ? "bad" : "warn",
          icon: iconFor.card,
          title: `${c.name} carries ${S.fmt(owed)}`,
          body:
            owed > st.planned * 0.3
              ? "That's over 30% of a month's income. Pay this before adding new card spending — interest is the most expensive habit in a budget."
              : "Clear it in full on the due date. A card is a payment method, not extra income.",
          action: { label: "Transfer a payment", do: "transfer" },
        });
      }
    });

    /* --- bills --- */
    const bills = S.upcomingBills(7);
    if (bills.length) {
      const total = bills.reduce((s, b) => s + Number(b.amount || 0), 0);
      const overdue = bills.filter((b) => b.status === "overdue");
      add({
        id: "bills",
        tone: overdue.length ? "bad" : "warn",
        icon: iconFor.bills,
        title: overdue.length
          ? `${overdue.length} bill${overdue.length === 1 ? "" : "s"} past due`
          : `${S.fmt(total)} in bills in the next 7 days`,
        body: `${bills.map((b) => b.name).slice(0, 3).join(", ")}${bills.length > 3 ? " and more" : ""}. Liquid balance across your spending accounts: ${S.fmt(liquidCash())}.`,
        action: { label: "Review bills", do: "nav", view: "plan" },
      });
    }

    /* --- emergency buffer --- */
    const efGoal =
      S.state.goals.find((g) => /emergency|buffer|rainy/i.test(g.name)) ||
      S.state.goals.find((g) => g.categoryId === "emergency");
    const monthlyNeeds = Math.max(st.targetNeeds, 1);
    if (efGoal) {
      const saved = Number(efGoal.saved) || 0;
      const monthsCovered = saved / monthlyNeeds;
      if (monthsCovered < 3) {
        add({
          id: "buffer",
          tone: "tip",
          icon: iconFor.buffer,
          title: `Buffer covers ${monthsCovered.toFixed(1)} months`,
          body: `Three months of essential spending is the usual target. At ${S.fmt(monthlyNeeds)} of needs, that's ${S.fmt(monthlyNeeds * 3)} — you have ${S.fmt(saved)}. Automate a small top-up every payday.`,
          action: { label: "Add to goal", do: "goal-add", id: efGoal.id },
        });
      } else if (monthsCovered < 6) {
        add({
          id: "buffer-ok",
          tone: "good",
          icon: iconFor.buffer,
          title: "Your safety net is real",
          body: `${monthsCovered.toFixed(1)} months of essential spending is covered. Keep it in a separate savings account so it stays boring and untouched.`,
        });
      }
    } else if (st.planned > 0) {
      add({
        id: "buffer-none",
        tone: "tip",
        icon: iconFor.buffer,
        title: "Start a small emergency fund",
        body: `Before extra investing, aim for one month of essentials — about ${S.fmt(monthlyNeeds)}. Name it, keep it separate, and top it up on payday.`,
        action: { label: "Create a goal", do: "goal-new" },
      });
    }

    /* --- surplus move --- */
    if (st.comfort > 0 && st.daysLeft <= 10 && st.income > 0) {
      add({
        id: "surplus",
        tone: "good",
        icon: iconFor.surplus,
        title: `${S.fmt(st.comfort)} is still uncommitted`,
        body: `You have ${st.daysLeft} day${st.daysLeft === 1 ? "" : "s"} left. Moving ${S.fmt(st.comfort)} to savings now means the rest of the month can't absorb it.`,
        action: { label: "Move it now", do: "transfer" },
      });
    }

    /* --- payday timing --- */
    const payDay = Number(S.state.profile.payDay) || 1;
    const today = Number(S.todayISO().slice(8, 10));
    const dim = S.daysInMonth(S.thisMonth());
    const daysToPayday = payDay >= today ? payDay - today : dim - today + payDay;
    if (daysToPayday <= 3 && daysToPayday >= 0 && st.planned > 0) {
      add({
        id: "payday",
        tone: "tip",
        icon: iconFor.payday,
        title: "Payday is close — decide before it lands",
        body: `When ${S.fmt(st.planned)} arrives, send ${S.fmt(st.targetSavings)} to savings the same day, then pay rent. Spending what's left is a lot easier than saving what's left.`,
        action: { label: "Plan the split", do: "nav", view: "plan" },
      });
    }

    /* --- wants timing pattern --- */
    const pattern = wantsWeekPattern();
    if (pattern && pattern.share > 0.42 && pattern.peak === 0) {
      add({
        id: "timing",
        tone: "tip",
        icon: iconFor.timing,
        title: "Your wants cluster right after payday",
        body: `${S.pct(pattern.share * 100, 0)} of recent wants spending happens in the first week of the month. Try a 72-hour pause on any want over ${S.fmt(S.state.rules.bigPurchase)} in that week — the urge usually fades.`,
      });
    }

    /* --- no-spend days --- */
    if (mk === S.thisMonth()) {
      const daysWithSpend = new Set(
        st.txs.filter((t) => t.type === "expense" && S.catGroup(t.categoryId) !== "savings").map((t) => t.date)
      );
      const dayNow = Number(S.todayISO().slice(8, 10));
      const noSpend = Math.max(0, dayNow - daysWithSpend.size);
      if (noSpend >= 4) {
        add({
          id: "no-spend",
          tone: "good",
          icon: iconFor.noSpend,
          title: `${noSpend} no-spend days this month`,
          body: "That's the quiet kind of progress. Notice what you did instead — a walk, home coffee, a library book — and repeat it.",
        });
      }
    }

    /* --- goal progress --- */
    const goals = S.state.goals
      .map((g) => ({ ...g, progress: S.goalProgress(g) }))
      .filter((g) => g.progress.pct >= 50 && g.progress.pct < 100)
      .sort((a, b) => b.progress.pct - a.progress.pct);
    if (goals.length) {
      const g = goals[0];
      add({
        id: "goal-progress",
        tone: "good",
        icon: iconFor.goal,
        title: `${g.name} is ${S.pct(g.progress.pct, 0)} funded`,
        body: `${S.fmt(g.saved)} of ${S.fmt(g.target)}. ${S.fmt(g.progress.remaining)} to go — about ${S.fmt(Math.ceil((g.progress.remaining / Math.max(1, st.targetSavings)) * 10) / 10)} months at your current savings pace.`,
      });
    }

    return out
      .sort((a, b) => (toneRank[a.tone] ?? 9) - (toneRank[b.tone] ?? 9))
      .slice(0, 8);
  }

  function weeklyFocus() {
    const st = S.monthStats();
    if (!S.state.accounts.length) {
      return {
        title: "Start with one account",
        body: "Add where your money lives. One bank account and your cash is enough to begin.",
        action: { label: "Add account", do: "acct-new" },
      };
    }
    if (!S.state.transactions.length) {
      return {
        title: "Log today's spending",
        body: "Three entries are enough to make this useful. Precision can come later.",
        action: { label: "Add expense", do: "tx-new" },
      };
    }
    if (st.targetWants > 0 && st.wants > st.targetWants * 0.8 && st.elapsed < 0.8) {
      return {
        title: "Pause wants for 72 hours",
        body: `You're near your wants limit early in the month. Anything non-essential over ${S.fmt(S.state.rules.bigPurchase)} waits three days.`,
        action: { label: "Check a purchase", do: "afford" },
      };
    }
    if (st.comfort > 0) {
      return {
        title: `Keep ${S.fmt(st.comfort)} unspent`,
        body: `${S.fmt(st.dailyAllowance)} a day keeps you inside the plan for the ${st.daysLeft} days left.`,
        action: { label: "See the breakdown", do: "nav", view: "plan" },
      };
    }
    return {
      title: "Needs only until payday",
      body: "The plan is used up, and that's information — not failure. Cover essentials, pause wants, and reset on payday.",
      action: { label: "Adjust the plan", do: "nav", view: "plan" },
    };
  }

  function afford(amount, { group = "wants", essential = false } = {}) {
    const value = Math.max(0, Number(amount) || 0);
    const st = S.monthStats();
    const income = st.incomeBasis || S.planIncome();
    const comfort = st.comfort;
    const daily = st.dailyAllowance;
    const savingsTarget = st.targetSavings;
    const hours = hoursOfWork(value);
    const workShare = income > 0 ? (value / income) * 100 : 0;
    const daysOfAllowance = daily > 0 ? value / daily : null;

    let level = "good";
    let headline = "Yes — comfortably";
    let body = "";

    if (value <= 0) {
      return { level: "warn", headline: "Enter an amount", body: "", facts: [], tips: [] };
    }

    if (comfort <= 0) {
      level = "bad";
      headline = "Not this month";
      body = "Your plan is already fully committed. This would have to come from savings or next month's money.";
    } else if (essential && value <= comfort + savingsTarget * 0.4) {
      level = "good";
      headline = "Yes — it's a need";
      body = "Essentials come first. Just record it so the plan adjusts honestly.";
    } else if (value <= comfort * 0.35) {
      level = "good";
      headline = "Yes — comfortably";
      body = `This leaves ${S.fmt(comfort - value)} of breathing room for the rest of the month.`;
    } else if (value <= comfort) {
      level = "warn";
      headline = "Yes, but it's a big slice";
      body = `It uses ${S.pct((value / comfort) * 100, 0)} of what's still free this month. Fine if it matters — but something else won't fit.`;
    } else if (value <= comfort + savingsTarget * 0.35) {
      level = "warn";
      headline = "Only by borrowing from savings";
      body = `You'd need ${S.fmt(value - comfort)} from the ${S.fmt(savingsTarget)} set aside for future you.`;
    } else {
      level = "bad";
      headline = "Not without breaking the plan";
      body = `You're ${S.fmt(value - comfort)} short of what's free this month. Wait, split it, or cut something else first.`;
    }

    const facts = [
      { k: "Free this month", v: S.fmt(Math.max(0, comfort)) },
      { k: "Daily allowance", v: S.fmt(daily) },
      { k: "Share of income", v: S.pct(workShare, 1) },
    ];
    if (hours !== null) facts.push({ k: "Work time", v: `${hours.toFixed(1)} hrs` });

    const tips = [];
    if (group === "wants" && !essential) {
      if (value >= (S.state.rules.bigPurchase || 3000)) {
        tips.push(
          `Wait ${S.state.rules.waitHours || 24} hours. If you still want it tomorrow, it's probably a real want — not a mood.`
        );
      }
      if (daysOfAllowance && daysOfAllowance > 1.5) {
        tips.push(`That's ${daysOfAllowance.toFixed(1)} days of your fun allowance in one purchase.`);
      }
      if (value > savingsTarget && savingsTarget > 0) {
        tips.push(`It costs more than a month of savings (${S.fmt(savingsTarget)}). Ask what it replaces.`);
      }
    }
    if (value > comfort && st.daysLeft > 5) {
      const perDay = (value - comfort) / st.daysLeft;
      tips.push(`Trimming ${S.fmt(perDay)} a day for ${st.daysLeft} days would make room.`);
    }
    if (hours !== null && hours >= 3) {
      tips.push(`At your income, this is about ${hours.toFixed(1)} hours of work.`);
    }

    return { level, headline, body, facts, tips, value, comfort, after: S.round2(comfort - value) };
  }

  const lessons = [
    {
      id: "pay-yourself-first",
      title: "Pay yourself first",
      kicker: "The single habit that changes everything",
      points: [
        "Savings is not what's left after spending. It's a bill you pay at the start of the month.",
        "Move the amount on payday, automatically if your bank allows it. Remove the decision point.",
        "Keep savings in a separate account so it isn't one tap away from a food-delivery order.",
      ],
      practice: "On your next payday, transfer your savings target before paying anything else. Then live on the rest without guilt.",
    },
    {
      id: "fifty-thirty-twenty",
      title: "The 50 / 30 / 20 frame",
      kicker: "A starting point, not a law",
      points: [
        "50% of take-home income to needs: rent, food, transport, utilities, minimum loan payments.",
        "30% to wants: dining, shopping, travel, subscriptions — the things that make life enjoyable.",
        "20% to savings and debt above the minimums.",
        "If rent is 45% of income, the split will feel impossible. Adjust the percentages to your city and stage of life — just keep savings above zero.",
      ],
      practice: "Set your own split in Plan, then check whether this month follows it. Awareness comes before control.",
    },
    {
      id: "needs-wants",
      title: "Needs vs wants, labelled honestly",
      kicker: "The gap between them is where progress hides",
      points: [
        "A need keeps you housed, fed, healthy, employed, and able to get around.",
        "A want adds comfort, status, or pleasure. Both are allowed — but only one gets an unlimited budget.",
        "Rent can be a want too: the extra cost of a nicer flat is a want hiding inside a need.",
        "When you log an entry, label it truthfully. Flattering labels only fool the dashboard.",
      ],
      practice: "Open this month's statement and pick one 'need' that's partly a want. Decide if you'd choose it again.",
    },
    {
      id: "buffer",
      title: "Build a boring buffer",
      kicker: "Before investing, before upgrades",
      points: [
        "Aim for one month of essential spending first, then three, then six.",
        "The buffer's job is to stop a bad week from becoming a credit-card balance.",
        "Keep it in a separate savings account or liquid fund. Not in stocks, not in your spending account.",
        "Replenish it after using it, before adding new goals.",
      ],
      practice: "Create an Emergency fund goal and set a small automatic top-up. Even ₹500 a week counts.",
    },
    {
      id: "twenty-four-hours",
      title: "The 24-hour rule (and when to spend)",
      kicker: "Timing is a spending skill",
      points: [
        "Needs: buy when they're due. Delaying rent or medicine doesn't save money.",
        "Planned wants: buy after bills are paid and savings moved — the order matters more than the date.",
        "Big unplanned wants: wait 24 hours, ideally 72. If the want survives a boring day, it's likely real.",
        "Avoid shopping right after payday, late at night, or while emotionally low. Those are peak impulse windows.",
      ],
      practice: "Use the affordability check in Coach before any want over your big-purchase limit. Let the wait decide for you.",
    },
    {
      id: "sinking-funds",
      title: "Sinking funds for known costs",
      kicker: "Stop being surprised by predictable things",
      points: [
        "Insurance renewals, festivals, school fees, travel, device repairs — these are not emergencies. They're dates.",
        "Divide the expected cost by the months until it's due and set that aside monthly.",
        "A sinking fund turns a ₹30,000 shock into a ₹2,500 line item.",
      ],
      practice: "Pick one cost due in the next six months. Create a goal for it and divide the amount by the months left.",
    },
    {
      id: "leaks",
      title: "Find the quiet leaks",
      kicker: "Small, frequent, automatic",
      points: [
        "Subscriptions renew without a decision. List them, price them for a year, and cancel one.",
        "Delivery fees, cabs for short distances, and impulse coffee are small alone and large annually.",
        "Do a 10-minute statement review every Sunday. Not to judge — to notice.",
        "Cap the leak instead of banning it. A planned treat is cheaper than a broken rule.",
      ],
      practice: "Open this month's statement, filter subscriptions, and cancel the one you'd not buy again today.",
    },
    {
      id: "debt",
      title: "Handle expensive debt first",
      kicker: "Interest is a reverse investment",
      points: [
        "Pay the minimum on everything, then attack the highest interest rate with everything spare. That's the avalanche.",
        "The snowball — smallest balance first — costs a little more but wins on motivation. Either works if you finish.",
        "Never invest for 12% while carrying a 36% credit card. Clearing that debt is a guaranteed return.",
        "Once a card is cleared, keep it for convenience but pay the full statement every month.",
      ],
      practice: "Add any card or loan with its real balance, and check the credit-card insight on your Coach page.",
    },
    {
      id: "automate",
      title: "Automate the good decisions",
      kicker: "Willpower is a terrible monthly subscription",
      points: [
        "Set automatic transfers for savings and investments on payday.",
        "Set bill reminders or auto-pay for fixed bills to avoid late fees.",
        "Review automation quarterly — not monthly. Fewer decisions, less fatigue.",
      ],
      practice: "Schedule one transfer for the day after your next payday. Small and automatic beats big and occasional.",
    },
    {
      id: "when-to-save",
      title: "When to spend, when to save",
      kicker: "A simple order of operations",
      points: [
        "1. Cover this month's needs. 2. Move the savings target. 3. Pay expensive debt above minimums. 4. Fund goals. 5. Spend on wants without guilt.",
        "Spend freely on what you've already planned for. The plan is what makes spontaneity affordable.",
        "Save more when income rises, before lifestyle does. Redirect at least half of every raise.",
        "In a tight month, protect needs and the buffer — pause wants and extra investing, in that order.",
      ],
      practice: "Before your next purchase, ask which step it comes from. If it's step 5, enjoy it. If it's step 2's money, wait.",
    },
  ];

  return { insights, weeklyFocus, afford, lessons, hoursOfWork, liquidCash };
})();

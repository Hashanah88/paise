/* ==========================================================================
   Paisa — account gateway
   Decides at boot whether the app runs against the server (signed in) or
   purely on this device. Never blocks the local-only experience.
   ========================================================================== */

const AuthGate = (() => {
  let root = null;
  let mode = "local";
  let resolveReady = null;
  let currentUser = null;
  let serverAvailable = null;

  const el = (tag, className, html) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (html != null) node.innerHTML = html;
    return node;
  };

  const escapeHTML = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- markup ---------- */

  function render(tab = "signin") {
    if (!root) return;
    const isSignup = tab === "signup";

    root.innerHTML = `
      <div class="gate-card">
        <div class="gate-brand">
          <span class="brand-mark">P</span>
          <div>
            <div class="gate-name">Paisa</div>
            <div class="gate-tag">Spend with intention</div>
          </div>
        </div>

        <h1 class="gate-title">${isSignup ? "Create your account" : "Welcome back"}</h1>
        <p class="gate-sub">${
          isSignup
            ? "Your accounts and statements sync across your devices."
            : "Sign in to pick up where you left off on any device."
        }</p>

        <div class="gate-tabs" role="tablist">
          <button type="button" class="gate-tab ${isSignup ? "" : "on"}" data-gate-tab="signin" role="tab" aria-selected="${!isSignup}">Sign in</button>
          <button type="button" class="gate-tab ${isSignup ? "on" : ""}" data-gate-tab="signup" role="tab" aria-selected="${isSignup}">Create account</button>
        </div>

        <form class="gate-form" data-gate-form novalidate>
          ${
            isSignup
              ? `<div class="gate-field"><label for="gateName">Name</label>
                   <input id="gateName" name="name" type="text" autocomplete="name" maxlength="80" placeholder="What should we call you?" />
                 </div>`
              : ""
          }
          <div class="gate-field"><label for="gateEmail">Email</label>
            <input id="gateEmail" name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com" />
          </div>
          <div class="gate-field"><label for="gatePassword">Password</label>
            <div class="pw-field">
              <input id="gatePassword" name="password" type="password" autocomplete="${
                isSignup ? "new-password" : "current-password"
              }" required minlength="8" placeholder="${isSignup ? "At least 8 characters" : "Your password"}" />
              ${UI.passwordToggle()}
            </div>
          </div>

          <p class="gate-error" data-gate-error role="alert" hidden></p>

          <button class="btn btn-primary gate-submit" type="submit">${isSignup ? "Create account" : "Sign in"}</button>
        </form>

        <div class="gate-divider"><span>or</span></div>

        <button class="btn gate-local" type="button" data-gate-local>Continue on this device</button>
        <p class="gate-note">Local mode keeps everything in this browser. You can sign in later and bring your data with you.</p>
      </div>
    `;

    root.querySelectorAll("[data-gate-tab]").forEach((btn) => {
      btn.addEventListener("click", () => render(btn.getAttribute("data-gate-tab")));
    });

    root.querySelector("[data-gate-local]").addEventListener("click", () => {
      mode = "local";
      hide();
      finish("local");
    });

    const form = root.querySelector("[data-gate-form]");
    form.addEventListener("submit", (e) => {
      e.preventDefault();      submit(form, isSignup);
    });

    const first = root.querySelector("input[name=email]");
    if (first) setTimeout(() => first.focus(), 60);
  }

  function showError(message) {
    const box = root && root.querySelector("[data-gate-error]");
    if (!box) return;
    box.textContent = message;
    box.hidden = !message;
  }

  async function submit(form, isSignup) {
    const submitBtn = form.querySelector(".gate-submit");
    const fd = new FormData(form);
    const email = String(fd.get("email") || "").trim();
    const password = String(fd.get("password") || "");
    const name = String(fd.get("name") || "").trim();

    if (!email || !password) return showError("Enter your email and password.");
    if (isSignup && password.length < 8) return showError("Use at least 8 characters for your password.");

    submitBtn.disabled = true;
    const label = submitBtn.textContent;
    submitBtn.textContent = isSignup ? "Creating…" : "Signing in…";
    showError("");

    try {
      if (isSignup) {
        const result = await Api.authSignUp({ email, password, name });
        if (!result.session) {
          showError("Account created. Please check your email and confirm your address, then sign in here.");
          return;
        }
      } else {
        await Api.authSignIn({ email, password });
      }
      await enterCloud();
    } catch (err) {
      showError(err && err.message ? err.message : "Could not sign in. Try again.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = label;
    }
  }

  /* ---------- entering cloud mode ---------- */

  function applyServerTheme(state) {
    const theme = state && state.theme;
    if ((theme === "dark" || theme === "light") && Store.getTheme() !== theme) {
      Store.setTheme(theme);
    }
  }

  async function enterCloud() {
    const me = await Api.get("api/auth/me");
    currentUser = me.data.user;

    const stateRes = await Api.get("api/state");
    const server = stateRes.data;

    // Import local-only records on the first cloud sign-in. Never discard
    // local data if the upload fails; keep the gate visible and let the user retry.
    const local = Store.state;
    const defaultCategories = new Set([
      "rent","groceries","utilities","transport","health","insurance","education","loans",
      "dining","shopping","entertainment","subscriptions","travel","personal","gifts",
      "fitness","emergency","invest","retirement","salary","freelance","interest","other-income"
    ]);
    const serverEmpty =
      !server.accounts.length && !server.transactions.length && !server.bills.length && !server.goals.length &&
      server.categories.every((c) => defaultCategories.has(c.id) && c.budget == null) &&
      !server.onboarded &&
      !(server.profile && (server.profile.name || server.profile.income ||
        server.profile.payDay !== 1 || server.profile.currency !== "INR" || server.profile.locale !== "en-IN" ||
        server.profile.split.needs !== 50 || server.profile.split.wants !== 30 || server.profile.split.savings !== 20)) &&
      !(server.rules && (server.rules.waitHours !== 24 || server.rules.bigPurchase !== 3000 || server.rules.treat !== 300)) &&
      server.theme !== "dark";
    const localHasData =
      local.accounts.length || local.transactions.length || local.bills.length || local.goals.length ||
      local.onboarded || !!(local.profile && (local.profile.name || local.profile.income ||
        local.profile.payDay !== 1 || local.profile.currency !== "INR" || local.profile.locale !== "en-IN" ||
        local.profile.split.needs !== 50 || local.profile.split.wants !== 30 || local.profile.split.savings !== 20)) ||
      !!(local.rules && (local.rules.waitHours !== 24 || local.rules.bigPurchase !== 3000 || local.rules.treat !== 300)) ||
      local.categories.some((c) => c.budget != null || !defaultCategories.has(c.id));

    if (serverEmpty && localHasData) {
      const imported = await Api.post("api/import", { data: local });
      Cloud.adopt(imported.data.state, imported.data.rev);
      applyServerTheme(imported.data.state);
    } else {
      Cloud.adopt(server, server.rev);
      applyServerTheme(server);
    }

    mode = "cloud";
    hide();
    finish("cloud");
  }

  /* ---------- lifecycle ---------- */

  function hide() {
    if (!root) return;
    root.hidden = true;
    root.innerHTML = "";
    document.body.classList.remove("gate-open");
  }

  function show() {
    if (!root) root = document.getElementById("authGate");
    if (!root) return;
    root.hidden = false;
    document.body.classList.add("gate-open");
    if (!root.querySelector(".gate-card")) render("signin");
  }

  function finish(result) {
    const fn = resolveReady;
    resolveReady = null;
    if (fn) fn(result);
  }

  /** Did this browser ever complete a cloud session? Cloud.stop clears the key. */
  function hadCloudSession() {
    try {
      return !!localStorage.getItem("paisa.rev.v1");
    } catch (e) {
      return false;
    }
  }

  function bootOfflineCloud() {
    // Edits queue locally and upload when the connection returns.
    mode = "cloud";
    hide();
    finish("cloud");
  }

  /**
   * Decide the mode. Resolves with "cloud" or "local" once the app should boot.
   * Shows the gate and waits when a server exists but there is no session.
   */
  function start() {
    root = document.getElementById("authGate");
    if (!root) return Promise.resolve("local");

    return new Promise((resolve) => {
      resolveReady = resolve;

      const proceed = async () => {
        if (!window.PaisaSupabase) {
          serverAvailable = false;
          mode = "local";
          hide();
          finish("local");
          return;
        }

        serverAvailable = true;
        try {
          const { data, error } = await window.PaisaSupabase.auth.getSession();
          if (error) throw error;
          if (data && data.session) {
            try {
              await enterCloud();
            } catch (err) {
              // A persisted Supabase session remains usable offline; queued
              // edits will sync when connectivity returns.
              if (hadCloudSession() || (err && (err.offline || !err.status))) {
                currentUser = data.session.user;
                return bootOfflineCloud();
              }
              show();
              render("signin");
              showError(err.message || "Could not load your cloud data.");
            }
            return;
          }
          show();
          render("signin");
        } catch (err) {
          console.warn("Paisa: Supabase session check failed", err);
          mode = "local";
          hide();
          finish("local");
        }
      };

      proceed();
    });
  }

  async function signOut() {
    // Try once more to upload anything still queued before this device is
    // cleared. Offline, the queue cannot survive anyway.
    try {
      if (Cloud.active) await Cloud.syncNow();
    } catch (e) {
      /* offline */
    }
    try {
      await Api.post("api/auth/logout");
    } catch (e) {
      /* offline: still clear locally */
    }
    Cloud.stop();
    currentUser = null;
    mode = "local";
    Store.reset({ keepTheme: true });
    location.hash = "#/home";
    location.reload();
  }

  return {
    start,
    signOut,
    show,
    get user() {
      return currentUser;
    },
    get mode() {
      return mode;
    },
    get serverAvailable() {
      return serverAvailable;
    },
  };
})();

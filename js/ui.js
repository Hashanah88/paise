/* ==========================================================================
   Paisa — UI toolkit: icons, sheets, forms, charts, toasts
   ========================================================================== */

const UI = (() => {
  const S = Store;

  const ICONS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2Z"/>',
    wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H3"/><circle cx="16" cy="14" r="1.5"/>',
    receipt: '<path d="M5 2v20l2.5-1.5L10 22l2-1.5L14 22l2.5-1.5L19 22V2l-2.5 1.5L14 2l-2 1.5L10 2 7.5 3.5Z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/>',
    bank: '<path d="m3 10 9-6 9 6"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8"/><path d="M3 21h18"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    piggy: '<path d="M19 10c0-2.8-2.7-5-6-5S7 7.2 7 10c0 1.2.5 2.2 1.3 3L8 18h3l.6-1.5h2.8L15 18h3l-.3-3.2A5 5 0 0 0 19 10Z"/><path d="M16 9.5h.01"/><path d="M3 12c0 1.7 1.3 3 3 3"/>',
    repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M17 7h4v4"/>',
    tag: '<path d="M20.6 13.4 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7" cy="7" r="1.5"/>',
    coffee: '<path d="M17 8h1a3 3 0 0 1 0 6h-1"/><path d="M3 8h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Z"/><path d="M6 2v2M10 2v2M14 2v2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
    bolt: '<path d="M13 2 3 14h7l-1 8 10-12h-7Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.8 5.1-6"/>',
    flag: '<path d="M4 22V4"/><path d="M4 4c5-3 8 3 13 0v9c-5 3-8-3-13 0"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
    print: '<path d="M6 9V2h12v7"/><rect x="6" y="14" width="12" height="8"/><path d="M6 18H4a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
    alert: '<path d="M12 3 2 21h20Z"/><path d="M12 9v5M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    transfer: '<path d="M4 7h13m0 0-3-3m3 3-3 3"/><path d="M20 17H7m0 0 3 3m-3-3 3-3"/>',
    sparkles: '<path d="m12 3 1.7 4.6L18 9.3l-4.3 1.7L12 15.6l-1.7-4.6L6 9.3l4.3-1.7Z"/><path d="M19 15l.6 1.7 1.7.6-1.7.6L19 20l-.6-1.7-1.7-.6 1.7-.6Z"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M2 13h20"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    "eye-off": '<path d="M9.9 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.9"/><path d="M6.3 6.5A17 17 0 0 0 2 12s3.6 7 10 7a9.9 9.9 0 0 0 4-.8"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="m2 2 20 20"/>',
  };

  function icon(name, cls = "") {
    const p = ICONS[name] || ICONS.info;
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }

  /* ---------- password visibility ---------- */

  /** The eye button that sits inside a .pw-field wrapper. */
  function passwordToggle() {
    return `<button type="button" class="pw-toggle" data-pw-toggle aria-label="Show password" aria-pressed="false" title="Show password">${icon("eye")}</button>`;
  }

  /** Flip an input between password and text, keeping the label honest. */
  function togglePassword(btn) {
    const wrap = btn.closest(".pw-field");
    const input = wrap && wrap.querySelector("input");
    if (!input) return;

    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.setAttribute("aria-pressed", show ? "true" : "false");
    const label = show ? "Hide password" : "Show password";
    btn.setAttribute("aria-label", label);
    btn.setAttribute("title", label);
    btn.innerHTML = icon(show ? "eye-off" : "eye");
  }

  function hydrateIcons(root = document) {
    root.querySelectorAll("[data-icon]").forEach((el) => {
      el.innerHTML = icon(el.getAttribute("data-icon"));
    });
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* ---------- toast ---------- */

  let toastTimer = null;
  function toast(message) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
  }

  /* ---------- modal ---------- */

  const openModals = [];

  function openModal({ title, subtitle = "", body = "", wide = false, onMount = null, footer = "" }) {
    const root = document.getElementById("modal-root");
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="sheet ${wide ? "wide" : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="sheet-head">
          <div>
            <div class="sheet-title">${esc(title)}</div>
            ${subtitle ? `<div class="sheet-sub">${esc(subtitle)}</div>` : ""}
          </div>
          <button class="sheet-close" type="button" data-close aria-label="Close">${icon("close")}</button>
        </div>
        <div class="sheet-content">${body}</div>
        ${footer ? `<div class="sheet-footer">${footer}</div>` : ""}
      </div>`;
    root.appendChild(backdrop);
    document.body.classList.add("modal-open");

    const close = () => {
      const i = openModals.findIndex((m) => m.el === backdrop);
      if (i >= 0) openModals.splice(i, 1);
      backdrop.remove();
      if (!openModals.length) document.body.classList.remove("modal-open");
      document.removeEventListener("keydown", onKey);
    };
    openModals.push({ el: backdrop, close });

    const onKey = (e) => {
      if (e.key === "Escape") {
        if (openModals.length && openModals[openModals.length - 1].el === backdrop) {
          e.preventDefault();
          close();
        }
      }
      if (e.key === "Tab") {
        const focusables = backdrop.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", close));

    if (onMount) onMount(backdrop, close);
    setTimeout(() => {
      const first = backdrop.querySelector("input:not([type=hidden]), select, textarea, button.btn-primary");
      if (first) first.focus({ preventScroll: true });
    }, 60);

    return { el: backdrop, close };
  }

  function closeModals() {
    openModals.slice().reverse().forEach((m) => {
      try { m.close(); } catch (e) {}
    });
    document.body.classList.remove("modal-open");
  }

  function confirm({ title, message, confirmLabel = "Delete", cancelLabel = "Cancel", danger = true, onConfirm }) {
    const { close } = openModal({
      title,
      body: `<p class="confirm-body">${message}</p>
        <div class="form-actions" style="margin-top:18px">
          <button class="btn btn-ghost" type="button" data-cancel>${esc(cancelLabel)}</button>
          <button class="btn ${danger ? "btn-danger" : "btn-primary"}" type="button" data-ok>${esc(confirmLabel)}</button>
        </div>`,
      onMount(el, close) {
        el.querySelector("[data-cancel]").addEventListener("click", close);
        el.querySelector("[data-ok]").addEventListener("click", () => {
          close();
          if (onConfirm) onConfirm();
        });
      },
    });
    return close;
  }

  /* ---------- form builder ---------- */

  function optionHTML(opt, selected) {
    return `<option value="${esc(opt.value)}" ${String(opt.value) === String(selected) ? "selected" : ""}>${esc(opt.label)}</option>`;
  }

  function fieldHTML(f, values) {
    const val = values[f.name] !== undefined ? values[f.name] : f.value !== undefined ? f.value : "";
    const span = f.span === 2 ? " span-2" : "";
    const req = f.required ? "required" : "";
    const hint = f.hint ? `<span class="hint">${esc(f.hint)}</span>` : "";
    const common = `id="f_${esc(f.name)}" name="${esc(f.name)}" ${req}`;

    if (f.type === "select") {
      let opts = "";
      if (f.groups) {
        f.groups.forEach((g) => {
          opts += `<optgroup label="${esc(g.label)}">${g.options.map((o) => optionHTML(o, val)).join("")}</optgroup>`;
        });
      } else {
        opts = (f.options || []).map((o) => optionHTML(o, val)).join("");
      }
      return `<div class="field${span}"><label for="f_${esc(f.name)}">${esc(f.label)}</label>
        <select class="select" ${common}>${opts}</select>${hint}</div>`;
    }
    if (f.type === "textarea") {
      return `<div class="field${span}"><label for="f_${esc(f.name)}">${esc(f.label)}</label>
        <textarea class="textarea" ${common} placeholder="${esc(f.placeholder || "")}">${esc(val)}</textarea>${hint}</div>`;
    }
    if (f.type === "checkbox") {
      return `<div class="field${span}"><label class="check"><input type="checkbox" ${common} ${val ? "checked" : ""}/> ${esc(f.label)}</label>${hint}</div>`;
    }
    if (f.type === "emoji") {
      return `<div class="field${span}"><label for="f_${esc(f.name)}">${esc(f.label)}</label>
        <input class="input" ${common} value="${esc(val)}" placeholder="${esc(f.placeholder || "🛟")}" maxlength="4" />${hint}</div>`;
    }
    if (f.type === "password") {
      return `<div class="field${span}"><label for="f_${esc(f.name)}">${esc(f.label)}</label>
        <div class="pw-field"><input class="input" type="password" ${common}
          value="${esc(val)}" placeholder="${esc(f.placeholder || "")}"
          autocomplete="${esc(f.autocomplete || "current-password")}" />${passwordToggle()}</div>${hint}</div>`;
    }
    const step = f.step ? `step="${esc(f.step)}"` : "";
    const min = f.min !== undefined ? `min="${esc(f.min)}"` : "";
    const max = f.max !== undefined ? `max="${esc(f.max)}"` : "";
    const prefix = f.prefix
      ? `<span class="prefix">${esc(f.prefix)}</span>`
      : "";
    return `<div class="field${span}"><label for="f_${esc(f.name)}">${esc(f.label)}</label>
      <div class="${f.prefix ? "input-group" : ""}">${prefix}<input class="input" type="${esc(f.type || "text")}" ${common}
        value="${esc(val)}" placeholder="${esc(f.placeholder || "")}" ${step} ${min} ${max}
        ${f.type === "number" ? 'inputmode="decimal"' : ""} />${f.prefix ? "" : ""}</div>${hint}</div>`;
  }

  function formModal({ title, subtitle = "", fields = [], submitLabel = "Save", submitClass = "btn-primary", values = {}, wide = false, onSubmit, onMount, footer = "", deleteLabel = null, onDelete = null }) {
    const body = `<form class="stack-sm" data-form="generic" novalidate>
        ${fields.map((f) => fieldHTML(f, values)).join("")}
        <div class="form-actions" style="margin-top:6px">
          ${deleteLabel ? `<button class="btn btn-ghost" type="button" data-delete style="margin-right:auto;color:var(--danger)">${esc(deleteLabel)}</button>` : ""}
          ${footer}
          <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
          <button class="btn ${submitClass}" type="submit">${esc(submitLabel)}</button>
        </div>
      </form>`;
    const inst = openModal({
      title,
      subtitle,
      body,
      wide,
      onMount(el, close) {
        const form = el.querySelector("form");
        el.querySelector("[data-cancel]").addEventListener("click", close);
        const del = el.querySelector("[data-delete]");
        if (del && onDelete) {
          del.addEventListener("click", () => {
            close();
            onDelete();
          });
        }
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const vals = {};
          fields.forEach((f) => {
            if (f.type === "checkbox") vals[f.name] = fd.get(f.name) === "on";
            else vals[f.name] = fd.get(f.name);
          });
          if (!form.reportValidity()) return;
          const result = onSubmit ? onSubmit(vals, form, close) : true;
          if (result !== false) close();
        });
        if (onMount) onMount(el, close, form);
      },
    });
    return inst;
  }

  /* ---------- shared option builders ---------- */

  function accountOptions(selected, { includeAll = false } = {}) {
    const opts = S.state.accounts.map((a) => ({
      value: a.id,
      label: `${a.name}${a.last4 ? " ••" + a.last4 : ""} — ${S.fmt(S.balanceOf(a.id))}`,
    }));
    if (includeAll) opts.unshift({ value: "all", label: "All accounts" });
    return { value: selected, options: opts };
  }

  function categoryGroups(selected, group = null) {
    const order = ["needs", "wants", "savings", "income"];
    return order
      .filter((g) => !group || g === group)
      .map((g) => ({
        label: S.GROUPS[g].label,
        options: S.categoriesByGroup(g).map((c) => ({ value: c.id, label: `${c.icon}  ${c.name}` })),
      }));
  }

  function categoryOptions(selected, group = null) {
    return S.state.categories
      .filter((c) => !group || c.group === group)
      .map((c) => ({ value: c.id, label: `${c.icon}  ${c.name}` }));
  }

  /* ---------- charts ---------- */

  function donut(segments, centerA, centerB) {
    const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
    const r = 62;
    const c = 2 * Math.PI * r;
    let offset = 0;
    const arcs = segments
      .filter((s) => s.value > 0)
      .map((s) => {
        const len = total > 0 ? (s.value / total) * c : 0;
        const visible = Math.max(0, len - 2.5);
        const arc = `<circle cx="80" cy="80" r="${r}" stroke="${s.color}" stroke-width="15" stroke-linecap="round"
          stroke-dasharray="${visible} ${c - visible}" stroke-dashoffset="${-offset}"></circle>`;
        offset += len;
        return arc;
      })
      .join("");
    return `<div class="donut">
      <svg viewBox="0 0 160 160" role="img" aria-label="${esc(centerB)}">
        <circle cx="80" cy="80" r="${r}" stroke="var(--surface-3)" stroke-width="15"></circle>
        ${arcs}
      </svg>
      <div class="center"><div class="a">${centerA}</div><div class="b">${esc(centerB)}</div></div>
    </div>`;
  }

  function ring(pct, size = 46, stroke = 4, color = "var(--savings)") {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const value = Math.max(0, Math.min(100, pct));
    return `<div class="goal-ring" style="width:${size}px;height:${size}px">
      <svg viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--surface-3)" stroke-width="${stroke}"></circle>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}"
          stroke-linecap="round" stroke-dasharray="${(value / 100) * c} ${c}"></circle>
      </svg>
    </div>`;
  }

  function meter(pct, group = "", over = false) {
    const width = Math.max(0, Math.min(100, pct));
    return `<div class="meter ${group} ${over ? "over" : ""}" role="progressbar" aria-valuenow="${Math.round(width)}" aria-valuemin="0" aria-valuemax="100">
      <span style="width:${width}%"></span></div>`;
  }

  function trendBars(data) {
    const max = Math.max(1, ...data.map((d) => Math.max(d.income, d.spend)));
    return `<div class="bars">
      ${data
        .map((d) => {
          const ih = Math.max(2, Math.round((d.income / max) * 100));
          const sh = Math.max(2, Math.round((d.spend / max) * 100));
          const label = d.month.slice(5) === "01" ? d.month.slice(0, 4) : S.monthName(d.month, "short").slice(0, 3);
          return `<div class="bar-col" title="${esc(S.monthName(d.month))}: in ${S.fmt(d.income)}, out ${S.fmt(d.spend)}">
            <div class="bar-pair">
              <div class="bar income" style="height:${ih}%"></div>
              <div class="bar spend" style="height:${sh}%"></div>
            </div>
            <div class="bar-label">${esc(label)}</div>
          </div>`;
        })
        .join("")}
    </div>`;
  }

  function empty({ emoji = "🪴", title, text = "", actionLabel = "", action = "" }) {
    return `<div class="empty">
      <div class="em-ic" aria-hidden="true">${emoji}</div>
      <h3>${esc(title)}</h3>
      ${text ? `<p>${esc(text)}</p>` : ""}
      ${actionLabel ? `<button class="btn btn-primary btn-sm" data-action="${esc(action)}">${esc(actionLabel)}</button>` : ""}
    </div>`;
  }

  /* ---------- transaction sheet ---------- */

  function txTypeTabs(type) {
    const types = [
      ["expense", "Expense"],
      ["income", "Income"],
      ["transfer", "Transfer"],
    ];
    return `<div class="segmented" role="group" aria-label="Entry type">
      ${types
        .map(
          ([value, label]) => `<input type="radio" id="txtype_${value}" name="txType" value="${value}" ${type === value ? "checked" : ""}/>
            <label for="txtype_${value}">${label}</label>`
        )
        .join("")}
    </div>`;
  }

  function txFormBody(type, tx, editing = !!tx) {
    const isEdit = editing;
    const values = tx || { date: S.todayISO(), accountId: S.state.accounts[0] ? S.state.accounts[0].id : "" };
    const symbol = S.currencySymbol();

    let categoryField = "";
    if (type === "expense") {
      const groups = categoryGroups(values.categoryId);
      groups.unshift({ label: "Pick one", options: [{ value: "", label: "Choose a category…" }] });
      categoryField = fieldHTML(
        { name: "categoryId", label: "Category", type: "select", groups, required: true },
        values
      );
    } else if (type === "income") {
      categoryField = fieldHTML(
        {
          name: "categoryId",
          label: "Source",
          type: "select",
          groups: categoryGroups(values.categoryId || "salary", "income"),
          required: true,
        },
        values
      );
    }

    const toField =
      type === "transfer"
        ? fieldHTML(
            {
              name: "toAccountId",
              label: "Move to",
              type: "select",
              options: accountOptions(
                values.toAccountId || (S.state.accounts[1] ? S.state.accounts[1].id : "").toString()
              ).options,
              required: true,
            },
            values
          )
        : "";

    return `<form data-form="tx" class="stack-sm" novalidate>
      ${txTypeTabs(type)}
      <div class="field" style="margin-top:6px">
        <label for="txAmount">Amount</label>
        <div class="input-group">
          <span class="prefix" style="font-size:20px">${esc(symbol)}</span>
          <input class="input amount-input" id="txAmount" name="amount" type="number" inputmode="decimal"
            step="any" min="0.01" value="${values.amount ? esc(values.amount) : ""}" placeholder="0" required style="border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent;box-shadow:none;padding-left:30px" />
        </div>
      </div>
      <div class="form-grid">
        ${fieldHTML(
          {
            name: "accountId",
            label: type === "transfer" ? "Move from" : "Account",
            type: "select",
            options: accountOptions(values.accountId).options,
            required: true,
          },
          values
        )}
        ${toField}
        ${categoryField}
        ${fieldHTML({ name: "date", label: "Date", type: "date", value: S.todayISO(), required: true }, values)}
        ${fieldHTML(
          {
            name: "note",
            label: "Note",
            type: "text",
            placeholder: type === "transfer" ? "e.g. monthly savings move" : "What was this for?",
            span: 2,
          },
          values
        )}
      </div>
      ${type === "expense" ? `<p class="tiny muted" style="margin-top:2px">Needs are essentials. Wants are the enjoyable extras. Label honestly — the coaching depends on it.</p>` : ""}
      <div class="form-actions" style="margin-top:8px">
        ${isEdit ? `<button class="btn btn-ghost" type="button" data-delete style="margin-right:auto;color:var(--danger)">Delete</button>` : ""}
        <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
        <button class="btn btn-primary" type="submit">${isEdit ? "Save changes" : type === "transfer" ? "Move money" : "Add " + type}</button>
      </div>
    </form>`;
  }

  function openTransaction({ type = "expense", tx = null, preset = {} } = {}) {
    let activeType = tx ? tx.type : type;
    const isEdit = !!tx;
    if (!S.state.accounts.length) {
      toast("Add an account first.");
      window.dispatchEvent(new CustomEvent("paisa:add-account"));
      return;
    }
    const title =
      activeType === "transfer" ? (isEdit ? "Edit transfer" : "Move money") : isEdit ? "Edit entry" : "Add entry";

    const inst = openModal({
      title,
      subtitle: isEdit ? "Changes update every balance and statement." : "A few seconds now saves confusion later.",
      body: "",
      wide: true,
      onMount(el, close) {
        const render = () => {
          el.querySelector(".sheet-content").innerHTML = txFormBody(activeType, tx ? { ...tx, ...preset } : { ...preset, type: activeType }, isEdit);
          const head = el.querySelector(".sheet-title");
          if (head)
            head.textContent =
              activeType === "transfer" ? (isEdit ? "Edit transfer" : "Move money") : isEdit ? "Edit entry" : "Add entry";
          el.querySelectorAll('input[name="txType"]').forEach((r) =>
            r.addEventListener("change", (e) => {
              activeType = e.target.value;
              render();
            })
          );
          const form = el.querySelector("form");
          form.addEventListener("submit", (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const amount = Number(fd.get("amount"));
            if (!amount || amount <= 0) {
              toast("Enter an amount greater than zero.");
              form.querySelector("#txAmount").focus();
              return;
            }
            const payload = {
              type: activeType,
              amount,
              accountId: fd.get("accountId"),
              categoryId: fd.get("categoryId") || null,
              toAccountId: fd.get("toAccountId") || null,
              date: fd.get("date") || S.todayISO(),
              note: fd.get("note") || "",
            };
            if (payload.type === "transfer" && payload.accountId === payload.toAccountId) {
              toast("Choose two different accounts.");
              return;
            }
            if (payload.type !== "transfer" && !payload.categoryId) {
              toast("Choose a category so the coaching can use it.");
              return;
            }
            if (isEdit) {
              S.updateTransaction(tx.id, payload);
              toast("Entry updated");
            } else {
              const created = S.addTransaction(payload);
              if (!created) {
                toast("Choose two different accounts.");
                return;
              }
              toast(payload.type === "transfer" ? "Money moved" : "Entry added");
            }
            close();
          });
          const cancel = form.querySelector("[data-cancel]");
          if (cancel) cancel.addEventListener("click", close);
          const del = form.querySelector("[data-delete]");
          if (del) {
            del.addEventListener("click", () => {
              close();
              confirm({
                title: "Delete this entry?",
                message: "This will remove it from all balances and statements. This cannot be undone.",
                confirmLabel: "Delete entry",
                onConfirm: () => {
                  S.deleteTransaction(tx.id);
                  toast("Entry deleted");
                },
              });
            });
          }
        };
        render();
      },
    });
    return inst;
  }

  return {
    icon,
    hydrateIcons,
    esc,
    passwordToggle,
    togglePassword,
    toast,
    openModal,
    closeModals,
    confirm,
    formModal,
    accountOptions,
    categoryOptions,
    categoryGroups,
    donut,
    ring,
    meter,
    trendBars,
    empty,
    openTransaction,
  };
})();

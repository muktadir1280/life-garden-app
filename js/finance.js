import {
  KEY,
  MAX_AMT,
  MAX_ACCOUNTS,
  demoData,
  isDemo,
  removeDemo,
  adapter,
  clean,
  balances,
  totals,
  lastTs,
  addAccount,
  deleteAccount,
  addTx,
  deleteTx,
  adjustBalance,
  CATS,
  KINDS,
  addInvestment,
  updateInvestment,
  deleteInvestment,
  addLiability,
  updateLiability,
  deleteLiability,
  today,
} from "./finance-store.js";

const CUR = "৳"; // if it looks bad on a phone, change to "Tk"
const LOCK_KEY = "plg-finance-lock";
const PREV_KEY = "plg-finance-prev";
const hasPrev = () => {
  try {
    return !!localStorage.getItem(PREV_KEY);
  } catch {
    return false;
  }
};
const ITER = 100000;
const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const PRESETS = [
  { n: "bKash", c: "#e2136e" },
  { n: "Nagad", c: "#f6821f" },
  { n: "Rocket", c: "#8c3494" },
  { n: "DBBL", c: "#006a4e" },
  { n: "Cash in hand", c: "#16a34a" },
];
const SWATCHES = [
  "#e2136e",
  "#f6821f",
  "#8c3494",
  "#006a4e",
  "#16a34a",
  "#0ea5e9",
  "#6366f1",
  "#ef4444",
  "#eab308",
  "#64748b",
];
const EYE = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

let state = null;
let unlocked = false;
let hide = true;
let shown = 10;
let suspendUntil = 0;
let toastT = 0;

// ---------- formatting ----------
const grp = (s) =>
  s.length <= 3
    ? s
    : s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + s.slice(-3);
const fmt = (p) => {
  const a = Math.abs(p),
    tk = Math.floor(a / 100),
    ps = a % 100;
  return (
    (p < 0 ? "−" : "") +
    CUR +
    " " +
    grp(String(tk)) +
    (ps ? "." + String(ps).padStart(2, "0") : "")
  );
};
const plain = (p) =>
  (p / 100)
    .toFixed(2)
    .replace(/\.00$/, "")
    .replace(/(\.\d)0$/, "$1");
const money = (p) => (hide ? CUR + " •••••" : fmt(p));
const dKey = (k) =>
  `${+k.slice(8)} ${MON[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;
const dTs = (ts) => {
  const d = new Date(ts);
  return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;
};

function parseAmt(str, neg) {
  const t = String(str)
    .replace(/[,\s৳]/g, "")
    .replace(/^−/, "-");
  if (!(neg ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/).test(t)) return null;
  const p = Math.round(parseFloat(t) * 100);
  return Math.abs(p) > MAX_AMT ? null : p;
}

const badge = (name, color, logo) =>
  logo
    ? `<span class="fn-badge fn-img"><img src="${logo}" alt=""></span>`
    : `<span class="fn-badge" style="background:${color}">${esc([...String(name).trim()][0]?.toUpperCase() || "?")}</span>`;

function toast(m) {
  const t = $("#fnToast");
  t.textContent = m;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), 2600);
}

// Applies a change and saves. If saving fails, the previous data is restored.
function commit(fn) {
  const snap = JSON.stringify(state);
  try {
    fn();
    adapter.save(state);
    return true;
  } catch (e) {
    state = clean(JSON.parse(snap));
    toast(
      e && /limit/i.test(e.message)
        ? e.message
        : "Could not save. Storage may be full.",
    );
    return false;
  }
}

// ---------- PIN lock ----------
const te = new TextEncoder();
const hex = (buf) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hashPin(pin, saltHex, iter) {
  const salt = Uint8Array.from(
    saltHex.match(/../g).map((h) => parseInt(h, 16)),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    te.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" },
    key,
    256,
  );
  return hex(bits);
}

function readLock() {
  try {
    const o = JSON.parse(localStorage.getItem(LOCK_KEY));
    if (
      o &&
      typeof o.salt === "string" &&
      /^[0-9a-f]{32}$/.test(o.salt) &&
      typeof o.hash === "string" &&
      Number.isInteger(o.iter) &&
      o.iter >= 1000 &&
      o.iter <= 1000000
    )
      return {
        salt: o.salt,
        hash: o.hash,
        iter: o.iter,
        fails: +o.fails || 0,
        until: +o.until || 0,
      };
  } catch {}
  return null;
}
const writeLock = (L) => localStorage.setItem(LOCK_KEY, JSON.stringify(L));

async function createPin(a, b) {
  if (!/^\d{4,6}$/.test(a)) return "Use 4 to 6 digits.";
  if (a !== b) return "The two PINs don't match.";
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  writeLock({
    salt,
    hash: await hashPin(a, salt, ITER),
    iter: ITER,
    fails: 0,
    until: 0,
  });
  enter();
  return "";
}

async function tryUnlock(pin) {
  if (!/^\d{4,6}$/.test(pin)) return "Enter your 4–6 digit PIN.";
  const L = readLock();
  if (!L) {
    renderLock();
    return "";
  }
  const wait = Math.ceil((L.until - Date.now()) / 1000);
  if (wait > 0) return `Too many attempts. Try again in ${wait} s.`;
  if ((await hashPin(pin, L.salt, L.iter)) === L.hash) {
    writeLock({ ...L, fails: 0, until: 0 });
    enter();
    return "";
  }
  L.fails += 1;
  if (L.fails >= 5)
    L.until = Date.now() + Math.min(900, 30 * 2 ** (L.fails - 5)) * 1000;
  writeLock(L);
  return L.fails >= 5
    ? "Wrong PIN. Please wait before trying again."
    : "Wrong PIN.";
}

function renderLock() {
  const setup = !readLock();
  $("#fnRoot").innerHTML = `
  <div class="fn-lock">
    <div style="font-size:2.6rem">🔒</div>
    <h1 class="fn-title">${setup ? "Create a PIN" : "Finance is locked"}</h1>
    <p class="fn-sub">${setup ? "Choose a 4–6 digit PIN. You will enter it each time you open this page." : "Enter your PIN to continue."}</p>
    <form id="fnLockForm" class="fn-form" style="margin-top:1rem" autocomplete="off" novalidate>
      <input id="fnPin" class="input fn-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••" aria-label="PIN">
      ${setup ? `<input id="fnPin2" class="input fn-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••" aria-label="Confirm PIN">` : ""}
      <p id="fnLockErr" class="fn-err" role="alert"></p>
      <button class="btn btn-primary" type="submit">${setup ? "Save PIN" : "Unlock"}</button>
    </form>
    ${
      setup
        ? `<p class="fn-note" style="margin-top:.8rem"><b>Please note:</b> this PIN is only a simple lock for this page. Never enter your real bank, card or mobile-banking PIN or card numbers here. If you forget this PIN, the only way back in is to erase the Finance data on this phone.</p>`
        : `<button id="fnForgot" type="button" class="fn-link" style="margin-top:.8rem">Forgot PIN?</button>
    <div id="fnReset" class="fn-note" hidden style="margin-top:.8rem">
      <b>Erase Finance data?</b> This permanently deletes all Finance data and the PIN on this phone. It cannot be undone. Your garden is not affected.
      <input id="fnResetWord" class="input" placeholder="Type RESET to confirm" autocomplete="off" style="margin:.5rem 0">
      <button id="fnResetGo" type="button" class="btn fn-danger">Erase and start over</button>
    </div>`
    }
  </div>`;

  const form = $("#fnLockForm"),
    pin = $("#fnPin"),
    err = $("#fnLockErr");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      err.textContent = setup
        ? await createPin(pin.value, $("#fnPin2").value)
        : await tryUnlock(pin.value);
    } catch (x) {
      console.error(x);
      err.textContent = "Something went wrong. Please try again.";
    }
    btn.disabled = false;
    if (err.textContent) {
      pin.value = "";
      pin.focus();
    }
  });
  $("#fnForgot")?.addEventListener("click", () => {
    $("#fnReset").hidden = false;
    $("#fnResetWord").focus();
  });
  $("#fnResetGo")?.addEventListener("click", () => {
    if ($("#fnResetWord").value.trim().toUpperCase() !== "RESET")
      return toast("Type the word RESET first.");
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(LOCK_KEY);
    } catch {}
    toast("Finance data erased.");
    renderLock();
  });
  pin.focus();
}

function enter() {
  unlocked = true;
  hide = true;
  shown = 10;
  state = adapter.load();
  render();
}

function lockNow() {
  unlocked = false;
  state = null;
  closeModal();
  renderLock();
}

// ---------- modal ----------
function modal(html) {
  const m = $("#fnModal");
  m.innerHTML = `<div class="fn-box">${html}</div>`;
  m.classList.add("open");
  document.body.classList.add("fn-noscroll");
  m.querySelector("input:not([type=file]):not([type=date]),select")?.focus();
}
function closeModal() {
  const m = $("#fnModal");
  m.classList.remove("open");
  m.innerHTML = "";
  document.body.classList.remove("fn-noscroll");
}

// ---------- main screen ----------
function render() {
  const bal = balances(state),
    tot = totals(state, bal);
  const n = state.accounts.length;
  const names = new Map(state.accounts.map((a) => [a.id, a.name]));
  const list = [...state.txs].sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : b.ts - a.ts,
  );

  const accts = state.accounts
    .map((a) => {
      const b = bal.get(a.id);
      return `<div class="card fn-acct" role="button" tabindex="0" data-act="editAcct" data-id="${a.id}">${badge(a.name, a.color, a.logo)}<div class="fn-ai"><b>${esc(a.name)}</b><small>Updated ${dTs(lastTs(state, a.id))}</small></div><div class="fn-bal${b < 0 ? " neg" : ""}">${money(b)}</div></div>`;
    })
    .join("");

  const row = (t) => {
    const nm = (id) => esc(names.get(id) || "Deleted");
    const lbl = {
      income: "Income",
      expense: "Expense",
      transfer: "Transfer",
      adjust: "Adjustment",
    }[t.type];
    const outgoing =
      t.type === "expense" || (t.type === "adjust" && t.amount < 0);
    const sign = t.type === "transfer" ? "" : outgoing ? "−" : "+";
    const cls = t.type === "transfer" ? "" : outgoing ? "dn" : "up";
    const ic = { income: "↓", expense: "↑", transfer: "⇄", adjust: "±" }[
      t.type
    ];
    const where =
      t.type === "transfer" ? `${nm(t.acct)} → ${nm(t.to)}` : nm(t.acct);
    const amt = hide ? CUR + " •••••" : fmt(Math.abs(t.amount));
    return `<li class="fn-tx"><span class="fn-ti ${cls}">${ic}</span><div class="fn-tb"><b>${t.note ? esc(t.note) : lbl}</b><small>${dKey(t.date)} · ${where}</small></div><span class="fn-ta ${cls}">${sign}${amt}</span><button class="fn-del" type="button" data-act="delTx" data-id="${t.id}" aria-label="Delete entry">✕</button></li>`;
  };

  $("#fnRoot").innerHTML = `
  <div class="fn">
    <div class="fn-head">
      <div><h1 class="fn-title">💰 Finance</h1><p class="fn-sub">Your money in one place. Stored only on this phone.</p></div>
      <div class="fn-tools">
        <button class="fn-iconbtn" type="button" data-act="eye" aria-label="${hide ? "Show balances" : "Hide balances"}">${hide ? EYE_OFF : EYE}</button>
        <button class="fn-iconbtn" type="button" data-act="lock" aria-label="Lock now">🔒</button>
      </div>
    </div>

  ${demoBar()}
    <div class="fn-cards">
      <div class="card"><div class="fn-k">💵 Liquid balance</div><div class="fn-v">${money(tot.liquid)}</div><div class="fn-c">${n} account${n === 1 ? "" : "s"}</div></div>
      <div class="card"><div class="fn-k">📈 Invested</div><div class="fn-v">${money(tot.invested)}</div><div class="fn-c">${activeInv()} active</div></div>
      <div class="card fn-owed"><div class="fn-k">🧾 Owed</div><div class="fn-v">${money(tot.liabilities)}</div><div class="fn-c">${state.liabilities.filter((l) => l.status === "active").length} active</div></div>
      <div class="card fn-net"><div class="fn-k">🏦 Net worth</div><div class="fn-v">${money(tot.net)}</div><div class="fn-c">Liquid + invested − owed</div></div>
    </div>

    <div class="fn-quick">
      <button class="btn btn-ghost fn-in" type="button" data-act="income">＋ Income</button>
      <button class="btn btn-ghost fn-out" type="button" data-act="expense">− Expense</button>
      <button class="btn btn-ghost" type="button" data-act="transfer">⇄ Transfer</button>
    </div>

    <section>
      <div class="fn-sh"><h2>Accounts</h2>${n ? `<button class="btn btn-primary" type="button" data-act="addAcct">+ Add account</button>` : ""}</div>
      ${
        n
          ? `<div class="fn-accts">${accts}</div>`
          : `<div class="card fn-empty"><div style="font-size:2rem">👛</div><b>Add your first account</b><p>bKash, Nagad, Rocket, your bank, or cash in hand. Pick a quick name or type your own.</p><button class="btn btn-primary" type="button" data-act="addAcct">+ Add account</button>${allEmpty() ? '<button class="fn-link" type="button" data-act="demo">Or try it with demo data</button>' : ""}</div>`
      }
    </section>

    ${assetsSection(tot)}
    <section>
      <div class="fn-sh"><h2>Recent activity</h2></div>
      ${
        list.length
          ? `<ul class="fn-txs">${list.slice(0, shown).map(row).join("")}</ul>${list.length > shown ? `<div style="text-align:center"><button class="btn btn-ghost fn-more" type="button" data-act="more">Show more</button></div>` : ""}`
          : `<div class="card fn-empty"><p>No entries yet. Use Income, Expense or Transfer above.</p></div>`
      }
    </section>

   ${backupSection()}
        <p class="fn-note">This page is locked with a simple PIN. Never enter your real bank, card or mobile-banking PIN or card numbers here.</p>
    <div style="text-align:center"><button class="fn-link" type="button" data-act="changePin">Change PIN</button></div>
  </div>`;
}

// ---------- investments and liabilities ----------
const LOANS = "Loans Given";
const FOOT = `<footer class="site-foot text-center">
    <p></p>
    <p class="sf-text text-center">
      Made with <span class="sf-heart">♥</span> by
      <span class="sf-name">Muktadir Rahman</span>
    </p>
  </footer>`;
const activeInv = () =>
  state.investments.filter((i) => i.status === "active").length;
const order = (arr) =>
  [...arr].sort(
    (a, b) =>
      (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) ||
      b.ts - a.ts,
  );

function assetsSection(tot) {
  const invs = order(state.investments);
  const lias = order(state.liabilities);

  const invRow = (i) => {
    const done = i.status !== "active";
    const bits = [esc(i.cat)];
    if (i.start) bits.push("Started " + dKey(i.start));
    if (i.current !== null) bits.push("Put in " + money(i.amount));
    if (i.end) bits.push("Ends " + dKey(i.end));
    const tags =
      (i.cat === LOANS ? `<span class="fn-tag rec">Receivable</span>` : "") +
      (done ? `<span class="fn-tag done">Completed</span>` : "");
    return `<div class="card fn-acct${done ? " fn-dim" : ""}" role="button" tabindex="0" data-act="editInv" data-id="${i.id}">${badge(i.name, i.cat === LOANS ? "#0ea5e9" : "#6366f1", "")}<div class="fn-ai"><b>${esc(i.name)}</b><small>${bits.join(" · ")} ${tags}</small></div><div class="fn-bal">${money(i.current ?? i.amount)}</div></div>`;
  };

  const liaRow = (l) => {
    const paid = l.status !== "active";
    const bits = [esc(l.kind)];
    if (l.due) bits.push("Due " + dKey(l.due));
    if (l.left !== l.amount) bits.push("Original " + money(l.amount));
    const tag = paid ? `<span class="fn-tag done">Paid</span>` : "";
    return `<div class="card fn-acct${paid ? " fn-dim" : ""}" role="button" tabindex="0" data-act="editLia" data-id="${l.id}">${badge(l.name, "#ef4444", "")}<div class="fn-ai"><b>${esc(l.name)}</b><small>${bits.join(" · ")} ${tag}</small></div><div class="fn-bal${paid ? "" : " neg"}">${money(l.left)}</div></div>`;
  };

  return `
    <section>
      <div class="fn-sh"><h2>Investments</h2><button class="btn btn-primary" type="button" data-act="addInv">+ Add</button></div>
      ${
        invs.length
          ? `<p class="fn-tot">Counted in Net worth: ${money(tot.invested)}</p><div class="fn-accts">${invs.map(invRow).join("")}</div>`
          : `<div class="card fn-empty"><p>No investments yet. Add DPS, FDR, Sanchaypatra, stocks, gold, loans you gave and more.</p></div>`
      }
    </section>
    <section>
      <div class="fn-sh"><h2>Liabilities</h2><button class="btn btn-primary" type="button" data-act="addLia">+ Add</button></div>
      ${
        lias.length
          ? `<p class="fn-tot">Owed, taken off Net worth: ${money(tot.liabilities)}</p><div class="fn-accts">${lias.map(liaRow).join("")}</div>`
          : `<div class="card fn-empty"><p>No debts added. Add loans, credit card dues or money you borrowed.</p></div>`
      }
    </section>`;
}

function openInvForm(id) {
  const inv = id ? state.investments.find((x) => x.id === id) : null;
  if (id && !inv) return;
  const h = hide && !!inv;
  const pre = (v) => (inv && !h ? plain(v) : "");
  const ph = h ? "Hidden. Leave empty to keep." : "0";

  modal(`
  <form id="ivForm" class="fn-form" autocomplete="off" novalidate>
    <div class="fn-mh"><h2>${inv ? "Edit investment" : "Add investment"}</h2><button type="button" class="fn-x" data-close aria-label="Close">✕</button></div>
    <label class="fn-fld"><span class="fn-lbl">Name</span><input id="ivName" class="input" maxlength="40" placeholder="e.g. City Bank DPS" value="${inv ? esc(inv.name) : ""}"></label>
    <label class="fn-fld"><span class="fn-lbl">Category</span><select id="ivCat" class="input">${CATS.map((c) => `<option${inv && inv.cat === c ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
    <span class="fn-hint">Loans Given means money you lent to someone. It is counted as a receivable.</span>
    <label class="fn-fld"><span class="fn-lbl">Amount invested (${CUR})</span><input id="ivAmt" class="input" inputmode="decimal" placeholder="${ph}" value="${pre(inv && inv.amount)}"></label>
    <label class="fn-fld"><span class="fn-lbl">Current value (${CUR}, optional)</span><input id="ivCur" class="input" inputmode="decimal" placeholder="${h ? ph : "Leave empty if unknown"}" value="${inv && inv.current !== null ? pre(inv.current) : ""}"></label>
    ${h ? `<span class="fn-hint">Balances are hidden, so amounts are blank. Leave a field empty to keep it, or tap the eye button first to see and change it.</span>` : ""}
    <label class="fn-fld"><span class="fn-lbl">Start date</span><input id="ivStart" type="date" class="input" value="${inv ? inv.start : today()}"></label>
    <label class="fn-fld"><span class="fn-lbl">Maturity date (optional)</span><input id="ivEnd" type="date" class="input" value="${inv ? inv.end : ""}"></label>
    <label class="fn-fld"><span class="fn-lbl">Note (optional)</span><input id="ivNote" class="input" maxlength="60" placeholder="e.g. 8.5% yearly" value="${inv ? esc(inv.note) : ""}"></label>
    <label class="fn-fld"><span class="fn-lbl">Status</span><select id="ivStat" class="input"><option value="active"${inv && inv.status === "done" ? "" : " selected"}>Active</option><option value="done"${inv && inv.status === "done" ? " selected" : ""}>Completed</option></select></label>
    <span class="fn-hint">Completed investments are not counted in Invested or Net worth. This form never changes your account balances.</span>
    <p id="ivErr" class="fn-err" role="alert"></p>
    <div class="fn-btns">${inv ? `<button type="button" class="btn fn-danger" id="ivDel">Delete</button>` : ""}<button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" class="btn btn-primary">Save</button></div>
  </form>`);

  $("#ivDel")?.addEventListener("click", () => {
    if (
      !confirm(`Delete "${inv.name}"? Your account balances will not change.`)
    )
      return;
    if (commit(() => deleteInvestment(state, inv.id))) {
      closeModal();
      render();
      toast("Investment deleted");
    }
  });

  $("#ivForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const err = $("#ivErr");
    const name = $("#ivName").value.trim();
    if (!name) return (err.textContent = "Please enter a name.");

    const as = $("#ivAmt").value.trim();
    let amt;
    if (as === "" && h) amt = inv.amount;
    else {
      amt = parseAmt(as, false);
      if (!amt)
        return (err.textContent =
          "Enter the amount invested, greater than zero, e.g. 50000");
    }

    const cs = $("#ivCur").value.trim();
    let cur = null;
    if (cs === "") cur = h ? inv.current : null;
    else {
      cur = parseAmt(cs, false);
      if (cur === null)
        return (err.textContent =
          "Enter a valid current value, e.g. 52000, or leave it empty.");
    }

    const start = $("#ivStart").value;
    const end = $("#ivEnd").value;
    if (!start) return (err.textContent = "Pick a start date.");
    if (end && end < start)
      return (err.textContent =
        "The maturity date cannot be before the start date.");

    const v = {
      name,
      cat: $("#ivCat").value,
      amount: amt,
      current: cur,
      start,
      end,
      note: $("#ivNote").value.trim(),
      status: $("#ivStat").value === "done" ? "done" : "active",
    };
    const ok = commit(() => {
      if (inv) updateInvestment(state, inv.id, v);
      else addInvestment(state, v);
    });
    if (ok) {
      closeModal();
      render();
      toast(inv ? "Saved" : "Investment added");
    }
  });
}

function openLiaForm(id) {
  const lia = id ? state.liabilities.find((x) => x.id === id) : null;
  if (id && !lia) return;
  const h = hide && !!lia;
  const pre = (v) => (lia && !h ? plain(v) : "");
  const ph = h ? "Hidden. Leave empty to keep." : "0";

  modal(`
  <form id="lbForm" class="fn-form" autocomplete="off" novalidate>
    <div class="fn-mh"><h2>${lia ? "Edit debt" : "Add debt"}</h2><button type="button" class="fn-x" data-close aria-label="Close">✕</button></div>
    <label class="fn-fld"><span class="fn-lbl">Name or person</span><input id="lbName" class="input" maxlength="40" placeholder="e.g. Bank loan" value="${lia ? esc(lia.name) : ""}"></label>
    <label class="fn-fld"><span class="fn-lbl">Type</span><select id="lbKind" class="input">${KINDS.map((k) => `<option${lia && lia.kind === k ? " selected" : ""}>${esc(k)}</option>`).join("")}</select></label>
    <label class="fn-fld"><span class="fn-lbl">Original amount (${CUR})</span><input id="lbAmt" class="input" inputmode="decimal" placeholder="${ph}" value="${pre(lia && lia.amount)}"></label>
    <label class="fn-fld"><span class="fn-lbl">Amount still owed (${CUR})</span><input id="lbLeft" class="input" inputmode="decimal" placeholder="${h ? ph : "Same as original if empty"}" value="${pre(lia && lia.left)}"></label>
    ${h ? `<span class="fn-hint">Balances are hidden, so amounts are blank. Leave a field empty to keep it, or tap the eye button first to see and change it.</span>` : ""}
    <label class="fn-fld"><span class="fn-lbl">Due date (optional)</span><input id="lbDue" type="date" class="input" value="${lia ? lia.due : ""}"></label>
    <label class="fn-fld"><span class="fn-lbl">Note (optional)</span><input id="lbNote" class="input" maxlength="60" placeholder="e.g. Monthly instalment 5,000" value="${lia ? esc(lia.note) : ""}"></label>
    <label class="fn-fld"><span class="fn-lbl">Status</span><select id="lbStat" class="input"><option value="active"${lia && lia.status === "paid" ? "" : " selected"}>Active</option><option value="paid"${lia && lia.status === "paid" ? " selected" : ""}>Paid</option></select></label>
    <span class="fn-hint">Paid debts are not taken off Net worth. This form never changes your account balances.</span>
    <p id="lbErr" class="fn-err" role="alert"></p>
    <div class="fn-btns">${lia ? `<button type="button" class="btn fn-danger" id="lbDel">Delete</button>` : ""}<button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" class="btn btn-primary">Save</button></div>
  </form>`);

  $("#lbDel")?.addEventListener("click", () => {
    if (
      !confirm(`Delete "${lia.name}"? Your account balances will not change.`)
    )
      return;
    if (commit(() => deleteLiability(state, lia.id))) {
      closeModal();
      render();
      toast("Debt deleted");
    }
  });

  $("#lbForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const err = $("#lbErr");
    const name = $("#lbName").value.trim();
    if (!name) return (err.textContent = "Please enter a name.");

    const as = $("#lbAmt").value.trim();
    let amt;
    if (as === "" && h) amt = lia.amount;
    else {
      amt = parseAmt(as, false);
      if (!amt)
        return (err.textContent =
          "Enter the original amount, greater than zero, e.g. 50000");
    }

    const ls = $("#lbLeft").value.trim();
    let left;
    if (ls === "") left = h ? lia.left : amt;
    else {
      left = parseAmt(ls, false);
      if (left === null)
        return (err.textContent =
          "Enter a valid amount still owed, e.g. 30000 or 0");
    }

    const v = {
      name,
      kind: $("#lbKind").value,
      amount: amt,
      left,
      due: $("#lbDue").value,
      note: $("#lbNote").value.trim(),
      status: $("#lbStat").value === "paid" ? "paid" : "active",
    };
    const ok = commit(() => {
      if (lia) updateLiability(state, lia.id, v);
      else addLiability(state, v);
    });
    if (ok) {
      closeModal();
      render();
      toast(lia ? "Saved" : "Debt added");
    }
  });
}

// ---------- account form ----------
function readLogo(file) {
  return new Promise((res, rej) => {
    if (!file || !/^image\//.test(file.type))
      return rej(new Error("Please choose an image."));
    if (file.size > 8 * 1024 * 1024)
      return rej(new Error("That image is too large (max 8 MB)."));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const S = 96,
          c = document.createElement("canvas");
        c.width = c.height = S;
        const x = c.getContext("2d");
        const m = Math.min(img.width, img.height);
        if (!m) throw new Error("Could not read that image.");
        x.drawImage(
          img,
          (img.width - m) / 2,
          (img.height - m) / 2,
          m,
          m,
          0,
          0,
          S,
          S,
        );
        let d = c.toDataURL("image/png");
        if (d.length > 50000) {
          x.globalCompositeOperation = "destination-over";
          x.fillStyle = "#fff";
          x.fillRect(0, 0, S, S);
          d = c.toDataURL("image/jpeg", 0.85);
        }
        URL.revokeObjectURL(url);
        res(d);
      } catch (e) {
        URL.revokeObjectURL(url);
        rej(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error("Could not read that image."));
    };
    img.src = url;
  });
}

function openAcctForm(id) {
  const a = id ? state.accounts.find((x) => x.id === id) : null;
  if (id && !a) return;
  if (!a && state.accounts.length >= MAX_ACCOUNTS)
    return toast(`You can add up to ${MAX_ACCOUNTS} accounts.`);
  let color = a ? a.color : SWATCHES[0];
  let logo = a ? a.logo : "";
  const cur = a ? balances(state).get(a.id) : 0;

  modal(`
  <form id="afForm" class="fn-form" autocomplete="off" novalidate>
    <div class="fn-mh"><h2>${a ? "Edit account" : "Add account"}</h2><button type="button" class="fn-x" data-close aria-label="Close">✕</button></div>
    ${a ? "" : `<div class="fn-fld"><span class="fn-lbl">Quick pick</span><div class="fn-chips">${PRESETS.map((p, i) => `<button type="button" class="fn-chip" data-preset="${i}">${esc(p.n)}</button>`).join("")}</div></div>`}
    <div class="fn-prev"><span id="afBadge"></span><span class="fn-hint">Preview</span></div>
    <label class="fn-fld"><span class="fn-lbl">Name</span><input id="afName" class="input" maxlength="30" placeholder="e.g. bKash" value="${a ? esc(a.name) : ""}"></label>
    <div class="fn-fld"><span class="fn-lbl">Colour</span><div id="afSw" class="fn-sws">${SWATCHES.map((c) => `<button type="button" class="fn-sw" data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join("")}</div></div>
    <div class="fn-fld"><span class="fn-lbl">Logo (optional)</span>
      <div class="fn-logo"><label class="btn btn-ghost">Choose image<input id="afFile" type="file" accept="image/*" hidden></label><button id="afNoLogo" type="button" class="btn btn-ghost">Remove</button></div>
      <span class="fn-hint">Cropped to a small square and saved on this phone.</span></div>
    <label class="fn-fld"><span class="fn-lbl">${a ? "Set balance to" : "Current balance"} (${CUR})</span><input id="afBal" class="input" inputmode="decimal" placeholder="${a ? (hide ? "Leave empty to keep as is" : "0") : "0"}" value="${a && !hide ? plain(cur) : ""}"></label>
    ${a ? `<span class="fn-hint">Changing the balance adds an Adjustment entry. It is not counted as income or expense.</span>` : ""}
    <p id="afErr" class="fn-err" role="alert"></p>
    <div class="fn-btns">${a ? `<button type="button" class="btn fn-danger" id="afDel">Delete</button>` : ""}<button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" class="btn btn-primary">Save</button></div>
  </form>`);

  const upd = () => {
    $("#afBadge").innerHTML = badge($("#afName").value || "?", color, logo);
    document
      .querySelectorAll("#afSw .fn-sw")
      .forEach((b) => b.classList.toggle("on", b.dataset.c === color));
  };
  upd();
  $("#afName").addEventListener("input", upd);
  $("#afSw").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]");
    if (!b) return;
    color = b.dataset.c;
    upd();
  });
  document.querySelectorAll("[data-preset]").forEach((b) =>
    b.addEventListener("click", () => {
      const p = PRESETS[+b.dataset.preset];
      $("#afName").value = p.n;
      color = p.c;
      upd();
    }),
  );
  $("#afFile").addEventListener("click", () => {
    suspendUntil = Date.now() + 120000;
  });
  $("#afFile").addEventListener("change", async (e) => {
    suspendUntil = 0;
    const f = e.target.files[0];
    if (!f) return;
    try {
      logo = await readLogo(f);
      $("#afErr").textContent = "";
      upd();
    } catch (x) {
      $("#afErr").textContent = x.message || "Could not use that image.";
    }
    e.target.value = "";
  });
  $("#afNoLogo").addEventListener("click", () => {
    logo = "";
    upd();
  });
  $("#afDel")?.addEventListener("click", () => {
    if (
      !confirm(
        `Delete "${a.name}"? Its income and expense entries will be removed. Transfers with other accounts stay as adjustments there.`,
      )
    )
      return;
    if (commit(() => deleteAccount(state, a.id))) {
      closeModal();
      render();
      toast("Account deleted");
    }
  });
  $("#afForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const err = $("#afErr");
    const name = $("#afName").value.trim();
    if (!name) return (err.textContent = "Please enter a name.");
    const str = $("#afBal").value.trim();
    let amt = null;
    if (str !== "" || !a) {
      amt = parseAmt(str || "0", !!a);
      if (amt === null)
        return (err.textContent = a
          ? "Enter a valid amount, e.g. 1500 or 1500.50"
          : "Enter a valid amount (0 or more), e.g. 1500 or 1500.50");
    }
    const ok = commit(() => {
      if (!a) addAccount(state, { name, color, logo, opening: amt });
      else {
        const t = state.accounts.find((x) => x.id === a.id);
        t.name = name;
        t.color = color;
        t.logo = logo;
        if (amt !== null) adjustBalance(state, t.id, amt);
      }
    });
    if (ok) {
      closeModal();
      render();
      toast(a ? "Saved" : "Account added");
    }
  });
}

// ---------- entry form ----------
function openTxForm(type) {
  if (!state.accounts.length) return toast("Add an account first.");
  if (type === "transfer" && state.accounts.length < 2)
    return toast("Add a second account to transfer between.");
  const two = state.accounts.length > 1;
  const opts = (skip) =>
    state.accounts
      .filter((a) => a.id !== skip)
      .map((a) => `<option value="${a.id}">${esc(a.name)}</option>`)
      .join("");

  modal(`
  <form id="txForm" class="fn-form" data-t="${type}" autocomplete="off" novalidate>
    <div class="fn-mh"><h2>New entry</h2><button type="button" class="fn-x" data-close aria-label="Close">✕</button></div>
    <div class="fn-seg" role="group" aria-label="Entry type">
      <button type="button" data-t="income">Income</button>
      <button type="button" data-t="expense">Expense</button>
      <button type="button" data-t="transfer"${two ? "" : " disabled"}>Transfer</button>
    </div>
    <label class="fn-fld"><span class="fn-lbl" id="txFromLbl">Account</span><select id="txFrom" class="input">${opts("")}</select></label>
    <label class="fn-fld fn-to"><span class="fn-lbl">To account</span><select id="txTo" class="input"></select></label>
    <label class="fn-fld"><span class="fn-lbl">Amount (${CUR})</span><input id="txAmt" class="input" inputmode="decimal" placeholder="0" autocomplete="off"></label>
    <label class="fn-fld"><span class="fn-lbl">Date</span><input id="txDate" type="date" class="input" value="${today()}" max="${today()}"></label>
    <label class="fn-fld"><span class="fn-lbl">Note (optional)</span><input id="txNote" class="input" maxlength="60" placeholder="e.g. Salary, groceries"></label>
    <p id="txErr" class="fn-err" role="alert"></p>
    <div class="fn-btns"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" class="btn btn-primary">Save</button></div>
  </form>`);

  const form = $("#txForm"),
    from = $("#txFrom"),
    to = $("#txTo");
  const syncTo = () => {
    const keep = to.value;
    to.innerHTML = opts(from.value);
    if ([...to.options].some((o) => o.value === keep)) to.value = keep;
  };
  const setType = (t) => {
    form.dataset.t = t;
    form
      .querySelectorAll(".fn-seg button")
      .forEach((b) => b.classList.toggle("on", b.dataset.t === t));
    $("#txFromLbl").textContent = t === "transfer" ? "From account" : "Account";
  };
  setType(type);
  syncTo();
  from.addEventListener("change", syncTo);
  form.querySelector(".fn-seg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-t]");
    if (b && !b.disabled) setType(b.dataset.t);
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const err = $("#txErr");
    const t = form.dataset.t,
      acct = from.value;
    const amt = parseAmt($("#txAmt").value, false);
    const date = $("#txDate").value;
    const note = $("#txNote").value.trim();
    if (!amt)
      return (err.textContent =
        "Enter an amount greater than zero, e.g. 250 or 250.50");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today())
      return (err.textContent = "Pick a valid date (not in the future).");
    let toId = "";
    if (t === "transfer") {
      toId = to.value;
      if (!toId || toId === acct)
        return (err.textContent = "Choose two different accounts.");
    }
    const before = balances(state).get(acct);
    if ((t === "expense" || t === "transfer") && before - amt < 0) {
      const nm =
        state.accounts.find((a) => a.id === acct)?.name || "This account";
      if (!confirm(`This takes "${nm}" below zero. Continue?`)) return;
    }
    if (
      commit(() =>
        addTx(state, { type: t, date, acct, to: toId, amount: amt, note }),
      )
    ) {
      closeModal();
      render();
      toast("Saved");
    }
  });
}
// ---------- backup, demo and clear ----------
const allEmpty = () =>
  !state.accounts.length &&
  !state.txs.length &&
  !state.investments.length &&
  !state.liabilities.length;

const demoBar = () =>
  isDemo(state)
    ? `<div class="fn-demo"><span>🧪 <b>Demo data is on.</b> These are sample numbers, not yours. Things you add yourself are kept when you clear the demo.</span><button class="btn btn-ghost" type="button" data-act="clearDemo">Clear demo</button></div>`
    : "";

function backupSection() {
  return `
    <section>
      <div class="fn-sh"><h2>Backup and data</h2></div>
      <div class="card fn-bk">
        <p class="fn-hint">Finance data lives only on this phone and is separate from the garden backup. Export a backup file now and then and keep it somewhere safe. The file is not encrypted and does not contain your PIN.</p>
        <div class="fn-bkb">
          <button class="btn btn-ghost" type="button" data-act="export">Export backup</button>
          <button class="btn btn-ghost" type="button" data-act="import">Import backup</button>
          ${hasPrev() ? '<button class="btn btn-ghost" type="button" data-act="restorePrev">Restore previous version</button>' : ""}
          <button class="btn fn-danger" type="button" data-act="clearAll">Clear all data</button>
        </div>
      </div>
    </section>`;
}

function exportData() {
  try {
    const pack = {
      app: "plg-finance",
      version: 1,
      exported: new Date().toISOString(),
      data: state,
    };
    const blob = new Blob([JSON.stringify(pack)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `finance-backup-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast("Backup file created");
  } catch (e) {
    console.error(e);
    toast("Could not create the backup file.");
  }
}

function pickBackup() {
  document.querySelectorAll(".fn-pick").forEach((x) => x.remove());
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = ".json,application/json";
  inp.hidden = true;
  inp.className = "fn-pick";
  document.body.appendChild(inp);
  suspendUntil = Date.now() + 120000;
  const done = () => {
    suspendUntil = 0;
    inp.remove();
  };
  inp.addEventListener("change", () => {
    const f = inp.files[0];
    done();
    if (f) readBackup(f);
  });
  inp.addEventListener("cancel", done);
  inp.click();
}

async function readBackup(file) {
  if (!unlocked) return;
  if (file.size > 10 * 1024 * 1024) return toast("That file is too large.");
  let obj;
  try {
    obj = JSON.parse(await file.text());
  } catch {
    return toast("That file is not a valid backup.");
  }
  const src = obj && obj.app === "plg-finance" ? obj.data : null;
  if (!src || typeof src !== "object")
    return toast("That is not a Finance backup file.");
  const next = clean(src);
  const keys = ["accounts", "txs", "investments", "liabilities"];
  if (!keys.some((k) => next[k].length))
    return toast("That backup has no usable Finance data.");
  const lost = keys.reduce(
    (s, k) =>
      s +
      Math.max(0, (Array.isArray(src[k]) ? src[k].length : 0) - next[k].length),
    0,
  );
  const cnt = (d) =>
    `${d.accounts.length} accounts, ${d.txs.length} entries, ${d.investments.length} investments, ${d.liabilities.length} debts`;
  const msg =
    `Replace all Finance data on this phone with this backup?\n\n` +
    `Backup file: ${cnt(next)}\nThis phone now: ${cnt(state)}\n\n` +
    (lost
      ? `${lost} item(s) in the file could not be used and will be skipped.\n\n`
      : "") +
    `This cannot be undone.`;
  if (!confirm(msg)) return;
  if (
    commit(() => {
      state = next;
    })
  ) {
    shown = 10;
    render();
    toast("Backup imported");
  }
}

function openClearForm() {
  modal(`
  <form id="caForm" class="fn-form" autocomplete="off" novalidate>
    <div class="fn-mh"><h2>Clear all data</h2><button type="button" class="fn-x" data-close aria-label="Close">✕</button></div>
    <p class="fn-note">This permanently deletes all accounts, entries, investments and debts on this phone. Your PIN stays. Your garden is not affected. Export a backup first if you may need this data.</p>
    <label class="fn-fld"><span class="fn-lbl">Type CLEAR to confirm</span><input id="caWord" class="input" autocomplete="off"></label>
    <p id="caErr" class="fn-err" role="alert"></p>
    <div class="fn-btns"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" class="btn fn-danger">Clear everything</button></div>
  </form>`);
  $("#caForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if ($("#caWord").value.trim().toUpperCase() !== "CLEAR")
      return ($("#caErr").textContent = "Type the word CLEAR first.");
    if (
      commit(() => {
        state = clean(null);
      })
    ) {
      closeModal();
      shown = 10;
      render();
      toast("All Finance data cleared");
    }
  });
}

function loadDemo() {
  if (!allEmpty())
    return toast("Demo data can only be loaded when Finance is empty.");
  if (
    commit(() => {
      state = clean(demoData());
    })
  ) {
    render();
    toast("Demo data loaded. Tap the eye to see amounts.");
  }
}

function clearDemo() {
  if (
    !confirm(
      "Remove the demo data? Anything you added yourself will be kept (entries on demo accounts go with those accounts).",
    )
  )
    return;
  if (commit(() => removeDemo(state))) {
    render();
    toast("Demo data removed");
  }
}

// ---------- events ----------
// ---------- events ----------
function restorePrev() {
  let src = null;
  try {
    src = JSON.parse(localStorage.getItem(PREV_KEY));
  } catch {}
  if (!src || typeof src !== "object")
    return toast("No previous version found.");
  const next = clean(src);
  const cnt = (d) =>
    `${d.accounts.length} accounts, ${d.txs.length} entries, ${d.investments.length} investments, ${d.liabilities.length} debts`;
  if (
    !confirm(
      `Replace the Finance data on this phone with the version it had before the last cloud update?\n\nThat version: ${cnt(next)}\nThis phone now: ${cnt(state)}`,
    )
  )
    return;
  if (
    commit(() => {
      state = next;
    })
  ) {
    shown = 10;
    render();
    toast("Previous version restored");
  }
}
function openPinForm() {
  modal(`
  <form id="cpForm" class="fn-form" autocomplete="off" novalidate>
    <div class="fn-mh"><h2>Change PIN</h2><button type="button" class="fn-x" data-close aria-label="Close">✕</button></div>
    <label class="fn-fld"><span class="fn-lbl">Current PIN</span><input id="cpOld" class="input fn-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••"></label>
    <label class="fn-fld"><span class="fn-lbl">New PIN (4–6 digits)</span><input id="cpNew" class="input fn-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••"></label>
    <label class="fn-fld"><span class="fn-lbl">Confirm new PIN</span><input id="cpNew2" class="input fn-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••"></label>
    <p id="cpErr" class="fn-err" role="alert"></p>
    <div class="fn-btns"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" class="btn btn-primary">Save</button></div>
  </form>`);

  $("#cpForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#cpErr");
    const btn = e.target.querySelector("button[type=submit]");
    const o = $("#cpOld").value,
      n = $("#cpNew").value,
      n2 = $("#cpNew2").value;
    const L = readLock();
    if (!L) return (err.textContent = "No PIN is set.");
    if (!/^\d{4,6}$/.test(o))
      return (err.textContent = "Enter your current 4–6 digit PIN.");
    if (!/^\d{4,6}$/.test(n))
      return (err.textContent = "The new PIN must be 4 to 6 digits.");
    if (n !== n2) return (err.textContent = "The two new PINs don't match.");
    if (n === o)
      return (err.textContent = "The new PIN is the same as the current one.");
    const wait = Math.ceil((L.until - Date.now()) / 1000);
    if (wait > 0)
      return (err.textContent = `Too many attempts. Try again in ${wait} s.`);

    btn.disabled = true;
    try {
      if ((await hashPin(o, L.salt, L.iter)) !== L.hash) {
        L.fails += 1;
        if (L.fails >= 5)
          L.until = Date.now() + Math.min(900, 30 * 2 ** (L.fails - 5)) * 1000;
        writeLock(L);
        err.textContent =
          L.fails >= 5
            ? "Wrong current PIN. Please wait before trying again."
            : "Wrong current PIN.";
        btn.disabled = false;
        return;
      }
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      writeLock({
        salt,
        hash: await hashPin(n, salt, ITER),
        iter: ITER,
        fails: 0,
        until: 0,
      });
      closeModal();
      toast("PIN changed");
    } catch (x) {
      console.error(x);
      err.textContent = "Something went wrong. Please try again.";
      btn.disabled = false;
    }
  });
}
function onClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b || !unlocked) return;
  const act = b.dataset.act,
    id = b.dataset.id;
  if (act === "eye") {
    hide = !hide;
    render();
  } else if (act === "lock") lockNow();
  else if (act === "changePin") openPinForm();
  else if (act === "addAcct") openAcctForm();
  else if (act === "editAcct") openAcctForm(id);
  else if (act === "addInv") openInvForm();
  else if (act === "export") exportData();
  else if (act === "import") pickBackup();
  else if (act === "clearAll") openClearForm();
  else if (act === "restorePrev") restorePrev();
  else if (act === "demo") loadDemo();
  else if (act === "clearDemo") clearDemo();
  else if (act === "editInv") openInvForm(id);
  else if (act === "addLia") openLiaForm();
  else if (act === "editLia") openLiaForm(id);
  else if (act === "income" || act === "expense" || act === "transfer")
    openTxForm(act);
  else if (act === "more") {
    shown += 15;
    render();
  } else if (act === "delTx") {
    const t = state.txs.find((x) => x.id === id);
    if (!t) return;
    const msg =
      t.type === "transfer"
        ? "Delete this transfer? Both accounts will be updated."
        : "Delete this entry? The balance will be updated.";
    if (confirm(msg) && commit(() => deleteTx(state, id))) {
      render();
      toast("Entry deleted");
    }
  }
}

document.querySelector("header")?.addEventListener("click", (e) => {
  const a = e.target.closest?.("[data-open]");
  if (!a) return;
  try {
    sessionStorage.setItem("plg-open", a.dataset.open + "|" + Date.now());
  } catch {}
});

function boot() {
  const root = $("#fnRoot");
  if (!(window.crypto && crypto.subtle)) {
    root.innerHTML = `<div class="card fn-empty"><b>Finance needs a secure connection</b><p>Please open the app from its https address to use the PIN lock.</p></div>`;
    return;
  }
  $("#themeBtn")?.addEventListener("click", () => {
    const d = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("plg-theme", d ? "dark" : "light");
    } catch {}
  });
  if (!document.querySelector(".site-foot"))
    root.insertAdjacentHTML("afterend", FOOT);
  $("#fnModal").addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) closeModal();
  });
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", (e) => {
    if (
      (e.key === "Enter" || e.key === " ") &&
      e.target.matches?.('[role="button"][data-act]')
    ) {
      e.preventDefault();
      e.target.click();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (unlocked && Date.now() > suspendUntil) lockNow();
    } else suspendUntil = 0;
  });
  addEventListener("pagehide", () => {
    if (unlocked) lockNow();
  });
  addEventListener("plg-finance-sync", () => {
    if (!unlocked) return;
    closeModal();
    state = adapter.load();
    shown = 10;
    render();
    toast("Updated from cloud");
  });
  renderLock();
}

try {
  boot();
} catch (e) {
  console.error(e);
  const r = $("#fnRoot");
  if (r)
    r.innerHTML = `<div class="card">Finance could not start. Please reload the page.</div>`;
}

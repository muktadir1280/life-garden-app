// Finance data layer. No DOM code here.
// FIREBASE HOOK (step 5): replace `adapter` below with a Firestore version
// that reads/writes users/{uid}/finance/main. Everything else stays the same.

export const KEY = "plg-finance-v1";
export const MAX_AMT = 100000000000; // in paisa (= 1,000,000,000 taka)
export const MAX_ACCOUNTS = 20;

const ID = /^[\w-]{1,64}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = ["income", "expense", "transfer", "adjust"];

const int = (v, lo, hi) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0;
};

export const newId = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export function today() {
  const n = new Date();
  return (
    n.getFullYear() +
    "-" +
    String(n.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(n.getDate()).padStart(2, "0")
  );
}

export const blank = () => ({
  v: 1,
  accounts: [],
  txs: [],
  investments: [],
  liabilities: [],
});

// Validates and repairs any data (also used later for Import).
function cleanCore(raw) {
  const out = blank();
  if (!raw || typeof raw !== "object") return out;
  const ids = new Set();
  for (const a of Array.isArray(raw.accounts)
    ? raw.accounts.slice(0, MAX_ACCOUNTS)
    : []) {
    if (!a || typeof a.id !== "string" || !ID.test(a.id) || ids.has(a.id))
      continue;
    ids.add(a.id);
    out.accounts.push({
      id: a.id,
      name:
        String(a.name ?? "")
          .trim()
          .slice(0, 30) || "Account",
      color: HEX.test(a.color) ? a.color : "#64748b",
      logo:
        typeof a.logo === "string" && a.logo.length < 60000 && IMG.test(a.logo)
          ? a.logo
          : "",
      opening: int(a.opening, -MAX_AMT, MAX_AMT),
      created: Number.isFinite(a.created) ? a.created : Date.now(),
    });
  }
  const txIds = new Set();
  for (const t of Array.isArray(raw.txs) ? raw.txs : []) {
    if (!t || typeof t.id !== "string" || !ID.test(t.id) || txIds.has(t.id))
      continue;
    if (
      !TYPES.includes(t.type) ||
      typeof t.date !== "string" ||
      !DATE.test(t.date)
    )
      continue;
    if (!ids.has(t.acct)) continue;
    const amount = int(t.amount, -MAX_AMT, MAX_AMT);
    if (!amount) continue;
    if (t.type !== "adjust" && amount < 0) continue;
    if (t.type === "transfer" && (!ids.has(t.to) || t.to === t.acct)) continue;
    txIds.add(t.id);
    out.txs.push({
      id: t.id,
      type: t.type,
      date: t.date,
      acct: t.acct,
      to: t.type === "transfer" ? t.to : "",
      amount,
      note: String(t.note ?? "").slice(0, 60),
      ts: Number.isFinite(t.ts) ? t.ts : 0,
    });
  }
  return out;
}

export const CATS = [
  "DPS",
  "FDR",
  "Sanchaypatra",
  "Stocks",
  "Mutual fund",
  "Gold",
  "Property",
  "Business",
  "Loans Given",
  "Other",
];
export const KINDS = ["Loan", "Credit card", "Borrowed", "Other"];
export const MAX_ITEMS = 100;

const opt = (v) =>
  v === null || v === undefined || v === "" ? null : int(v, 0, MAX_AMT);
const dateOr = (v) => (typeof v === "string" && DATE.test(v) ? v : "");

// Validates everything, including investments and liabilities.
export function clean(raw) {
  const out = cleanCore(raw);
  if (!raw || typeof raw !== "object") return out;

  const iIds = new Set();
  for (const t of Array.isArray(raw.investments)
    ? raw.investments.slice(0, MAX_ITEMS)
    : []) {
    if (!t || typeof t.id !== "string" || !ID.test(t.id) || iIds.has(t.id))
      continue;
    const amount = int(t.amount, 0, MAX_AMT);
    if (!amount) continue;
    iIds.add(t.id);
    out.investments.push({
      id: t.id,
      name:
        String(t.name ?? "")
          .trim()
          .slice(0, 40) || "Investment",
      cat: CATS.includes(t.cat) ? t.cat : "Other",
      amount,
      current: opt(t.current),
      start: dateOr(t.start),
      end: dateOr(t.end),
      note: String(t.note ?? "").slice(0, 60),
      status: t.status === "done" ? "done" : "active",
      ts: Number.isFinite(t.ts) ? t.ts : 0,
    });
  }

  const lIds = new Set();
  for (const t of Array.isArray(raw.liabilities)
    ? raw.liabilities.slice(0, MAX_ITEMS)
    : []) {
    if (!t || typeof t.id !== "string" || !ID.test(t.id) || lIds.has(t.id))
      continue;
    const amount = int(t.amount, 0, MAX_AMT);
    if (!amount) continue;
    lIds.add(t.id);
    out.liabilities.push({
      id: t.id,
      name:
        String(t.name ?? "")
          .trim()
          .slice(0, 40) || "Debt",
      kind: KINDS.includes(t.kind) ? t.kind : "Other",
      amount,
      left: opt(t.left) ?? amount,
      due: dateOr(t.due),
      note: String(t.note ?? "").slice(0, 60),
      status: t.status === "paid" ? "paid" : "active",
      ts: Number.isFinite(t.ts) ? t.ts : 0,
    });
  }
  return out;
}

export const adapter = {
  load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      return blank();
    }
    if (!raw) return blank();
    try {
      return clean(JSON.parse(raw));
    } catch {
      try {
        localStorage.setItem(KEY + "-corrupt", raw);
      } catch {}
      return blank();
    }
  },
  save(d) {
    localStorage.setItem(KEY, JSON.stringify(d)); // throws if storage is full
  },
};

// ---------- calculations ----------
export function balances(d) {
  const m = new Map(d.accounts.map((a) => [a.id, a.opening]));
  for (const t of d.txs) {
    if (t.type === "income" || t.type === "adjust")
      m.set(t.acct, m.get(t.acct) + t.amount);
    else if (t.type === "expense") m.set(t.acct, m.get(t.acct) - t.amount);
    else if (t.type === "transfer") {
      m.set(t.acct, m.get(t.acct) - t.amount);
      m.set(t.to, m.get(t.to) + t.amount);
    }
  }
  return m;
}

export function totals(d, bal = balances(d)) {
  let liquid = 0;
  for (const v of bal.values()) liquid += v;
  let invested = 0;
  for (const i of d.investments)
    if (i.status === "active") invested += i.current ?? i.amount;
  let liabilities = 0;
  for (const l of d.liabilities)
    if (l.status === "active") liabilities += l.left;
  return {
    liquid,
    invested,
    liabilities,
    net: liquid + invested - liabilities,
  };
}
export function lastTs(d, id) {
  let m = (d.accounts.find((a) => a.id === id) || {}).created || 0;
  for (const t of d.txs)
    if ((t.acct === id || t.to === id) && t.ts > m) m = t.ts;
  return m;
}

// ---------- changes (caller saves afterwards) ----------
export function addAccount(d, { name, color, logo, opening }) {
  if (d.accounts.length >= MAX_ACCOUNTS)
    throw new Error("Account limit reached");
  const a = { id: newId(), name, color, logo, opening, created: Date.now() };
  d.accounts.push(a);
  return a;
}

export function addTx(d, t) {
  d.txs.push({ id: newId(), ts: Date.now(), note: "", to: "", ...t });
}

export function deleteTx(d, id) {
  d.txs = d.txs.filter((t) => t.id !== id);
}

export function adjustBalance(d, acctId, target) {
  const diff = target - balances(d).get(acctId);
  if (!diff) return false;
  addTx(d, {
    type: "adjust",
    date: today(),
    acct: acctId,
    amount: diff,
    note: "Balance adjustment",
  });
  return true;
}

// Transfers with a deleted account become adjustments on the other side,
// so the other account's balance does not change.
export function deleteAccount(d, id) {
  const acc = d.accounts.find((a) => a.id === id);
  if (!acc) return;
  const out = [];
  for (const t of d.txs) {
    if (t.type === "transfer" && (t.acct === id || t.to === id)) {
      if (t.acct === id)
        out.push({
          ...t,
          type: "adjust",
          acct: t.to,
          to: "",
          amount: t.amount,
          note: `Transfer from ${acc.name} (deleted)`.slice(0, 60),
        });
      else
        out.push({
          ...t,
          type: "adjust",
          acct: t.acct,
          to: "",
          amount: -t.amount,
          note: `Transfer to ${acc.name} (deleted)`.slice(0, 60),
        });
    } else if (t.acct !== id) out.push(t);
  }
  d.txs = out;
  d.accounts = d.accounts.filter((a) => a.id !== id);
}
// ---------- investments and liabilities ----------
export function addInvestment(d, v) {
  if (d.investments.length >= MAX_ITEMS)
    throw new Error("Investment limit reached");
  d.investments.push({ id: newId(), ts: Date.now(), ...v });
}

export function updateInvestment(d, id, v) {
  const i = d.investments.find((x) => x.id === id);
  if (i) Object.assign(i, v);
}

export function deleteInvestment(d, id) {
  d.investments = d.investments.filter((x) => x.id !== id);
}

export function addLiability(d, v) {
  if (d.liabilities.length >= MAX_ITEMS)
    throw new Error("Liability limit reached");
  d.liabilities.push({ id: newId(), ts: Date.now(), ...v });
}

export function updateLiability(d, id, v) {
  const l = d.liabilities.find((x) => x.id === id);
  if (l) Object.assign(l, v);
}

export function deleteLiability(d, id) {
  d.liabilities = d.liabilities.filter((x) => x.id !== id);
}
// ---------- demo data ----------
const DEMO = "demo-";

const dayKey = (ago) => {
  const n = new Date();
  n.setDate(n.getDate() - ago);
  return (
    n.getFullYear() +
    "-" +
    String(n.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(n.getDate()).padStart(2, "0")
  );
};

// Sample data. Every id starts with "demo-" so it can be removed later.
export function demoData() {
  const tk = (n) => n * 100;
  const A = (id, name, color, opening) => ({
    id: DEMO + id,
    name,
    color,
    logo: "",
    opening: tk(opening),
    created: Date.now(),
  });
  const T = (id, type, ago, acct, amount, note, to = "") => ({
    id: DEMO + id,
    type,
    date: dayKey(ago),
    acct: DEMO + acct,
    to: to ? DEMO + to : "",
    amount: tk(amount),
    note,
    ts: Date.now() - ago * 86400000,
  });
  return {
    v: 1,
    accounts: [
      A("a1", "bKash", "#e2136e", 4000),
      A("a2", "DBBL", "#006a4e", 20000),
      A("a3", "Cash in hand", "#16a34a", 2000),
    ],
    txs: [
      T("t1", "income", 20, "a2", 45000, "Salary"),
      T("t2", "expense", 18, "a1", 1850, "Groceries"),
      T("t3", "expense", 15, "a3", 300, "Rickshaw fare"),
      T("t4", "transfer", 12, "a2", 5000, "Top up bKash", "a1"),
      T("t5", "expense", 9, "a1", 650, "Mobile recharge"),
      T("t6", "income", 6, "a1", 6000, "Freelance work"),
      T("t7", "expense", 3, "a2", 12000, "House rent"),
      T("t8", "expense", 1, "a3", 450, "Lunch"),
    ],
    investments: [
      {
        id: DEMO + "i1",
        name: "Sample DPS",
        cat: "DPS",
        amount: tk(30000),
        current: tk(31200),
        start: dayKey(90),
        end: dayKey(-275),
        note: "8.5% yearly",
        status: "active",
        ts: Date.now() - 90 * 86400000,
      },
      {
        id: DEMO + "i2",
        name: "Sample shares",
        cat: "Stocks",
        amount: tk(15000),
        current: tk(16500),
        start: dayKey(45),
        end: "",
        note: "",
        status: "active",
        ts: Date.now() - 45 * 86400000,
      },
      {
        id: DEMO + "i3",
        name: "Loan to a friend",
        cat: "Loans Given",
        amount: tk(5000),
        current: null,
        start: dayKey(30),
        end: "",
        note: "",
        status: "active",
        ts: Date.now() - 30 * 86400000,
      },
    ],
    liabilities: [
      {
        id: DEMO + "l1",
        name: "Sample bank loan",
        kind: "Loan",
        amount: tk(100000),
        left: tk(70000),
        due: dayKey(-60),
        note: "Monthly instalment 5,000",
        status: "active",
        ts: Date.now() - 100 * 86400000,
      },
      {
        id: DEMO + "l2",
        name: "Sample credit card",
        kind: "Credit card",
        amount: tk(8000),
        left: tk(3500),
        due: "",
        note: "",
        status: "active",
        ts: Date.now() - 20 * 86400000,
      },
    ],
  };
}

export const isDemo = (d) =>
  [d.accounts, d.txs, d.investments, d.liabilities].some((l) =>
    l.some((x) => x.id.startsWith(DEMO)),
  );

// Removes only the demo items. Your own items stay.
export function removeDemo(d) {
  for (const a of d.accounts.filter((x) => x.id.startsWith(DEMO)))
    deleteAccount(d, a.id);
  d.txs = d.txs.filter((t) => !t.id.startsWith(DEMO));
  d.investments = d.investments.filter((x) => !x.id.startsWith(DEMO));
  d.liabilities = d.liabilities.filter((x) => !x.id.startsWith(DEMO));
}

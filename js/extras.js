import { CONFIG } from "./config.js";
import { dayScore, weekHealth, SCORE_TEXT } from "./score.js";
const K = {
  data: "plg-data-v1",
  profile: "plg-profile-v1",
  range: "plg-books-range",
  backup: "plg-last-backup",
  wake: "plg-sleep-wake",
};
const PR = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
const SCREEN_OK = Number.isFinite(+CONFIG?.screenOk) ? +CONFIG.screenOk : 3;
const HELP = `<details class="plg-help"><summary>How is this calculated?</summary><div>${SCORE_TEXT}</div></details>`;

/* ---------- utils ---------- */
const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const pad = (n) => String(n).padStart(2, "0");
const fmtKey = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => fmtKey(new Date());
const parseKey = (k) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
const addDays = (k, n) => {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return fmtKey(d);
};
const keysBack = (n, end = todayKey()) =>
  Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));
const fmtLong = (k) =>
  parseKey(k).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const fmtShort = (k) =>
  parseKey(k).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
const fmtDM = (k) =>
  parseKey(k).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const r1 = (x) => String(Math.round(x * 10) / 10);
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const dayOfYear = (d) =>
  Math.round(
    (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) -
      Date.UTC(d.getFullYear(), 0, 0)) /
      864e5,
  );
const num = (v) => {
  v = +v;
  return Number.isFinite(v) && v > 0 ? v : 0;
};
const clampNum = (x, a, b) => {
  x = +x;
  return Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : 0;
};
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const safe = (f) => {
  try {
    f();
  } catch (e) {
    console.warn("[extras]", e);
  }
};

/* ---------- sleep helpers ---------- */
const TM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const toMin = (s) => {
  const m = TM.exec(s || "");
  return m ? +m[1] * 60 + +m[2] : null;
};
const fmtClock = (t) => {
  t = ((Math.round(t) % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  return `${h % 12 || 12}:${pad(t % 60)} ${h < 12 ? "AM" : "PM"}`;
};
const fmt12 = (s) => {
  const t = toMin(s);
  return t == null ? "" : fmtClock(t);
};
const fmtDur = (m) => {
  m = Math.round(m);
  const h = Math.floor(m / 60),
    r = m % 60;
  return h ? (r ? `${h} h ${r} m` : `${h} h`) : `${r} m`;
};
/** ঘুমের মিনিট (মাঝরাত পার হলে +২৪ ঘণ্টা); কোনো সময় না থাকলে null */
function sleepMin(x) {
  const a = toMin(x?.sleepStart),
    b = toMin(x?.sleepEnd);
  if (a == null || b == null) return null;
  let d = b - a;
  if (d < 0) d += 1440;
  return d > 0 ? d : null;
}
/** বয়স অনুযায়ী ঘুমের লক্ষ্য — জন্মতারিখ থেকে এখনই হিসাব হয় */
function sleepGoal() {
  let age = null;
  try {
    const p = JSON.parse(localStorage.getItem(K.profile));
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p?.dob || "");
    if (m) {
      const n = new Date();
      age = n.getFullYear() - +m[1];
      const mo = n.getMonth() + 1;
      if (mo < +m[2] || (mo === +m[2] && n.getDate() < +m[3])) age--;
    }
  } catch {}
  const ok = age != null && age >= 6 && age <= 120;
  const t = !ok
    ? [7, 9, 8]
    : age <= 12
      ? [9, 12, 10]
      : age <= 17
        ? [8, 10, 9]
        : age <= 64
          ? [7, 9, 8]
          : [7, 8, 7.5];
  return {
    age: ok ? age : null,
    min: t[0],
    max: t[1],
    goal: t[2],
    label: `${t[0]}–${t[1]} h`,
  };
}
const wakeGoal = () => {
  const v = localStorage.getItem(K.wake);
  return toMin(v) != null ? v : "06:00";
};
/** সময় বাছাইয়ের তিনটা ড্রপডাউন: ঘণ্টা : মিনিট AM/PM */
function timeSel(id, val, ap0, blank = true) {
  const t = toMin(val),
    hr = t == null ? "" : String(Math.floor(t / 60) % 12 || 12),
    mi = t == null ? 0 : t % 60,
    ap = t == null ? ap0 : Math.floor(t / 60) < 12 ? "AM" : "PM";
  const o = (v, txt, on) =>
    `<option value="${v}"${on ? " selected" : ""}>${txt}</option>`;
  let hs = blank ? o("", "–", hr === "") : "";
  for (let i = 1; i <= 12; i++) hs += o(i, i, hr === String(i));
  let ms = "";
  for (let i = 0; i < 60; i++) ms += o(i, pad(i), mi === i);
  return `<span class="plg-tsel" data-t="${id}" data-ap="${ap0}"><select class="input" data-p="h" aria-label="Hour">${hs}</select><b>:</b><select class="input" data-p="m" aria-label="Minute">${ms}</select><select class="input" data-p="a" aria-label="AM or PM">${o("AM", "AM", ap === "AM")}${o("PM", "PM", ap === "PM")}</select></span>`;
}
function readT(root) {
  if (!root) return "";
  const h = root.querySelector('[data-p="h"]').value;
  if (h === "") return "";
  const m = +root.querySelector('[data-p="m"]').value,
    pm = root.querySelector('[data-p="a"]').value === "PM";
  return `${pad((+h % 12) + (pm ? 12 : 0))}:${pad(m)}`;
}
function writeT(root, val) {
  const t = toMin(val),
    q = (p) => root.querySelector(`[data-p="${p}"]`);
  if (t == null) {
    q("h").value = "";
    q("m").value = "0";
    q("a").value = root.dataset.ap;
    return;
  }
  const h = Math.floor(t / 60);
  q("h").value = String(h % 12 || 12);
  q("m").value = String(t % 60);
  q("a").value = h < 12 ? "AM" : "PM";
}

/* ---------- data ---------- */
let raw = null,
  days = {};
function parseMap(s) {
  try {
    const m = JSON.parse(s);
    return m && typeof m === "object" && !Array.isArray(m) ? m : {};
  } catch {
    return {};
  }
}
function load() {
  raw = localStorage.getItem(K.data);
  days = parseMap(raw);
}
function info(r) {
  const x = r || {},
    p = x.prayers || {};
  const rest = x.rest === true,
    prayers = rest ? 0 : PR.filter((k) => p[k]).length,
    study = num(x.study),
    screen = num(x.screen),
    deeds = num(x.deeds),
    quran = num(x.quran),
    pages = Math.round(num(x.pages));
  return {
    // শুধু আসল অ্যাক্টিভিটি থাকলেই logged (screen time একা হলে নয়)
    logged: prayers > 0 || study > 0 || deeds > 0 || quran > 0 || pages > 0,
    prayers,
    study,
    screen,
    deeds,
    quran,
    pages,
    rest,
    sleep: sleepMin(x),
  };
}
const pagesOf = (k) => Math.round(num(days[k]?.pages));
/** একদিনের স্কোর 0..1 — ফর্মুলা js/score.js-এ (app.js-এর Garden Health-ও ওটাই ব্যবহার করে) */
function score(d) {
  return dayScore(d, SCREEN_OK) / 100;
}
function level(d) {
  if (!d.logged) return 0;
  const s = score(d);
  return s < 0.25 ? 1 : s < 0.5 ? 2 : s < 0.75 ? 3 : 4;
}
function describe(k) {
  const head = fmtLong(k);
  if (k > todayKey()) return `${head} · upcoming`;
  const d = info(days[k]);
  const sl = d.sleep ? ` · 😴 ${fmtDur(d.sleep)}` : "";
  if (!d.logged)
    return d.rest
      ? `${head} · 🌸 Rest day${sl}`
      : `${head} · nothing logged${sl}`;
  return `${head} · ${d.rest ? "🌸 Rest day" : `🕌 ${d.prayers}/5`} · 📚 ${fmtDur(d.study * 60)} · 📵 ${fmtDur(d.screen * 60)} · 🍎 ${d.deeds} · 📖 ${d.quran}${d.pages ? ` · 📕 ${d.pages}` : ""}${sl}`;
}

/* ---------- styles (নিজস্ব CSS, tailwind বদলাতে হবে না) ---------- */
const CSS = `
.plg-x{--x-mut:#64748b;--x-line:rgba(15,23,42,.1);--x-soft:rgba(15,23,42,.05);--x-g0:rgba(100,116,139,.18);--x-g1:#bbf7d0;--x-g2:#6ee7b7;--x-g3:#10b981;--x-g4:#047857;--x-fut:rgba(146,100,60,.2);--x-a:#6ee7b7;--x-b:#059669;--x-ok:#059669;--x-bad:#e11d48}
.dark .plg-x{--x-mut:#94a3b8;--x-line:rgba(255,255,255,.12);--x-soft:rgba(255,255,255,.06);--x-g0:rgba(148,163,184,.2);--x-g1:#166534;--x-g2:#16a34a;--x-g3:#4ade80;--x-g4:#bbf7d0;--x-fut:rgba(180,130,80,.22);--x-a:#34d399;--x-b:#10b981;--x-ok:#34d399;--x-bad:#fb7185}
.plg-h{display:flex;align-items:flex-start;justify-content:space-between;gap:.5rem;flex-wrap:wrap;margin-bottom:.75rem}
.plg-t{font-weight:800;margin:0}
.plg-s{font-size:12px;color:var(--x-mut)}
.plg-detail{margin-top:.7rem;font-size:12.5px;min-height:2.4em;color:var(--x-mut)}
.plg-track{height:8px;border-radius:99px;background:var(--x-soft);overflow:hidden}
.plg-track>i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--x-a),var(--x-b));transition:width .6s}
.plg-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem;margin-top:.8rem}
@media(min-width:640px){.plg-tiles.t4{grid-template-columns:repeat(4,minmax(0,1fr))}.plg-tiles.t3{grid-template-columns:repeat(3,minmax(0,1fr))}}
.plg-tile{padding:.6rem .75rem;border-radius:14px;background:var(--x-soft)}
.plg-k{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--x-mut)}
.plg-v{font-size:1.3rem;font-weight:800;line-height:1.25}
.plg-up{color:var(--x-ok);font-weight:700}.plg-down{color:var(--x-bad);font-weight:700}.plg-same{color:var(--x-mut)}
.plg-warn{color:#d97706;font-weight:700}
.plg-seg{display:inline-flex;padding:2px;border-radius:12px;background:var(--x-soft)}
.plg-seg button{border:0;background:transparent;padding:4px 10px;border-radius:10px;font-size:12px;font-weight:700;color:var(--x-mut);cursor:pointer}
.plg-seg button.on{background:#10b981;color:#fff}
.plg-empty{padding:1.4rem .5rem;text-align:center;font-size:14px;color:var(--x-mut)}
.plg-empty a{color:#10b981;font-weight:700;text-decoration:underline}
.plg-actions{display:flex;gap:.5rem;flex-wrap:wrap;margin:.75rem 0}
.plg-msg{margin-top:.5rem;font-size:13px;font-weight:700;color:var(--x-ok)}.plg-msg.bad{color:var(--x-bad)}
/* year */
.yr-grid{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:var(--gap);max-width:calc(var(--cols)*24px);margin:0 auto}
.yr-d{aspect-ratio:1;border-radius:50%;transition:transform .15s;cursor:pointer}
.yr-d:hover{transform:scale(1.4)}
.yr-l0{background:var(--x-g0)}.yr-l1{background:var(--x-g1)}.yr-l2{background:var(--x-g2)}.yr-l3{background:var(--x-g3)}.yr-l4{background:var(--x-g4)}
.yr-f{background:var(--x-fut)}
.yr-today{background:#fbbf24;box-shadow:0 0 8px 2px rgba(251,191,36,.8);animation:yrPulse 2s ease-in-out infinite}
@keyframes yrPulse{0%,100%{box-shadow:0 0 6px 1px rgba(251,191,36,.7)}50%{box-shadow:0 0 14px 4px rgba(251,191,36,1)}}
.yr-m{outline:1.5px solid rgba(100,116,139,.55);outline-offset:1px}
.yr-legend{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .6rem;margin-top:.6rem;font-size:11px;color:var(--x-mut)}
.yr-sw{display:inline-block;width:10px;height:10px;border-radius:50%;vertical-align:-1px}
/* reading chart */
.bk-chart{width:100%}
.bk-cmp{margin:.2rem 0 .6rem;font-size:13.5px}
.bk-cmp .plg-track{margin-top:.4rem}
.bk-grid{stroke:var(--x-line);stroke-width:1}
.bk-ax{fill:var(--x-mut);font-size:10px}
.bk-ax.today{font-weight:800}
.bk-val{fill:var(--x-mut);font-size:10px;font-weight:700}
.bk-seed{fill:var(--x-g0)}
.bk-leaf{fill:#34d399;opacity:.75}
.bk-avg{fill:none;stroke:#f59e0b;stroke-width:2;stroke-dasharray:5 4;stroke-linecap:round;stroke-linejoin:round}
.bk-hit{fill:transparent;cursor:pointer}
.bk-hit:hover{fill:rgba(16,185,129,.08)}
/* pages input */
.plg-pages .plg-row{display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap}
.plg-lbl{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--x-mut)}
.plg-stepper{display:flex;align-items:center;gap:.35rem}
.plg-stepper .input{width:5.2rem;text-align:center;font-weight:800;margin:0;-moz-appearance:textfield}
.plg-stepper .input::-webkit-outer-spin-button,.plg-stepper .input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.plg-stepper .btn{padding:.25rem .65rem}
.plg-pages .plg-track{margin-top:.5rem}
.plg-hint{margin-top:.35rem;font-size:12px;min-height:1rem;color:var(--x-mut)}
/* weekly */
.wk-top{display:flex;align-items:center;gap:1rem;flex-wrap:wrap}
.wk-ring{position:relative;width:84px;height:84px;flex:none}
.wk-ring svg{width:84px;height:84px;transform:rotate(-90deg)}
.wk-ring span{position:absolute;inset:0;display:grid;place-items:center;font-size:1.3rem;font-weight:800}
.wk-msg{font-weight:800}
.plg-help{margin-top:.8rem;font-size:12px;color:var(--x-mut)}
.plg-help summary{cursor:pointer;font-weight:700}
.plg-help div{margin-top:.3rem;line-height:1.5}
/* sleep */
.plg-sleep{margin-top:.6rem}
.plg-srow{display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap;margin-top:.45rem;font-size:14px}
.plg-tsel{display:inline-flex;align-items:center;gap:.2rem}
.plg-tsel b{color:var(--x-mut)}
.plg-tsel select.input{width:auto;margin:0;padding:.3rem .3rem;font-weight:700}
.plg-sleep .plg-track{margin-top:.5rem}
/* guide */
.gd-modal{--g-bg:#fff;--g-fg:#0f172a;--g-mut:#64748b;--g-line:rgba(15,23,42,.1);--g-soft:rgba(15,23,42,.05);--g-acc:#059669;position:fixed;inset:0;z-index:65;display:none;align-items:center;justify-content:center;padding:1rem;background:rgba(15,23,42,.6);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.dark .gd-modal{--g-bg:#0f172a;--g-fg:#f1f5f9;--g-mut:#94a3b8;--g-line:rgba(255,255,255,.12);--g-soft:rgba(255,255,255,.06);--g-acc:#34d399}
.gd-modal.open{display:flex}
.gd-box{width:100%;max-width:640px;max-height:88vh;max-height:88dvh;display:flex;flex-direction:column;background:var(--g-bg);color:var(--g-fg);border-radius:1.5rem;border:1px solid var(--g-line);box-shadow:0 25px 60px rgba(0,0,0,.35);overflow:hidden}
.gd-head{padding:1rem 1.1rem .7rem;border-bottom:1px solid var(--g-line)}
.gd-top{display:flex;align-items:flex-start;justify-content:space-between;gap:.6rem}
.gd-title{margin:0;font-size:1.25rem;font-weight:800}
.gd-sub{font-size:12.5px;color:var(--g-mut)}
.gd-x{flex:none;width:2rem;height:2rem;border-radius:50%;border:0;background:var(--g-soft);color:var(--g-fg);font-size:1rem;cursor:pointer}
.gd-nav{position:relative;display:flex;gap:.4rem;overflow-x:auto;padding-top:.65rem;scrollbar-width:none}
.gd-nav::-webkit-scrollbar{display:none}
.gd-nav button{flex:none;border:0;border-radius:99px;padding:.3rem .7rem;font-size:12px;font-weight:700;white-space:nowrap;background:var(--g-soft);color:var(--g-fg);cursor:pointer}
.gd-nav button.on{background:#10b981;color:#fff}
.gd-body{position:relative;flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:1rem 1.1rem}
.gd-sec{padding:1rem 0;border-top:1px solid var(--g-line)}
.gd-sec:first-child{border-top:0;padding-top:0}
.gd-sh{display:flex;align-items:center;gap:.6rem;margin-bottom:.4rem}
.gd-sh h3{margin:0;font-size:1.05rem;font-weight:800}
.gd-num{flex:none;width:2rem;height:2rem;display:grid;place-items:center;border-radius:50%;background:linear-gradient(135deg,#34d399,#059669);color:#fff;font-weight:800;font-size:.9rem}
.gd-sec p{margin:.4rem 0;font-size:14px;line-height:1.55;color:var(--g-mut)}
.gd-sec p b{color:var(--g-fg)}
.gd-note{padding:.55rem .75rem;border-radius:12px;background:var(--g-soft)}
.gd-list{list-style:none;margin:.5rem 0 0;padding:0;display:grid;gap:.45rem}
.gd-list li{display:flex;gap:.65rem;padding:.55rem .65rem;border-radius:14px;background:var(--g-soft)}
.gd-ri{flex:none;width:1.7rem;text-align:center;font-size:1.25rem;line-height:1.4}
.gd-list li>div{min-width:0;font-size:13.5px;line-height:1.5}
.gd-list li>div>b{display:block;font-weight:800}
.gd-d{color:var(--g-mut)}
.gd-steps3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.45rem;margin:.6rem 0}
.gd-steps3>div{text-align:center;padding:.6rem .4rem;border-radius:14px;background:var(--g-soft);font-size:12.5px;font-weight:700}
.gd-steps3 b{display:grid;place-items:center;width:1.6rem;height:1.6rem;margin:0 auto .3rem;border-radius:50%;background:#10b981;color:#fff}
.gd-pts{display:grid;gap:.35rem;margin:.5rem 0}
.gd-pts>div{display:flex;align-items:center;justify-content:space-between;gap:.6rem;padding:.5rem .7rem;border-radius:12px;background:var(--g-soft);font-size:13.5px;font-weight:700}
.gd-pts small{display:block;font-weight:400;font-size:12px;color:var(--g-mut)}
.gd-pts b{color:var(--g-acc);white-space:nowrap}
.gd-go{display:inline-block;margin-top:.55rem;padding:.4rem .9rem;border:0;border-radius:12px;background:#10b981;color:#fff!important;font-size:13px;font-weight:700;cursor:pointer;text-decoration:none}
.gd-foot{display:flex;justify-content:flex-end;padding:.7rem 1.1rem;border-top:1px solid var(--g-line)}
/* rest day */
.yr-r{background:rgba(244,114,182,.45)}
.rd-row{display:flex;align-items:center;gap:.6rem;margin-top:.6rem;padding:.5rem .7rem;border-radius:12px;background:rgba(244,114,182,.1);cursor:pointer;font-size:13px}
.rd-row b{font-weight:800}
.rd-row small{display:block;font-size:12px;color:#64748b}
.dark .rd-row small{color:#94a3b8}
.rd-sw{flex:none;position:relative;width:38px;height:22px;border-radius:99px;background:rgba(100,116,139,.35);transition:background .2s}
.rd-sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s}
#restDay:checked+.rd-sw{background:#ec4899}
#restDay:checked+.rd-sw::after{transform:translateX(16px)}
#restDay:focus-visible+.rd-sw{outline:2px solid #ec4899;outline-offset:2px}
.rd-off{opacity:.4;pointer-events:none}
.site-foot{text-align:center;padding:2.25rem 1rem calc(2.5rem + env(safe-area-inset-bottom,0px))}
.site-foot::before{content:"";display:block;width:min(260px,60%);height:1px;margin:0 auto 1.5rem;background:linear-gradient(90deg,transparent,rgba(5,150,105,.5),transparent)}
.dark .site-foot::before{background:linear-gradient(90deg,transparent,rgba(52,211,153,.5),transparent)}
.sf-text{margin:0;font-size:.875rem;letter-spacing:.04em;color:#64748b}
.dark .sf-text{color:#a8b5c7}
.sf-heart{color:#f43f5e;text-shadow:0 0 8px rgba(244,63,94,.45);margin:0 .1em}
.sf-name{font-weight:700;color:#334155}
.dark .sf-name{color:#e2e8f0}
`;
function injectCss() {
  if ($("#plg-extras-css")) return;
  const s = document.createElement("style");
  s.id = "plg-extras-css";
  s.textContent = CSS;
  document.head.appendChild(s);
}
const tile = (k, v, s = "") =>
  `<div class="plg-tile"><div class="plg-k">${k}</div><div class="plg-v">${v}</div><div class="plg-s">${s}</div></div>`;

/* ==========================================================================
   1) YEAR IN THE GARDEN
   ========================================================================== */
let yearCols = 0;
const colsFor = (w) => {
  const i = w - 40;
  return i < 420 ? 20 : i < 620 ? 25 : i < 820 ? 30 : 36;
};
function renderYear() {
  const el = $("#slot-year");
  if (!el) return;
  const now = new Date(),
    Y = now.getFullYear(),
    total = isLeap(Y) ? 366 : 365,
    doy = dayOfYear(now),
    left = total - doy,
    pct = ((doy / total) * 100).toFixed(1);
  const cols = colsFor(el.clientWidth || innerWidth);
  yearCols = cols;
  const gap = cols <= 20 ? 4 : cols <= 25 ? 5 : 6;
  let restN = 0,
    dots = "",
    logged = 0,
    firstDoy = 0, // ★ নতুন
    full = 0,
    sc = 0;
  for (let i = 1; i <= total; i++) {
    const d = new Date(Y, 0, i, 12),
      k = fmtKey(d);
    let cls;
    if (i > doy) cls = "yr-f";
    else {
      const inf = info(days[k]);
      if (inf.logged) {
        logged++;
        sc += score(inf);
        if (!firstDoy) firstDoy = i; // ★ নতুন
        if (inf.prayers === 5) full++;
      }
      if (inf.rest) restN++;
      cls =
        i === doy
          ? "yr-today"
          : inf.rest && !inf.logged
            ? "yr-r"
            : "yr-l" + level(inf);
    }
    if (d.getDate() === 1) cls += " yr-m";
    dots += `<span class="yr-d ${cls}" data-k="${k}" title="${fmtShort(k)}"></span>`;
  }
  const denom = firstDoy ? doy - firstDoy + 1 : doy; // ★ নতুন
  const today = todayKey();
  el.innerHTML = `<div class="card plg-x">
    <div class="plg-h">
      <div><h2 class="plg-t">🌿 Year in the garden · ${Y}</h2><div class="plg-s">${fmtLong(today)}</div></div>
      <div class="plg-s" style="text-align:right"><b>Day ${doy}</b> of ${total} · ${pct}% · ${left} days left</div>
    </div>
    <div class="plg-track" style="margin-bottom:.9rem"><i style="width:${pct}%"></i></div>
    <div class="yr-grid" style="--cols:${cols};--gap:${gap}px" role="img" aria-label="Year progress: day ${doy} of ${total}">${dots}</div>
    <div id="yrDetail" class="plg-detail">${describe(today)}</div>
    <div class="yr-legend">
      <span>Less</span>
      <span class="yr-sw yr-l0"></span><span class="yr-sw yr-l1"></span><span class="yr-sw yr-l2"></span><span class="yr-sw yr-l3"></span><span class="yr-sw yr-l4"></span>
      <span>More</span><span>·</span>
      <span class="yr-sw yr-today"></span><span>Today</span>
      <span class="yr-sw yr-f"></span><span>Upcoming</span>
      ${restN ? '<span class="yr-sw yr-r"></span><span>Rest day</span>' : ""}
      <span>· ring = 1st of month</span>
    </div>
    <div class="plg-tiles t3">
      ${tile("Days logged", logged, `of ${doy} so far`)}
      ${tile("Full‑salah days", full, "all five prayers")}
            ${tile("Avg garden score", Math.round((sc / denom) * 100) + "%", "since your first check-in")}
    </div>
  </div>`;
}
/* ==========================================================================
   2) READING CHART (other books, pages per day)
   ========================================================================== */
const readRange = () => {
  const n = +localStorage.getItem(K.range);
  return [7, 14, 30].includes(n) ? n : 14;
};
const niceMax = (v) => {
  for (const m of [
    4, 6, 10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500,
    600, 800, 1000, 1500, 2000, 3000, 5000,
  ])
    if (v <= m) return m;
  return Math.ceil(v / 1000) * 1000;
};
function bookStreak() {
  let k = todayKey(),
    n = 0;
  if (!pagesOf(k)) k = addDays(k, -1);
  while (pagesOf(k) > 0 && n < 4000) {
    n++;
    k = addDays(k, -1);
  }
  return n;
}
function bookDetail(k) {
  const v = pagesOf(k),
    prev = pagesOf(addDays(k, -1));
  return `${fmtLong(k)} · ${plural(v, "page")}${v > 0 && v > prev ? " · beat the day before 🌸" : ""}`;
}
function chartSVG(keys, W) {
  const H = 230,
    L = 34,
    R = 8,
    T = 34,
    B = 30;
  const pw = W - L - R,
    ph = H - T - B,
    n = keys.length,
    today = todayKey();
  const vals = keys.map(pagesOf);
  const avg = keys.map((k) => {
    let s = 0;
    for (let j = 0; j < 7; j++) s += pagesOf(addDays(k, -j));
    return s / 7;
  });
  const max = niceMax(Math.max(5, ...vals, ...avg));
  const slot = pw / n,
    bw = Math.min(slot * 0.56, 26);
  const X = (i) => L + slot * (i + 0.5),
    Y = (v) => T + ph - (v / max) * ph;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="display:block" role="img" aria-label="Pages read per day, last ${n} days">
    <defs>
      <linearGradient id="bkG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--x-a)"/><stop offset="1" style="stop-color:var(--x-b)"/></linearGradient>
      <linearGradient id="bkT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fde68a"/><stop offset="1" stop-color="#f59e0b"/></linearGradient>
    </defs>`;
  [0, max / 2, max].forEach((v) => {
    s += `<line class="bk-grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="bk-ax" x="${L - 6}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`;
  });
  keys.forEach((k, i) => {
    const v = vals[i],
      x = X(i),
      isT = k === today;
    const prev = i ? vals[i - 1] : pagesOf(addDays(k, -1));
    if (v > 0) {
      const h = Math.max(4, (v / max) * ph),
        top = T + ph - h;
      s += `<rect x="${x - bw / 2}" y="${top}" width="${bw}" height="${h}" rx="${bw / 2}" fill="url(#${isT ? "bkT" : "bkG"})"/>`;
      if (n <= 14 && h > 24) {
        const sd = i % 2 ? 1 : -1,
          lx = x + sd * (bw / 2 + 5),
          ly = top + h * 0.55;
        s += `<ellipse class="bk-leaf" cx="${lx}" cy="${ly}" rx="5" ry="2.4" transform="rotate(${-sd * 35} ${lx} ${ly})"/>`;
      }
      if (n <= 14)
        s += `<text class="bk-val" x="${x}" y="${top - 4}" text-anchor="middle">${v}</text>`;
      if (v > prev)
        s += `<text x="${x}" y="${top - (n <= 14 ? 17 : 5)}" text-anchor="middle" font-size="${n <= 14 ? 14 : 11}">🌸</text>`;
    } else
      s += `<circle class="bk-seed" cx="${x}" cy="${T + ph - 2.5}" r="2.5"/>`;
    // x label
    let lab = "";
    if (n === 7)
      lab =
        parseKey(k).toLocaleDateString("en-GB", { weekday: "short" }) +
        " " +
        +k.slice(8);
    else if (n === 14) lab = +k.slice(8);
    else if ((n - 1 - i) % 5 === 0) lab = +k.slice(8);
    if (lab !== "")
      s += `<text class="bk-ax${isT ? " today" : ""}" x="${x}" y="${H - 10}" text-anchor="middle">${lab}</text>`;
    s += `<rect class="bk-hit" data-k="${k}" x="${L + slot * i}" y="${T - 16}" width="${slot}" height="${ph + 16}"><title>${fmtShort(k)} · ${plural(v, "page")}</title></rect>`;
  });
  s += `<polyline class="bk-avg" points="${avg.map((a, i) => `${X(i)},${Y(a)}`).join(" ")}"/></svg>`;
  return s;
}
let readSlotW = 0;
function renderReading() {
  const el = $("#slot-reading");
  if (!el) return;
  const range = readRange(),
    today = todayKey(),
    keys = keysBack(range);
  const any = Object.values(days).some((d) => d && num(d.pages) > 0);
  const t = pagesOf(today),
    y = pagesOf(addDays(today, -1));
  let msg, p;
  if (t > y) {
    msg = `🌸 Today <b>${t}</b> · yesterday ${y} · <span class="plg-up">+${t - y}</span> — you beat yesterday!`;
    p = 100;
  } else if (t === 0 && y === 0) {
    msg = `Nothing yet today — read a page to start today's stem 🌱`;
    p = 0;
  } else if (t === y) {
    msg = `Today <b>${t}</b> · matched yesterday — <b>1 more page</b> to beat it`;
    p = (t / (y + 1)) * 100;
  } else {
    msg = `Today <b>${t}</b> · yesterday ${y} · <b>${y + 1 - t} more</b> to beat yesterday`;
    p = (t / (y + 1)) * 100;
  }
  const seg = `<div class="plg-seg">${[7, 14, 30].map((n) => `<button data-n="${n}" class="${n === range ? "on" : ""}">${n}d</button>`).join("")}</div>`;
  let body;
  if (!any) {
    body = `<div class="plg-empty">Your reading garden is empty.<br>Log today's pages in <a href="#/admin">Check‑in</a> and a stem will grow here.</div>`;
  } else {
    const last7 = keysBack(7),
      prev7 = keysBack(7, addDays(today, -7));
    const tot7 = sum(last7, pagesOf),
      totP = sum(prev7, pagesOf),
      d7 = tot7 - totP;
    let best = 0,
      bestK = "";
    Object.entries(days).forEach(([k, v]) => {
      const n = Math.round(num(v?.pages));
      if (n > best || (n === best && n > 0 && k > bestK)) {
        best = n;
        bestK = k;
      }
    });
    const st = bookStreak();
    body = `<div class="bk-cmp">${msg}<div class="plg-track"><i style="width:${clamp(p / 100) * 100}%"></i></div></div>
      <div class="bk-chart" id="bkChart"></div>
      <div id="bkDetail" class="plg-detail">${bookDetail(today)}</div>
      <div class="yr-legend">
        <span class="yr-sw" style="background:#10b981;border-radius:3px"></span><span>pages</span>
        <span class="yr-sw" style="background:#f59e0b;border-radius:3px"></span><span>today</span>
        <span>🌸 beat the day before</span>
        <span style="display:inline-block;width:16px;border-top:2px dashed #f59e0b"></span><span>7‑day average</span>
      </div>
      <div class="plg-tiles t4">
        ${tile("7‑day average", r1(tot7 / 7), "pages / day")}
        ${tile("Last 7 days", tot7, d7 > 0 ? `<span class="plg-up">▲ ${d7}</span> vs previous 7` : d7 < 0 ? `<span class="plg-down">▼ ${-d7}</span> vs previous 7` : "same as previous 7")}
        ${tile("Best day", best, bestK ? fmtDM(bestK) : "—")}
        ${tile("Reading streak", plural(st, "day"), "in a row")}
      </div>`;
  }
  el.innerHTML = `<div class="card plg-x">
    <div class="plg-h"><div><h2 class="plg-t">📕 Reading · pages per day</h2><div class="plg-s">Other books (Quran not included)</div></div>${any ? seg : ""}</div>${body}</div>`;
  readSlotW = el.clientWidth;
  const host = $("#bkChart", el);
  if (host) {
    let W = Math.max(260, host.clientWidth || el.clientWidth - 40 || 300);
    host.innerHTML = chartSVG(keys, W);
    const real = host.clientWidth;
    if (real && Math.abs(real - W) > 4)
      host.innerHTML = chartSVG(keys, Math.max(260, real));
  }
}

/* ==========================================================================
   3) WEEKLY REPORT CARD
   ========================================================================== */
function weekAgg(keys) {
  const ds = keys.map((k) => info(days[k])),
    lg = ds.filter((d) => d.logged);
  const gm = sleepGoal().goal * 60;
  const sn = keys
    .map((k) => ({
      k,
      m: sleepMin(days[k]),
      b: toMin(days[k]?.sleepStart),
      w: toMin(days[k]?.sleepEnd),
    }))
    .filter((x) => x.m != null);
  const bt = sn.map((x) => (x.b < 720 ? x.b + 1440 : x.b));
  const wAng = sn.length
    ? Math.atan2(
        sum(sn, (x) => Math.sin((x.w / 1440) * 2 * Math.PI)),
        sum(sn, (x) => Math.cos((x.w / 1440) * 2 * Math.PI)),
      )
    : null;
  const wakeAvg =
    wAng == null
      ? null
      : Math.round((wAng / (2 * Math.PI)) * 1440 + 1440) % 1440;
  const longest = sn.length ? sn.reduce((a, x) => (x.m > a.m ? x : a)) : null;
  return {
    n: lg.length,
    prayers: sum(ds, (d) => d.prayers),
    full: ds.filter((d) => d.prayers === 5).length,
    rest: ds.filter((d) => d.rest).length,
    study: sum(ds, (d) => d.study),
    screenAvg: lg.length ? sum(lg, (d) => d.screen) / lg.length : null,
    deeds: sum(ds, (d) => d.deeds),
    quran: sum(ds, (d) => d.quran),
    pages: sum(ds, (d) => d.pages),
    score: weekHealth(ds, SCREEN_OK) / 100,
    sleepN: sn.length,
    sleepAvg: sn.length ? sum(sn, (x) => x.m) / sn.length : null,
    sleepDebt: sum(sn, (x) => Math.max(0, gm - x.m)),
    sleepOk: sn.filter((x) => x.m >= gm).length,
    bedRange: bt.length >= 3 ? Math.max(...bt) - Math.min(...bt) : null,
    bedAvg: bt.length ? (sum(bt, (t) => t) / bt.length) % 1440 : null,
    wakeAvg,
    longest,
  };
}
function sleepDelta(cur, prev) {
  if (cur == null || prev == null) return "";
  const d = cur - prev;
  if (Math.abs(d) < 5)
    return `<span class="plg-same">＝ same as previous 7 days</span>`;
  return `<span class="${d > 0 ? "plg-up" : "plg-down"}">${d > 0 ? "▲" : "▼"} ${fmtDur(Math.abs(d))}</span> <span class="plg-same">vs previous 7 days</span>`;
}
function delta(cur, prev, upGood = true, dec = 0) {
  if (cur == null || prev == null) return "";
  const d = cur - prev;
  if (Math.abs(d) < (dec ? 0.05 : 0.5))
    return `<span class="plg-same">＝ same as previous 7 days</span>`;
  const up = d > 0,
    v = dec ? Math.round(Math.abs(d) * 10) / 10 : Math.round(Math.abs(d));
  return `<span class="${up === upGood ? "plg-up" : "plg-down"}">${up ? "▲" : "▼"} ${v}</span> <span class="plg-same">vs previous 7 days</span>`;
}
function deltaT(cur, prev, upGood = true) {
  if (cur == null || prev == null) return "";
  const d = cur - prev;
  if (Math.abs(d) < 0.05)
    return `<span class="plg-same">＝ same as previous 7 days</span>`;
  const up = d > 0;
  return `<span class="${up === upGood ? "plg-up" : "plg-down"}">${up ? "▲" : "▼"} ${fmtDur(Math.abs(d) * 60)}</span> <span class="plg-same">vs previous 7 days</span>`;
}
let weekText = "";
function renderWeekly() {
  const el = $("#slot-weekly");
  if (!el) return;
  const today = todayKey(),
    keys = keysBack(7),
    cur = weekAgg(keys),
    prev = weekAgg(keysBack(7, addDays(today, -7)));
  const pct = Math.round(cur.score * 100);
  let msg;
  if (!cur.n) msg = "No check‑ins in the last 7 days yet.";
  else if (pct >= 80) msg = "MashaAllah! A flourishing week 🌸";
  else if (pct >= 60) msg = "A good week — keep growing 🌿";
  else if (pct >= 35) msg = "Some growth — small steps count 🌱";
  else msg = "A fresh start is always possible 🌤️";
  let bestK = "",
    bestS = -1;
  keys.forEach((k) => {
    const inf = info(days[k]);
    if (inf.logged && score(inf) >= bestS) {
      bestS = score(inf);
      bestK = k;
    }
  });
  const C = 2 * Math.PI * 34,
    range = `${fmtDM(keys[0])} – ${fmtDM(keys[6])}`;
  const screenTxt =
    cur.screenAvg == null
      ? "—"
      : `${fmtDur(cur.screenAvg * 60)} <span class="plg-s">/day</span>`;
  const gm = sleepGoal().goal * 60;
  const sd = cur.sleepN ? sleepDelta(cur.sleepAvg, prev.sleepAvg) : "";
  const steady =
    cur.bedRange == null
      ? ""
      : cur.bedRange <= 30
        ? "very steady"
        : cur.bedRange <= 60
          ? "fairly steady"
          : "irregular";
  const sleepBlock = [
    tile(
      "😴 Avg sleep",
      cur.sleepN ? fmtDur(cur.sleepAvg) : "—",
      cur.sleepN
        ? `goal ${fmtDur(gm)}${sd ? " · " + sd : ""}`
        : `goal ${fmtDur(gm)} · not logged yet`,
    ),
    tile(
      "⏳ Sleep debt",
      cur.sleepN ? (cur.sleepDebt ? fmtDur(cur.sleepDebt) : "None 🎉") : "—",
      cur.sleepN
        ? `short of goal · ${plural(cur.sleepN, "night")} logged`
        : "no sleep logged yet",
    ),
    tile(
      "🌙 Bedtime",
      cur.bedRange == null ? "—" : "within " + fmtDur(cur.bedRange),
      cur.bedRange == null
        ? "needs 3+ nights"
        : `avg ${fmtClock(cur.bedAvg)} · ${steady}`,
    ),
    tile(
      "🎯 Goal nights",
      `${cur.sleepOk}<span class="plg-s">/7</span>`,
      delta(cur.sleepOk, prev.sleepOk),
    ),
    tile(
      "🌅 Avg wake-up",
      cur.wakeAvg == null ? "—" : fmtClock(cur.wakeAvg),
      cur.sleepN ? `${plural(cur.sleepN, "night")} logged` : "—",
    ),
    tile(
      "🏆 Longest night",
      cur.longest ? fmtDur(cur.longest.m) : "—",
      cur.longest ? fmtShort(cur.longest.k) : "—",
    ),
  ].join("");
  el.innerHTML = `<div class="card plg-x">
    <div class="plg-h"><div><h2 class="plg-t">📋 Weekly report card</h2><div class="plg-s">Last 7 days · ${range}</div></div>
      <button type="button" class="btn btn-ghost" data-act="copy" style="padding:.25rem .7rem;font-size:12px">Copy report</button></div>
    <div class="wk-top">
      <div class="wk-ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" fill="none" stroke-width="8" style="stroke:var(--x-soft)"/><circle cx="40" cy="40" r="34" fill="none" stroke-width="8" stroke-linecap="round" style="stroke:var(--x-b);transition:stroke-dasharray .8s" stroke-dasharray="${C * cur.score} ${C}"/></svg><span>${pct}</span></div>
      <div><div class="wk-msg">${msg}</div><div class="plg-s">Garden score ${delta(pct, Math.round(prev.score * 100))}</div>
        ${bestK ? `<div class="plg-s">Best day: ${fmtShort(bestK)} · ${Math.round(bestS * 100)}%</div>` : ""}
        <div class="plg-s">${plural(cur.n, "day")} logged</div></div>
    </div>
    <div class="plg-tiles t3">
      ${tile("🕌 Salah", `${cur.prayers}<span class="plg-s">/${35 - cur.rest * 5}</span>`, [plural(cur.full, "full day"), cur.rest ? plural(cur.rest, "rest day") : "", cur.rest === prev.rest ? delta(cur.prayers, prev.prayers) : ""].filter(Boolean).join(" · "))}
      ${tile("📚 Study", fmtDur(cur.study * 60), `avg ${fmtDur((cur.study / 7) * 60)}/day · ${deltaT(cur.study, prev.study, true)}`)}
      ${tile("📵 Screen time", screenTxt, `lower is better · ${deltaT(cur.screenAvg, prev.screenAvg, false)}`)}
      ${tile("🍎 Good deeds", cur.deeds, delta(cur.deeds, prev.deeds))}
      ${tile("📖 Quran pages", cur.quran, delta(cur.quran, prev.quran))}
      ${tile("📕 Book pages", cur.pages, delta(cur.pages, prev.pages))}
      ${sleepBlock}
    </div>${HELP}</div>`;
  weekText = [
    `Life Garden — weekly report (${range})`,
    `Garden score: ${pct}%`,
    `Salah: ${cur.prayers}/${35 - cur.rest * 5} (${plural(cur.full, "full day")}${cur.rest ? `, ${plural(cur.rest, "rest day")}` : ""})`,
    `Study: ${fmtDur(cur.study * 60)}`,
    `Screen time: ${cur.screenAvg == null ? "—" : fmtDur(cur.screenAvg * 60) + "/day"}`,
    `Good deeds: ${cur.deeds}`,
    `Quran pages: ${cur.quran}`,
    `Book pages: ${cur.pages}`,
    `Sleep: ${cur.sleepN ? `${fmtDur(cur.sleepAvg)}/night avg · ${cur.sleepOk}/7 nights at goal · debt ${cur.sleepDebt ? fmtDur(cur.sleepDebt) : "none"}` : "—"}`,
  ].join("\n");
}
function renderSleep() {
  const el = $("#slot-sleep");
  if (!el) return;
  const g = sleepGoal(),
    wake = wakeGoal(),
    wm = toMin(wake),
    gm = g.goal * 60;
  const r = days[todayKey()],
    m = sleepMin(r);
  let last, lastSub;
  if (m == null) {
    last = "—";
    lastSub = `not logged yet · add it in <a href="#/admin" style="text-decoration:underline">Check‑in</a>`;
  } else {
    last = fmtDur(m);
    const gap = gm - m;
    lastSub = `${fmt12(r.sleepStart)} → ${fmt12(r.sleepEnd)} · ${gap <= 0 ? `<span class="plg-up">goal reached ✓</span>` : `<span class="plg-down">${fmtDur(gap)} short</span>`}`;
  }
  const who = g.age != null ? "Your age needs" : "Adults need";
  const routine = `${who} ${g.label}. To wake at ${fmtClock(wm)}, sleep between ${fmtClock(wm - g.max * 60)} and ${fmtClock(wm - g.min * 60)} — aim for about ${fmtClock(wm - gm)}.`;
  el.innerHTML = `<div class="card plg-x">
    <div class="plg-h"><div><h2 class="plg-t">😴 Sleep</h2><div class="plg-s">General guidance, not medical advice</div></div></div>
    <div class="plg-tiles">
      ${tile("Sleep goal", fmtDur(gm), `${g.age != null ? "age " + g.age + " · " : ""}needs ${g.label}`)}
      ${tile("Last night", last, lastSub)}
    </div>
    <div class="plg-srow" style="margin-top:.8rem"><span class="plg-s">I want to wake up at</span>${timeSel("goal", wake, "AM", false)}</div>
    <div class="plg-s" style="margin-top:.5rem;font-size:12.5px">${routine}</div>
  </div>`;
}
async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = t;
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/* ==========================================================================
   4) BACKUP (export / import)
   ========================================================================== */
let bmsg = null;
const say = (text, bad = false) => {
  bmsg = { text, bad };
  renderBackup();
};
function ago(k) {
  if (!k) return null;
  const n = Math.round((parseKey(todayKey()) - parseKey(k)) / 864e5);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}
function renderBackup() {
  const el = $("#slot-backup");
  if (!el) return;
  const last = localStorage.getItem(K.backup),
    cnt = Object.values(days).filter((r) => info(r).logged).length;
  const a = ago(last);
  const stale =
    cnt > 0 &&
    (!last || Math.round((parseKey(todayKey()) - parseKey(last)) / 864e5) > 7);
  el.innerHTML = `<div class="card plg-x">
    <div class="plg-h"><div><h2 class="plg-t">💾 Backup</h2>
      <div class="plg-s">Your garden lives on this device. Save a copy now and then, so a lost phone or a deleted app doesn't erase it.</div></div></div>
    <div class="plg-actions">
      <button type="button" class="btn btn-primary" data-act="export">⬇️ Export backup</button>
      <button type="button" class="btn btn-ghost" data-act="import">⬆️ Import backup</button>
    </div>
    <div class="plg-s ${stale ? "plg-warn" : ""}">Last backup: ${a || "never"} · ${plural(cnt, "day")} logged${stale ? " — time for a new backup" : ""}</div>
    ${bmsg ? `<div class="plg-msg ${bmsg.bad ? "bad" : ""}">${bmsg.text}</div>` : ""}
  </div>`;
}
function doExport() {
  const map = parseMap(localStorage.getItem(K.data)),
    n = Object.keys(map).length;
  if (!n) return say("Nothing to back up yet.", true);
  let profile = null;
  try {
    profile = JSON.parse(localStorage.getItem(K.profile));
  } catch {}
  const payload = {
    app: "life-garden",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: map,
    profile,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `life-garden-backup-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  localStorage.setItem(K.backup, todayKey());
  say(`Backup saved (${plural(n, "day")}) ✓ Look in your Downloads folder.`);
}
function cleanDay(k, v) {
  const pr = {};
  PR.forEach((id) => (pr[id] = !!(v.prayers && v.prayers[id])));
  const out = {
    date: k,
    prayers: pr,
    study: clampNum(v.study, 0, 24),
    screen: clampNum(v.screen, 0, 24),
    deeds: Math.round(clampNum(v.deeds, 0, 100)),
    quran: Math.round(clampNum(v.quran, 0, 2000)),
    note: String(v.note || "").slice(0, 120),
    updatedAt: +v.updatedAt || 0,
  };
  const pg = Math.round(clampNum(v.pages, 0, 5000));
  if (pg) out.pages = pg;
  if (TM.test(String(v.sleepStart || ""))) out.sleepStart = v.sleepStart;
  if (TM.test(String(v.sleepEnd || ""))) out.sleepEnd = v.sleepEnd;
  if (v.rest === true) out.rest = true;
  return out;
}
async function doImport(file) {
  if (!file) return;
  if (file.size > 5e6) return say("That file is too large.", true);
  let obj;
  try {
    obj = JSON.parse(await file.text());
  } catch {
    return say("That file is not a valid backup.", true);
  }
  if (
    !obj ||
    obj.app !== "life-garden" ||
    !obj.data ||
    typeof obj.data !== "object"
  )
    return say("That file is not a Life Garden backup.", true);
  const clean = {};
  let n = 0;
  for (const [k, v] of Object.entries(obj.data)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== "object") continue;
    clean[k] = cleanDay(k, v);
    n++;
  }
  if (!n) return say("The backup contains no days.", true);
  const when = String(obj.exportedAt || "").slice(0, 10) || "unknown date";
  if (
    !confirm(
      `Import ${plural(n, "day")} from this backup (exported ${when})?\n\nDays you already have are kept unless the backup has a newer version.`,
    )
  )
    return;
  const local = parseMap(localStorage.getItem(K.data));
  let added = 0,
    upd = 0;
  for (const k of Object.keys(clean)) {
    const cur = local[k];
    if (!cur) {
      local[k] = clean[k];
      added++;
    } else if ((clean[k].updatedAt || 0) > (+cur.updatedAt || 0)) {
      local[k] = clean[k];
      upd++;
    }
  }
  localStorage.setItem(K.data, JSON.stringify(local));
  // profile
  const p = obj.profile;
  if (
    p &&
    typeof p.name === "string" &&
    p.name.trim() &&
    /^\d{4}-\d{2}-\d{2}$/.test(p.dob || "") &&
    ["male", "female", "other"].includes(p.gender)
  ) {
    const np = {
      name: p.name.trim().slice(0, 40),
      dob: p.dob,
      gender: p.gender,
    };
    let cur = null;
    try {
      cur = JSON.parse(localStorage.getItem(K.profile));
    } catch {}
    if (!cur || !cur.name) localStorage.setItem(K.profile, JSON.stringify(np));
    else if (
      (cur.name !== np.name ||
        cur.dob !== np.dob ||
        cur.gender !== np.gender) &&
      confirm(
        `Also replace your profile with the one from the backup (${np.name})?`,
      )
    )
      localStorage.setItem(K.profile, JSON.stringify(np));
  }
  say(`Imported ✓ ${added} new, ${upd} updated. Reloading…`);
  setTimeout(() => location.reload(), 1700);
}

/* ==========================================================================
   5) PAGES INPUT (inside the Check-in form)
   ========================================================================== */
const pg = { date: null, timer: 0, input: null, bar: null, hint: null };
function savePages(date, n) {
  n = Math.max(0, Math.min(5000, Math.round(+n || 0)));
  const all = parseMap(localStorage.getItem(K.data)),
    cur = all[date];
  if (!cur && n === 0) return;
  if (cur && Math.round(num(cur.pages)) === n) return;
  if (cur) {
    cur.pages = n;
    cur.updatedAt = Date.now();
  } else all[date] = { date, pages: n, updatedAt: Date.now() };
  localStorage.setItem(K.data, JSON.stringify(all));
  load();
  renderCharts();
}
function flush() {
  clearTimeout(pg.timer);
  pg.timer = 0;
  if (pg.input && pg.date) savePages(pg.date, pg.input.value);
}
function queue() {
  clearTimeout(pg.timer);
  pagesHint();
  pg.timer = setTimeout(flush, 450);
}
function pagesHint() {
  if (!pg.input || !pg.hint) return;
  const v = Math.max(0, Math.round(+pg.input.value || 0)),
    prev = pagesOf(addDays(pg.date || todayKey(), -1)),
    lab = pg.date === todayKey() ? "yesterday" : "the day before";
  let t, p;
  if (v > prev) {
    t = `Beats ${lab} (${prev}) by ${v - prev} 🌸`;
    p = 100;
  } else if (v === 0 && prev === 0) {
    t = "Add the pages you read in other books";
    p = 0;
  } else if (v === prev) {
    t = `Same as ${lab} (${prev}) — 1 more to beat it`;
    p = (v / (prev + 1)) * 100;
  } else {
    t = `${prev + 1 - v} more to beat ${lab} (${prev})`;
    p = (v / (prev + 1)) * 100;
  }
  pg.hint.textContent = t;
  pg.bar.style.width = clamp(p / 100) * 100 + "%";
}
function syncPages() {
  if (!pg.input) return;
  const d = $("#date")?.value || todayKey();
  if (d !== pg.date) {
    if (pg.date) flush();
    pg.date = d;
    pg.input.value = pagesOf(d) || "";
  } else if (!pg.timer && document.activeElement !== pg.input)
    pg.input.value = pagesOf(d) || "";
  pagesHint();
}
function initPages() {
  const slot = $("#slot-pages");
  if (!slot) return;
  slot.innerHTML = `<div class="plg-x plg-pages">
    <div class="plg-row"><span class="plg-lbl">📕 Other books · pages</span>
      <div class="plg-stepper">
        <button type="button" class="btn btn-ghost" data-d="-1" aria-label="One page less">−</button>
        <input id="pagesInput" class="input" type="number" inputmode="numeric" min="0" max="5000" placeholder="0" aria-label="Pages read today">
        <button type="button" class="btn btn-ghost" data-d="1" aria-label="One page more">+</button>
        <button type="button" class="btn btn-ghost" data-d="10" aria-label="Ten pages more">+10</button>
      </div></div>
    <div class="plg-track"><i id="pagesBar" style="width:0"></i></div>
    <div id="pagesHint" class="plg-hint"></div></div>`;
  pg.input = $("#pagesInput");
  pg.bar = $("#pagesBar");
  pg.hint = $("#pagesHint");
  slot.addEventListener("click", (e) => {
    const b = e.target.closest("[data-d]");
    if (!b) return;
    pg.input.value = Math.max(
      0,
      Math.min(5000, (+pg.input.value || 0) + +b.dataset.d),
    );
    queue();
  });
  pg.input.addEventListener("input", queue);
  pg.input.addEventListener("change", flush);
  pg.input.addEventListener("blur", flush);
  $("#date")?.addEventListener("change", () => setTimeout(syncPages, 0));
  syncPages();
}

/* ==========================================================================
   5b) SLEEP INPUT (inside the Check-in form)
   ========================================================================== */
const slp = { date: null, root: null };
function saveSleep(date, s, e) {
  const all = parseMap(localStorage.getItem(K.data)),
    cur = all[date];
  if (!cur && !s && !e) return;
  if (cur && (cur.sleepStart || "") === s && (cur.sleepEnd || "") === e) return;
  const rec = cur && typeof cur === "object" ? cur : { date };
  if (s) rec.sleepStart = s;
  else delete rec.sleepStart;
  if (e) rec.sleepEnd = e;
  else delete rec.sleepEnd;
  rec.updatedAt = Date.now();
  all[date] = rec;
  localStorage.setItem(K.data, JSON.stringify(all));
  load();
  renderCharts();
}
function sleepUI() {
  if (!slp.root) return;
  const s = readT($('[data-t="bed"]', slp.root)),
    e = readT($('[data-t="wake"]', slp.root));
  const dur = sleepMin({ sleepStart: s, sleepEnd: e }),
    gm = sleepGoal().goal * 60;
  let t, p;
  if (dur == null) {
    t =
      !s && !e
        ? "Set when you went to bed and when you woke up"
        : s && e
          ? "Bedtime and wake-up time are the same"
          : "Add the other time to see your total";
    p = 0;
  } else {
    t =
      dur >= gm
        ? `Goal reached ✓ (${fmtDur(gm)})`
        : `${fmtDur(gm - dur)} more to reach your ${fmtDur(gm)} goal`;
    if (dur > 16 * 60) t += " · double-check AM/PM";
    p = (dur / gm) * 100;
  }
  $("#sleepTotal").innerHTML =
    `Total sleep: <b>${dur == null ? "" : fmtDur(dur)}</b>`;
  $("#sleepHint").textContent = t;
  $("#sleepBar").style.width = clamp(p / 100) * 100 + "%";
}
function commitSleep() {
  const s = readT($('[data-t="bed"]', slp.root)),
    e = readT($('[data-t="wake"]', slp.root));
  saveSleep($("#date")?.value || todayKey(), s, e);
  sleepUI();
}
function syncSleep() {
  if (!slp.root) return;
  const d = $("#date")?.value || todayKey(),
    r = days[d] || {},
    busy = slp.root.contains(document.activeElement);
  if (d !== slp.date || !busy) {
    slp.date = d;
    [
      ["bed", r.sleepStart],
      ["wake", r.sleepEnd],
    ].forEach(([id, v]) => {
      const t = $(`[data-t="${id}"]`, slp.root),
        want = toMin(v) == null ? "" : v;
      if (readT(t) !== want) writeT(t, want);
    });
  }
  sleepUI();
}
function initSleep() {
  const slot = $("#slot-sleep-input");
  if (!slot) return;
  slot.innerHTML = `<div class="plg-x plg-sleep">
    <div class="plg-lbl">😴 Sleep · night before this date</div>
    <div class="plg-srow plg-sleep-time-row">
      <span>Bedtime</span>${timeSel("bed", "", "PM")}
      <span class="plg-sleep-actions">
        <button type="button" class="btn btn-ghost plg-sleep-icon-btn" data-sleep-now="bed" aria-label="Set bedtime to now" title="Sleep now">🌙</button>
        <button type="button" class="btn btn-ghost plg-sleep-icon-btn" data-sleep-reset="bed" aria-label="Reset bedtime" title="Reset bedtime">↺</button>
      </span>
    </div>
    <div class="plg-srow plg-sleep-time-row">
      <span>Woke up</span>${timeSel("wake", "", "AM")}
      <span class="plg-sleep-actions">
        <button type="button" class="btn btn-ghost plg-sleep-icon-btn" data-sleep-now="wake" aria-label="Set wake-up time to now" title="I'm awake">☀️</button>
        <button type="button" class="btn btn-ghost plg-sleep-icon-btn" data-sleep-reset="wake" aria-label="Reset wake-up time" title="Reset wake-up time">↺</button>
      </span>
    </div>
    <div class="plg-srow"><span id="sleepTotal"></span><button type="button" class="btn btn-ghost" data-clear="1" style="padding:.2rem .6rem;font-size:12px">Clear</button></div>
    <div class="plg-track"><i id="sleepBar" style="width:0"></i></div>
    <div id="sleepHint" class="plg-hint"></div></div>`;
  slp.root = slot;
  slot.addEventListener("change", (e) => {
    if (e.target.closest("[data-t]")) commitSleep();
  });
  slot.addEventListener("click", (e) => {
    const quick = e.target.closest("[data-sleep-now]");
    if (quick) {
      const target = quick.dataset.sleepNow;
      const field = $(`[data-t="${target}"]`, slp.root);
      if (!field) return;
      const now = new Date();
      const currentTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      writeT(field, currentTime);
      commitSleep();
      return;
    }
    const reset = e.target.closest("[data-sleep-reset]");
    if (reset) {
      const field = $(`[data-t="${reset.dataset.sleepReset}"]`, slp.root);
      if (!field) return;
      writeT(field, "");
      commitSleep();
      return;
    }
    if (!e.target.closest("[data-clear]")) return;
    slot.querySelectorAll("[data-t]").forEach((t) => writeT(t, ""));
    commitSleep();
  });
  $("#date")?.addEventListener("change", () => setTimeout(syncSleep, 0));
  syncSleep();
}
/* ==========================================================================
   BOOT
   ========================================================================== */
/* ==========================================================================
   6) GUIDE — "How to use" (header button opens a modal)
   ========================================================================== */
const gdRow = (ic, name, txt) =>
  `<li><span class="gd-ri">${ic}</span><div><b>${name}</b><span class="gd-d">${txt}</span></div></li>`;
const gdList = (rows) =>
  `<ul class="gd-list">${rows.map((r) => gdRow(r[0], r[1], r[2])).join("")}</ul>`;
const gdPt = (name, sub, pts) =>
  `<div><span>${name}<small>${sub}</small></span><b>${pts}</b></div>`;

const GUIDE = [
  {
    id: "start",
    nav: "🌱 Start",
    t: "🌱 Welcome to your garden",
    h: `<p>Life Garden turns your daily habits into a living village garden. Pray, study, read, do good, keep your screen time low and rest well — and watch the garden flourish.</p>
      <div class="gd-steps3">
        <div><b>1</b>Set up your profile</div>
        <div><b>2</b>Check in once a day</div>
        <div><b>3</b>Watch your garden grow</div>
      </div>
      <p class="gd-note">🔒 Everything is saved on this phone. No sign-up is needed.</p>`,
  },
  {
    id: "profile",
    nav: "👤 Profile",
    t: "👤 Set up your profile",
    h: `<p>The first time you open the app it asks for your name, date of birth and gender. You can change them any time with the 👤 button in the top bar.</p>
      ${gdList([
        [
          "🙋🏻‍♂️",
          "Your name",
          "Used in your greeting, for example “Good Morning, Muktadir”.",
        ],
        [
          "🎂",
          "Date of birth",
          "Sets your daily sleep goal for your age, and you get a birthday wish on your day. 🎉",
        ],
      ])}
      <button type="button" class="gd-go" data-profile="1">👤 Edit my profile</button>`,
  },
  {
    id: "checkin",
    nav: "✅ Check-in",
    t: "✅ Your daily check-in",
    h: `<p>Tap <b>Check-in</b> at the top. Everything saves by itself, so there is no Save button. Missed a day? Change the date and fill it in. Future dates are not allowed.</p>
      ${gdList([
        [
          "📅",
          "Date",
          "Choose which day you are filling in. It starts on today.",
        ],
        [
          "🕌",
          "Salah",
          "Tap each prayer you prayed: 🌅 Fajr, ☀️ Dhuhr, 🌤️ Asr, 🌇 Maghrib, 🌙 Isha. Tap again to undo. If you are excused from prayer, switch on 🌸 Rest day below the chips (shown for Female and Prefer not to say profiles): prayer is skipped, the rest of the day is scored out of 100, and your streak is not broken.",
        ],
        [
          "📚",
          "Study / reading",
          "Slide to the hours you studied, from 0 to 12 h in steps of 15 minutes.",
        ],
        [
          "📵",
          "Screen time",
          "Slide to your phone and screen hours, from 0 to 14 h. The hint below shows how the garden will react.",
        ],
        [
          "📖",
          "Quran recitation",
          "Slide to the number of Quran pages you recited, from 0 to 40.",
        ],
        [
          "📕",
          "Other books · pages",
          "Type the pages you read, or use −, + and +10. The Quran is not included here.",
        ],
        [
          "😴",
          "Sleep",
          "Pick Bedtime and Woke up with AM/PM. The total appears below, with a bar showing how close you are to your goal. Sleeping past midnight is handled, and the night is saved on the day you woke up.",
        ],
        [
          "🍎",
          "Good deeds / charity",
          "Use − and + to count your good deeds. Add a short note if you like.",
        ],
      ])}
      <a class="gd-go" href="#/admin" data-go="1">Open Check-in →</a>`,
  },
  {
    id: "garden",
    nav: "🌳 Garden",
    t: "🌳 Read your garden",
    h: `<p>The Garden page shows a village that changes with your habits. The sun, moon and sky follow the real time.</p>
      ${gdList([
        [
          "🌸",
          "Flower beds",
          "Each bed is one day. Use 7d, 14d or 30d at the top right of the garden to see more days. Hover or tap a bed to see that day. Today's bed glows softly.",
        ],
        [
          "🕌",
          "Five prayers, five flowers",
          "🌷 Fajr tulip · 🌻 Dhuhr sunflower · 🌼 Asr marigold · 🌹 Maghrib rose · 🌙 Isha moon-flower, which glows at night. A missed prayer stays as bare soil.",
        ],
        [
          "🌳",
          "Knowledge Tree",
          "Your total study hours grow its trunk and branches, from Seedling to Mighty tree. Recent daily study makes the leaves fuller.",
        ],
        ["🍎", "Good deeds", "Every good deed hangs a fruit on the tree."],
        [
          "🌊",
          "Quran River",
          "Quran pages enrich the river with more fish and water lilies. Recite today and blessed rain falls on the tree 💧",
        ],
        [
          "📵",
          "Screen time",
          `A day over ${SCREEN_OK} h grows weeds in that day's bed, and well beyond that its flowers wilt. If your recent days are heavy, leaves turn brown and fall and the clouds turn grey. Low screen time brings butterflies and lush grass 🦋`,
        ],
        [
          "🕒",
          "Time slider",
          "Drag the slider under the garden to preview any hour. Tap Live to return to now. By day cows graze. At night foxes, civets, bats, owls and fireflies appear, and the boat lights its lantern 🏮",
        ],
        [
          "🌱",
          "Sample garden",
          "Until you log your first day, a sample garden is shown so you can see how yours will look.",
        ],
      ])}
      <a class="gd-go" href="#/" data-go="1">Open the Garden →</a>`,
  },
  {
    id: "score",
    nav: "💯 Score",
    t: "💯 How your score works",
    h: `<p>Every day can earn up to <b>100 points</b>.</p>
      <div class="gd-pts">
        ${gdPt("🕌 Each prayer", "up to 50 for all five", "+10")}
        ${gdPt("📚 Study", "10 per hour, full at 2 hours", "up to +20")}
        ${gdPt("📖 Quran", "any pages at all", "+10")}
        ${gdPt("🍎 Good deeds", "at least one", "+10")}
        ${gdPt(`📵 Screen time within ${SCREEN_OK} h`, "only on days you did something", "+10")}
      </div>
      <p>A day with no check-in scores 0. On a 🌸 Rest day prayer is skipped and the rest is scaled to 100. <b>Garden health</b>and the <b>Weekly score</b> are the average of the last 7 days.</p>
      <p class="gd-note">😴 Sleep and 📕 book pages are tracked in your reports, but they are not part of the score.</p>`,
  },
  {
    id: "reports",
    nav: "📋 Reports",
    t: "📋 Reports and progress",
    h: `<p>Scroll down on the Garden page to find your reports.</p>
      ${gdList([
        [
          "📊",
          "Top cards",
          "Garden health ring, prayers today, full-salah streak, study this week, average screen time, good deeds, Quran pages and your Knowledge Tree level.",
        ],
        [
          "🟩",
          "Salah · last 14 days",
          "One coloured square per prayer per day. Grey squares are missed prayers.",
        ],
        [
          "📕",
          "Reading",
          "Bars of pages read per day, for other books. Switch between 7d, 14d and 30d. 🌸 means you beat the day before, and the dashed line is your 7-day average.",
        ],
        [
          "😴",
          "Sleep",
          "Shows your goal for your age, last night's sleep, and a bedtime suggestion for the wake-up time you choose. Ages 6–12 need 9–12 h, 13–17 need 8–10 h, 18–64 need 7–9 h and 65+ need 7–8 h. General guidance, not medical advice.",
        ],
        [
          "📋",
          "Weekly report card",
          "Compares the last 7 days with the 7 before. ▲ and ▼ show the change, green is good and red needs attention. It also shows your best day and a sleep summary: average sleep, sleep debt (hours short of your goal), bedtime steadiness, goal nights, average wake-up and longest night. Tap Copy report to share it as text. Every 7 days the app reminds you when a new report is ready, until you open it.",
        ],
        [
          "🌿",
          "Year in the garden",
          "One dot per day of the year. A darker green dot is a stronger day, and a grey dot means nothing logged. The gold pulsing dot is today, and a ring marks the 1st of each month. Tap or hover a dot to see that day, including your sleep.",
        ],
      ])}`,
  },
  {
    id: "data",
    nav: "💾 Backup",
    t: "💾 Keep your data safe",
    h: `${gdList([
      [
        "📱",
        "Saved on this phone",
        "Every change is saved automatically in this browser. Uninstalling the app or clearing site data erases it.",
      ],
      [
        "⬇️",
        "Export backup",
        "Use the Backup card at the bottom of Check-in. It saves a file to your Downloads folder. The card tells you when it is time for a new one.",
      ],
      [
        "⬆️",
        "Import backup",
        "Pick a backup file to restore it. Days you already have are kept unless the backup has a newer version.",
      ],
      [
        "🗑️",
        "Reset all data",
        "Deletes everything on this phone and cannot be undone. Export a backup first.",
      ],
      [
        "📴",
        "Works offline",
        "After the first load, the app opens without internet.",
      ],
    ])}`,
  },
  {
    id: "install",
    nav: "📲 Install",
    t: "📲 Install it on your phone",
    h: `${gdList([
      [
        "🤖",
        "Android (Chrome)",
        "Open the ⋮ menu, then choose Add to Home screen or Install app.",
      ],
      [
        "📱",
        "iPhone (Safari)",
        "Tap the Share button, then Add to Home Screen.",
      ],
      [
        "💻",
        "Computer",
        "In Chrome or Edge, click the install icon in the address bar.",
      ],
      ["🌙", "Dark mode", "Tap 🌙 or ☀️ in the top bar to switch the look."],
      [
        "⏱️",
        "A daily habit",
        "Check in once at the end of the day. It takes about a minute.",
      ],
    ])}`,
  },
];

function initGuide() {
  const btn = $("#guideBtn");
  if (!btn || $("#plg-guide")) return;
  const m = document.createElement("div");
  m.id = "plg-guide";
  m.className = "gd-modal";
  m.setAttribute("role", "dialog");
  m.setAttribute("aria-modal", "true");
  m.setAttribute("aria-labelledby", "gdTitle");
  m.innerHTML = `<div class="gd-box">
    <div class="gd-head">
      <div class="gd-top">
        <div><h2 id="gdTitle" class="gd-title">🧭 How to use Life Garden</h2><div class="gd-sub">Everything you need, from A to Z</div></div>
        <button type="button" class="gd-x" data-x="1" aria-label="Close guide">✕</button>
      </div>
      <div class="gd-nav">${GUIDE.map((g, i) => `<button type="button" data-i="${i}">${g.nav}</button>`).join("")}</div>
    </div>
    <div class="gd-body">${GUIDE.map((g, i) => `<section class="gd-sec" id="gd-${g.id}"><div class="gd-sh"><span class="gd-num">${i + 1}</span><h3>${g.t}</h3></div>${g.h}</section>`).join("")}</div>
    <div class="gd-foot"><button type="button" class="btn btn-primary" data-x="1">Got it 🌱</button></div>
  </div>`;
  document.body.appendChild(m);

  const body = $(".gd-body", m),
    nav = $(".gd-nav", m),
    chips = [...nav.querySelectorAll("button")],
    secs = [...body.querySelectorAll(".gd-sec")],
    closeBtn = $(".gd-x", m);
  let prevOverflow = "",
    curChip = -1;
  const isOpen = () => m.classList.contains("open");

  function spy() {
    const y = body.scrollTop + 60;
    let cur = 0;
    secs.forEach((s, i) => {
      if (s.offsetTop <= y) cur = i;
    });
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4)
      cur = secs.length - 1;
    if (cur === curChip) return;
    curChip = cur;
    chips.forEach((c, i) => c.classList.toggle("on", i === cur));
    const c = chips[cur];
    nav.scrollLeft = c.offsetLeft - nav.clientWidth / 2 + c.clientWidth / 2;
  }
  function open() {
    if (isOpen()) return;
    prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    m.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    body.scrollTop = 0;
    curChip = -1;
    spy();
    setTimeout(() => closeBtn.focus(), 30);
  }
  function close(refocus = true) {
    if (!isOpen()) return;
    m.classList.remove("open");
    document.body.style.overflow = prevOverflow;
    btn.setAttribute("aria-expanded", "false");
    if (refocus) btn.focus();
  }

  btn.addEventListener("click", open);
  body.addEventListener("scroll", spy, { passive: true });
  m.addEventListener("click", (e) => {
    if (e.target === m || e.target.closest("[data-x]")) return close();
    const c = e.target.closest("[data-i]");
    if (c) {
      const s = secs[+c.dataset.i];
      if (s)
        body.scrollTo({
          top: Math.max(0, s.offsetTop - 4),
          behavior: "smooth",
        });
      return;
    }
    if (e.target.closest("[data-go]")) return close(false);
    if (e.target.closest("[data-profile]")) {
      close(false);
      $("#profileBtn")?.click();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    if (e.key === "Escape") {
      e.preventDefault();
      return close();
    }
    if (e.key !== "Tab") return;
    const f = [...m.querySelectorAll("button,a[href]")].filter(
      (x) => x.getClientRects().length,
    );
    if (!f.length) return;
    const first = f[0],
      last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}

/* ---------- 8) PICKERS: date opens on click, sliders move only by dragging the thumb ---------- */
function initPickers() {
  if (document.getElementById("plg-picker-css")) return;
  const st = document.createElement("style");
  st.id = "plg-picker-css";
  st.textContent =
    "#date{cursor:pointer}" + "#study,#screen,#quran{touch-action:pan-y}";
  document.head.appendChild(st);

  // 1) date: a click anywhere in the box opens the calendar (mouse devices only)
  const dt = $("#date");
  if (dt && typeof dt.showPicker === "function") {
    dt.addEventListener("click", (e) => {
      if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
      const r = dt.getBoundingClientRect();
      if (e.clientX > r.right - 40) return; // the native icon handles itself
      try {
        dt.showPicker();
      } catch (err) {}
    });
  }

  // 2) sliders: ignore any gesture that does not start on the thumb
  const IDS = ["study", "screen", "quran"];
  const THUMB = 8,
    REACH = 24;
  let guard = null,
    clearT = 0;
  document.addEventListener(
    "pointerdown",
    (e) => {
      const el = e.target;
      if (!el || el.type !== "range" || !IDS.includes(el.id)) return;
      clearTimeout(clearT);
      const r = el.getBoundingClientRect();
      const min = +el.min || 0,
        max = +el.max || 100;
      const f = max > min ? (el.value - min) / (max - min) : 0;
      const tx = THUMB + f * (r.width - THUMB * 2);
      const near = Math.abs(e.clientX - r.left - tx) <= REACH;
      guard = near ? null : { el, val: el.value };
    },
    true,
  );
  const release = () => {
    clearTimeout(clearT);
    clearT = setTimeout(() => (guard = null), 350);
  };
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", release, true);
  document.addEventListener(
    "input",
    (e) => {
      if (!guard || e.target !== guard.el) return;
      e.stopImmediatePropagation();
      guard.el.value = guard.val;
    },
    true,
  );
}

/* ---------- 9) WEEKLY REPORT PROMPT: after 7 days, ask to view the report until the button is pressed ---------- */
function initReportPrompt() {
  if (document.getElementById("plg-report")) return;
  const KEY = "plg-report-seen";
  const today = todayKey();
  const seen = localStorage.getItem(KEY);
  // first run (or bad value): start counting from today, no modal now
  if (!/^\d{4}-\d{2}-\d{2}$/.test(seen || "") || seen > today) {
    localStorage.setItem(KEY, today);
    return;
  }
  const gap = Math.round((parseKey(today) - parseKey(seen)) / 864e5);
  if (gap < 7) return;
  if (!Object.values(days).some((r) => info(r).logged)) return;

  const st = document.createElement("style");
  st.id = "plg-report-css";
  st.textContent =
    ".rp-modal{position:fixed;inset:0;z-index:66;display:none;align-items:center;justify-content:center;padding:1rem;background:rgba(15,23,42,.6);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}" +
    ".rp-modal.open{display:flex}" +
    ".rp-box{position:relative;width:100%;max-width:380px;text-align:center;padding:1.6rem 1.3rem 1.3rem;border-radius:1.5rem;background:#fff;color:#0f172a;border:1px solid rgba(15,23,42,.1);box-shadow:0 25px 60px rgba(0,0,0,.35)}" +
    ".dark .rp-box{background:#0f172a;color:#f1f5f9;border-color:rgba(255,255,255,.12)}" +
    ".rp-x{position:absolute;top:.6rem;right:.6rem;width:2rem;height:2rem;border:0;border-radius:50%;background:rgba(100,116,139,.15);color:inherit;font-size:1rem;cursor:pointer}" +
    ".rp-ic{font-size:2.6rem;line-height:1}" +
    ".rp-t{margin:.6rem 0 .3rem;font-size:1.3rem;font-weight:800}" +
    ".rp-p{margin:0 0 1.1rem;font-size:14px;line-height:1.55;color:#64748b}" +
    ".dark .rp-p{color:#94a3b8}" +
    ".rp-go{display:block;width:100%;padding:.7rem 1rem;border:0;border-radius:14px;background:#10b981;color:#fff;font-size:15px;font-weight:800;cursor:pointer}" +
    "#slot-weekly{scroll-margin-top:72px}";
  document.head.appendChild(st);

  const m = document.createElement("div");
  m.id = "plg-report";
  m.className = "rp-modal";
  m.setAttribute("role", "dialog");
  m.setAttribute("aria-modal", "true");
  m.setAttribute("aria-labelledby", "rpTitle");
  m.innerHTML = `<div class="rp-box">
    <button type="button" class="rp-x" data-x="1" aria-label="Close">✕</button>
    <div class="rp-ic">📋</div>
    <h2 id="rpTitle" class="rp-t">Your weekly report is ready</h2>
    <p class="rp-p">A new week has passed. See how your garden grew over the last 7 days.</p>
    <button type="button" class="rp-go" data-view="1">View report</button>
  </div>`;
  document.body.appendChild(m);

  let prevOv = "";
  const isOpen = () => m.classList.contains("open");
  function open() {
    if (isOpen()) return;
    prevOv = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    m.classList.add("open");
    setTimeout(() => $(".rp-go", m).focus(), 30);
  }
  function close() {
    if (!isOpen()) return;
    m.classList.remove("open");
    document.body.style.overflow = prevOv;
  }
  function view() {
    localStorage.setItem(KEY, todayKey());
    close();
    const go = () =>
      $("#slot-weekly")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (location.hash.startsWith("#/admin")) {
      location.hash = "#/";
      setTimeout(go, 300);
    } else setTimeout(go, 60);
  }
  m.addEventListener("click", (e) => {
    if (e.target.closest("[data-view]")) return view();
    if (e.target === m || e.target.closest("[data-x]")) close();
  });
  document.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    if (e.key === "Escape") {
      e.preventDefault();
      return close();
    }
    if (e.key !== "Tab") return;
    const f = [...m.querySelectorAll("button")];
    const first = f[0],
      last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  // wait a moment so the profile popup (if any) has opened; then skip if it is open
  setTimeout(() => {
    const pm = $("#profileModal");
    if (pm && !pm.classList.contains("hidden")) return;
    if ($("#plg-guide")?.classList.contains("open")) return;
    open();
  }, 700);
}

function renderCharts() {
  [renderYear, renderReading, renderSleep, renderWeekly, renderBackup].forEach(
    safe,
  );
}
function tick() {
  const r = localStorage.getItem(K.data);
  if (r !== raw || tick.day !== todayKey()) {
    tick.day = todayKey();
    load();
    renderCharts();
  }
  safe(syncPages);
  safe(syncSleep);
}
(function boot() {
  injectCss();
  load();
  tick.day = todayKey();
  renderCharts();
  safe(initPages);
  safe(initSleep);
  safe(initGuide);
  safe(initPickers);
  safe(initReportPrompt);
  $("#slot-sleep")?.addEventListener("change", (e) => {
    const t = e.target.closest('[data-t="goal"]');
    if (!t) return;
    const v = readT(t);
    if (v) localStorage.setItem(K.wake, v);
    renderSleep();
  });

  const bind = (sel, fn) => {
    const e = $(sel);
    if (!e) return;
    ["mouseover", "click"].forEach((t) =>
      e.addEventListener(t, (ev) => {
        const n = ev.target.closest("[data-k]");
        if (n && e.contains(n)) fn(n.dataset.k);
      }),
    );
  };
  bind("#slot-year", (k) => {
    const d = $("#yrDetail");
    if (d) d.textContent = describe(k);
  });
  bind("#slot-reading", (k) => {
    const d = $("#bkDetail");
    if (d) d.textContent = bookDetail(k);
  });
  $("#slot-reading")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-n]");
    if (!b) return;
    localStorage.setItem(K.range, b.dataset.n);
    renderReading();
  });
  $("#slot-weekly")?.addEventListener("click", async (e) => {
    const b = e.target.closest('[data-act="copy"]');
    if (!b) return;
    const ok = await copyText(weekText);
    b.textContent = ok ? "Copied ✓" : "Copy failed";
    setTimeout(() => {
      if (b.isConnected) b.textContent = "Copy report";
    }, 1600);
  });

  const fileIn = document.createElement("input");
  fileIn.type = "file";
  fileIn.accept = ".json,application/json";
  fileIn.hidden = true;
  fileIn.addEventListener("change", () => {
    const f = fileIn.files[0];
    fileIn.value = "";
    doImport(f);
  });
  document.body.appendChild(fileIn);
  $("#slot-backup")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    bmsg = null;
    if (b.dataset.act === "export") doExport();
    else if (b.dataset.act === "import") fileIn.click();
  });

  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(() => {
      const y = $("#slot-year"),
        r = $("#slot-reading");
      if (y && y.clientWidth && colsFor(y.clientWidth) !== yearCols)
        safe(renderYear);
      if (r && r.clientWidth && Math.abs(r.clientWidth - readSlotW) > 6)
        safe(renderReading);
    });
    ["#slot-year", "#slot-reading"].forEach((s) => {
      const e = $(s);
      if (e) ro.observe(e);
    });
  }
  setInterval(tick, 600);
  addEventListener("storage", tick);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
    else tick();
  });
  addEventListener("pagehide", flush);
})();

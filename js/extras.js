import { CONFIG } from "./config.js";
import { dayScore, weekHealth, SCORE_TEXT } from "./score.js";
const K = {
  data: "plg-data-v1",
  profile: "plg-profile-v1",
  range: "plg-books-range",
  backup: "plg-last-backup",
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
  const prayers = PR.filter((k) => p[k]).length,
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
  if (!d.logged) return `${head} · nothing logged`;
  return `${head} · 🕌 ${d.prayers}/5 · 📚 ${+d.study.toFixed(2)} h · 📵 ${+d.screen.toFixed(2)} h · 🍎 ${d.deeds} · 📖 ${d.quran}${d.pages ? ` · 📕 ${d.pages}` : ""}`;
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
  let dots = "",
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
      cls = i === doy ? "yr-today" : "yr-l" + level(inf);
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
  return {
    n: lg.length,
    prayers: sum(ds, (d) => d.prayers),
    full: ds.filter((d) => d.prayers === 5).length,
    study: sum(ds, (d) => d.study),
    screenAvg: lg.length ? sum(lg, (d) => d.screen) / lg.length : null,
    deeds: sum(ds, (d) => d.deeds),
    quran: sum(ds, (d) => d.quran),
    pages: sum(ds, (d) => d.pages),
    score: weekHealth(ds, SCREEN_OK) / 100,
  };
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
      : `${r1(cur.screenAvg)} <span class="plg-s">h/day</span>`;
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
      ${tile("🕌 Salah", `${cur.prayers}<span class="plg-s">/35</span>`, `${plural(cur.full, "full day")} · ${delta(cur.prayers, prev.prayers)}`)}
      ${tile("📚 Study", `${r1(cur.study)} <span class="plg-s">h</span>`, `avg ${r1(cur.study / 7)} h/day · ${delta(cur.study, prev.study, true, 1)}`)}
      ${tile("📵 Screen time", screenTxt, `lower is better · ${delta(cur.screenAvg, prev.screenAvg, false, 1)}`)}
      ${tile("🍎 Good deeds", cur.deeds, delta(cur.deeds, prev.deeds))}
      ${tile("📖 Quran pages", cur.quran, delta(cur.quran, prev.quran))}
            ${tile("📕 Book pages", cur.pages, delta(cur.pages, prev.pages))}
    </div>${HELP}</div>`;
  weekText = [
    `Life Garden — weekly report (${range})`,
    `Garden score: ${pct}%`,
    `Salah: ${cur.prayers}/35 (${plural(cur.full, "full day")})`,
    `Study: ${r1(cur.study)} h`,
    `Screen time: ${cur.screenAvg == null ? "—" : r1(cur.screenAvg) + " h/day"}`,
    `Good deeds: ${cur.deeds}`,
    `Quran pages: ${cur.quran}`,
    `Book pages: ${cur.pages}`,
  ].join("\n");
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
   BOOT
   ========================================================================== */
function renderCharts() {
  [renderYear, renderReading, renderWeekly, renderBackup].forEach(safe);
}
function tick() {
  const r = localStorage.getItem(K.data);
  if (r !== raw || tick.day !== todayKey()) {
    tick.day = todayKey();
    load();
    renderCharts();
  }
  safe(syncPages);
}
(function boot() {
  injectCss();
  load();
  tick.day = todayKey();
  renderCharts();
  safe(initPages);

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

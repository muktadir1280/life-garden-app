/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/reading.js — পড়ার চার্ট
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { tile } from "./styles.js";
import { clamp, todayKey, parseKey, addDays, keysBack, fmtLong, fmtShort, fmtDM, r1, sum, num, plural } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { K } from "./keys.js";
import { days, pagesOf } from "./store.js";

export const readRange = () => {
  const n = +localStorage.getItem(K.range);
  return [7, 14, 30].includes(n) ? n : 14;
};
export const niceMax = (v) => {
  for (const m of [
    4, 6, 10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500,
    600, 800, 1000, 1500, 2000, 3000, 5000,
  ])
    if (v <= m) return m;
  return Math.ceil(v / 1000) * 1000;
};
export function bookStreak() {
  let k = todayKey(),
    n = 0;
  if (!pagesOf(k)) k = addDays(k, -1);
  while (pagesOf(k) > 0 && n < 4000) {
    n++;
    k = addDays(k, -1);
  }
  return n;
}
export function bookDetail(k) {
  const v = pagesOf(k),
    prev = pagesOf(addDays(k, -1));
  return `${fmtLong(k)} · ${plural(v, "page")}${v > 0 && v > prev ? " · beat the day before 🌸" : ""}`;
}
export function chartSVG(keys, W) {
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
export let readSlotW = 0;
export function renderReading() {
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

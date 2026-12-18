/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/year.js — বছরের হিটম্যাপ
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { tile } from "./styles.js";
import { fmtKey, todayKey, fmtLong, fmtShort, isLeap, dayOfYear } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { days, info, score, level, describe } from "./store.js";

export let yearCols = 0;
export const colsFor = (w) => {
  const i = w - 40;
  return i < 420 ? 20 : i < 620 ? 25 : i < 820 ? 30 : 36;
};
export function renderYear() {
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

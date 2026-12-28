/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/pages.js — পড়ার পাতা ট্র্যাকিং
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { clamp, todayKey, addDays, num } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { K } from "./keys.js";
import { parseMap, load, pagesOf, renderCharts } from "./store.js";

export const pg = { date: null, timer: 0, input: null, bar: null, hint: null };
export function savePages(date, n) {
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
export function flush() {
  clearTimeout(pg.timer);
  pg.timer = 0;
  if (pg.input && pg.date) savePages(pg.date, pg.input.value);
}
export function queue() {
  clearTimeout(pg.timer);
  pagesHint();
  pg.timer = setTimeout(flush, 450);
}
export function pagesHint() {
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
export function syncPages() {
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
export function initPages() {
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

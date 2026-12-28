/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/sleep.js — ঘুমের ইনপুট UI
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { clamp, todayKey } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { K } from "./keys.js";
import {
  toMin,
  fmtDur,
  sleepMin,
  sleepGoal,
  timeSel,
  readT,
  writeT,
} from "./time.js";
import { days, parseMap, load, renderCharts } from "./store.js";
import { GUIDE } from "../data/guide.js";

export const slp = { date: null, root: null };
export function saveSleep(date, s, e) {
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
export function sleepUI() {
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
export function commitSleep() {
  const s = readT($('[data-t="bed"]', slp.root)),
    e = readT($('[data-t="wake"]', slp.root));
  saveSleep($("#date")?.value || todayKey(), s, e);
  sleepUI();
}
export function syncSleep() {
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
export function initSleep() {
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
      const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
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

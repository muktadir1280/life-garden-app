/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/weekly.js — সাপ্তাহিক রিপোর্ট ও ঘুম
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { tile } from "./styles.js";
import { todayKey, addDays, keysBack, fmtShort, fmtDM, sum, plural } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { weekHealth } from "../score.js";
import { toMin, fmtClock, fmt12, fmtDur, sleepMin, sleepGoal, wakeGoal, timeSel } from "./time.js";
import { SCREEN_OK, HELP, days, info, score } from "./store.js";

export function weekAgg(keys) {
  const ds = keys.map((k) => info(days[k])),
    lg = ds.filter((d) => d.logged);
  const gm = sleepGoal().goal * 60;
  const sn = keys
    .map((k) => ({
      k,
      m: sleepMin(days[k]),
      b: toMin(days[k]?.sleepStart),
      w: toMin(days[k]?.sleepEnd) }))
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
    longest };
}
export function sleepDelta(cur, prev) {
  if (cur == null || prev == null) return "";
  const d = cur - prev;
  if (Math.abs(d) < 5)
    return `<span class="plg-same">＝ same as previous 7 days</span>`;
  return `<span class="${d > 0 ? "plg-up" : "plg-down"}">${d > 0 ? "▲" : "▼"} ${fmtDur(Math.abs(d))}</span> <span class="plg-same">vs previous 7 days</span>`;
}
export function delta(cur, prev, upGood = true, dec = 0) {
  if (cur == null || prev == null) return "";
  const d = cur - prev;
  if (Math.abs(d) < (dec ? 0.05 : 0.5))
    return `<span class="plg-same">＝ same as previous 7 days</span>`;
  const up = d > 0,
    v = dec ? Math.round(Math.abs(d) * 10) / 10 : Math.round(Math.abs(d));
  return `<span class="${up === upGood ? "plg-up" : "plg-down"}">${up ? "▲" : "▼"} ${v}</span> <span class="plg-same">vs previous 7 days</span>`;
}
export function deltaT(cur, prev, upGood = true) {
  if (cur == null || prev == null) return "";
  const d = cur - prev;
  if (Math.abs(d) < 0.05)
    return `<span class="plg-same">＝ same as previous 7 days</span>`;
  const up = d > 0;
  return `<span class="${up === upGood ? "plg-up" : "plg-down"}">${up ? "▲" : "▼"} ${fmtDur(Math.abs(d) * 60)}</span> <span class="plg-same">vs previous 7 days</span>`;
}
export let weekText = "";
export function renderWeekly() {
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
export function renderSleep() {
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
export async function copyText(t) {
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

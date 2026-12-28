/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/store.js — শেয়ার্ড স্টেট (লাইভ বাইন্ডিং) ও দিনের তথ্য
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { todayKey, fmtLong, num } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { dayScore, SCORE_TEXT } from "../score.js";
import { CONFIG } from "../config.js";
import { K } from "./keys.js";
import { PRAYERS } from "../data/prayers.js";
import { fmtDur, sleepMin } from "./time.js";
import { CSS } from "./styles.js";

/** কাঁচা localStorage মান — load() হালনাগাদ করে; ইমপোর্টকারীরা লাইভ মান পায়। */

/** নামাজের আইডি (PRAYERS থেকে — হার্ডকোড নয়, ধাপ ২-এর ডেটা-ড্রিভেন কাঠামো) */
export const PR = PRAYERS.map((p) => p.id);

/** স্ক্রিন টাইমের সীমা (config.js → screenOk), না থাকলে ৩ ঘণ্টা */
export const SCREEN_OK = Number.isFinite(+CONFIG?.screenOk) ? +CONFIG.screenOk : 3;

/** স্কোরের ব্যাখ্যা (score.js থেকে) */
export const HELP = `<details class="plg-help"><summary>How is this calculated?</summary><div>${SCORE_TEXT}</div></details>`;

/** নিরাপদে চালানো — একটি রিপোর্ট ভাঙলে বাকিগুলো চলবে @param {() => void} f */
// গ্রাফ/কার্ড আবার আঁকার হুক। renderCharts আসলে ui/reports/init.js-এ থাকে, আর সেই ফাইল
// sleep.js/pages.js-কে import করে — উল্টো import করলে চক্র (circular import) হতো।
// তাই init.js চালু হওয়ার সময় নিজের renderCharts এখানে নিবন্ধন করে; বাকিরা এখান থেকে ডাকে।
let chartsFn = () => {};
export const setCharts = (fn) => {
  chartsFn = typeof fn === "function" ? fn : () => {};
};
export const renderCharts = () => chartsFn();

export const safe = (f) => {
  try {
    f();
  } catch (e) {
    console.warn("[extras]", e);
  }
};

export let raw = null;
/** তারিখ-কী → দিনের রেকর্ড। */
export let days = {};


export function parseMap(s) {
  try {
    const m = JSON.parse(s);
    return m && typeof m === "object" && !Array.isArray(m) ? m : {};
  } catch {
    return {};
  }
}
export function load() {
  raw = localStorage.getItem(K.data);
  days = parseMap(raw);
}
export function info(r) {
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
    sleep: sleepMin(x) };
}
export const pagesOf = (k) => Math.round(num(days[k]?.pages));
/** একদিনের স্কোর 0..1 — ফর্মুলা js/score.js-এ (app.js-এর Garden Health-ও ওটাই ব্যবহার করে) */
export function score(d) {
  return dayScore(d, SCREEN_OK) / 100;
}
export function level(d) {
  if (!d.logged) return 0;
  const s = score(d);
  return s < 0.25 ? 1 : s < 0.5 ? 2 : s < 0.75 ? 3 : 4;
}
export function describe(k) {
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

/* @ts-check */
/* ==========================================================================
   ধাপ ২ — core/stats.js
   বিশুদ্ধ ডেটা-মডেল ও পরিসংখ্যান: কোনো DOM নেই, কোনো সাইড-ইফেক্ট নেই →
   টেস্ট করা যায়, নতুন ফিচারে রিইউজ করা যায়।

   Firestore আকৃতি: users/{ownerUid}/days/{YYYY-MM-DD}
   { date, prayers:{fajr,dhuhr,asr,maghrib,isha}, study(h), screen(h), deeds(n), quran(pages), note }
   ========================================================================== */

import { CONFIG } from "../config.js";
import { weekHealth } from "../score.js";
import { PRAYERS, prayerCount } from "../data/prayers.js";
import { clamp, lastKeys } from "../lib/util.js";

export { prayerCount };

/**
 * কাঁচা রেকর্ডকে একটি পরিষ্কার দিন-অবজেক্টে রূপান্তর (সব ফিল্ড ধরে রেখে)।
 * @param {any} raw @param {string} date
 */
export function normalize(raw, date) {
  const prayers = {};
  PRAYERS.forEach((p) => (prayers[p.id] = !!raw?.prayers?.[p.id]));
  return {
    date,
    logged:
      !!raw &&
      !(
        (raw.sleepStart || raw.sleepEnd || raw.rest) &&
        isBlankDay({
          ...raw,
          sleepStart: "",
          sleepEnd: "",
          rest: false,
          prayers: raw.rest ? {} : raw.prayers,
        })
      ),
    prayers,
    study: +raw?.study || 0,
    screen: +raw?.screen || 0,
    deeds: +raw?.deeds || 0,
    quran: +raw?.quran || 0,
    note: raw?.note || "",
    rest: raw?.rest === true,
  };
}

/**
 * কাঁচা ইতিহাস থেকে বাগানের জন্য যা যা লাগে তা বের করে।
 * @param {Record<string, any>} map
 * @param {number} range
 */
export function deriveState(map, range) {
  const list = lastKeys(range).map((k) => normalize(map[k], k));
  const totalStudy = Object.values(map).reduce((a, d) => a + (+d.study || 0), 0);
  const recent = list.filter((d) => d.logged).slice(-3);
  const avgScreen = recent.length
    ? recent.reduce((a, d) => a + d.screen, 0) / recent.length
    : null;
  const last7 = list.slice(-7);
  const avgStudy = last7.reduce((a, d) => a + d.study, 0) / last7.length;
  return {
    list,
    totalStudy,
    g: 0.1 + 0.9 * clamp(Math.sqrt(totalStudy / 150)), // tree growth 0.1 → 1
    dens: 1 + 4 * clamp(avgStudy / 3), // leaves per branch tip
    wilt: avgScreen == null ? 0 : clamp((avgScreen - 3.5) / 4.5), // 0 clean → 1 wilted
    lush: avgScreen == null ? 0.25 : clamp((3 - avgScreen) / 2.5), // butterflies, extra grass
    fruits: list.reduce((a, d) => a + d.deeds, 0),
    quran: list.reduce((a, d) => a + d.quran, 0),
    todayQuran: list[list.length - 1].quran,
  };
}

/** খালি বাগানের অবস্থা (নতুন ব্যবহারকারীর ফ্রেশ স্টার্ট)। */
export const emptyState = () => ({
  list: [],
  totalStudy: 0,
  g: 0.1,
  dens: 1,
  wilt: 0,
  lush: 0.25,
  fruits: 0,
  quran: 0,
  todayQuran: 0,
});

/**
 * একটা দিনে কোনো আসল তথ্য নেই (সব শূন্য/ফাঁকা)?
 * @param {any} r
 * @returns {boolean}
 */
export const isBlankDay = (r) =>
  !r ||
  (!PRAYERS.some((p) => r.prayers?.[p.id]) &&
    !(+r.study > 0) &&
    !(+r.screen > 0) &&
    !(+r.deeds > 0) &&
    !(+r.quran > 0) &&
    !(+r.pages > 0) &&
    !r.sleepStart &&
    !r.sleepEnd &&
    !r.rest &&
    !String(r.note || "").trim());

/**
 * গত ৭ দিনের সারসংক্ষেপ ও স্বাস্থ্য।
 * @param {Record<string, any>} map
 */
export function weekStats(map) {
  const w = lastKeys(7).map((k) => normalize(map[k], k));
  const logged = w.filter((d) => d.logged);
  const sum = (f) => w.reduce((a, d) => a + f(d), 0);
  const avgScreen = logged.length
    ? logged.reduce((a, d) => a + d.screen, 0) / logged.length
    : 0;
  const pr = sum(prayerCount) / 35,
    st = clamp(sum((d) => d.study) / 7 / 3),
    sc = logged.length ? clamp(1 - (avgScreen - 2) / 5) : 0,
    dd = clamp(sum((d) => d.deeds) / 7);
  const keys = lastKeys(120).reverse();
  let streak = 0,
    i = 0;
  const t0 = normalize(map[keys[0]], keys[0]);
  if (!t0.rest && prayerCount(t0) < 5) i = 1;
  for (; i < keys.length; i++) {
    const dk = normalize(map[keys[i]], keys[i]);
    if (dk.rest) continue;
    if (prayerCount(dk) === 5) streak++;
    else break;
  }
  return {
    today: w[6],
    streak,
    avgScreen,
    study: sum((d) => d.study),
    deeds: sum((d) => d.deeds),
    quran: sum((d) => d.quran),
    health: weekHealth(
      w.map((d) => ({ ...d, prayers: prayerCount(d) })),
      CONFIG.screenOk,
    ),
  };
}



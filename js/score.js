/* ==========================================================================
   score.js — "১০০ পয়েন্টের দিন"। ফর্মুলা শুধু এই ফাইলেই লেখা।
   বদলাতে চাইলে শুধু এখানে বদলালেই Garden Health, Weekly ring,
   বছরের ডট ও Best day — সব একসাথে বদলাবে।
   ========================================================================== */

export const SCORE_TEXT =
  "Each prayer 10 · Study 10 per hour (max 20) · Quran 10 · Good deed 10 · " +
  "Screen time within limit 10 (only on days you did something) · " +
  "A day with no check-in scores 0 · " +
  "On a rest day prayer is skipped and the rest is scaled to 100 · " +
  "The weekly score is the average of 7 days";

const n = (v) => {
  v = +v;
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/**
 * একদিনের স্কোর, 0..100।
 * d = { logged, prayers (সংখ্যা, 0-5), study, screen, deeds, quran }
 */
export function dayScore(d, screenOk = 3) {
  if (!d || !d.logged) return 0; // এন্ট্রি নেই = ০
  const rest = d.rest === true;
  const prayers = rest ? 0 : Math.min(5, Math.round(n(d.prayers)));
  const pts =
    prayers * 10 + // নামাজ: প্রতি ওয়াক্ত ১০ (সর্বোচ্চ ৫০)
    Math.min(n(d.study), 2) * 10 + // Study: প্রতি ঘণ্টা ১০, ২ ঘণ্টায় পূর্ণ (২০)
    (n(d.deeds) > 0 ? 10 : 0) + // ভালো কাজ: অন্তত একটা
    (n(d.quran) > 0 ? 10 : 0); // Quran: যেকোনো পৃষ্ঠা
  // স্ক্রিনের ১০ পয়েন্ট শুধু তখনই, যদি ওই দিন অন্তত একটা কাজ করা হয়
  const screen = pts > 0 && n(d.screen) <= screenOk ? 10 : 0;
  return rest ? Math.min(100, Math.round((pts + screen) * 2)) : pts + screen;
}

/** ৭ (বা যত দিনের) তালিকার গড় স্কোর, পূর্ণ সংখ্যায় 0..100 */
export function weekHealth(list, screenOk = 3) {
  if (!list || !list.length) return 0;
  const total = list.reduce((a, d) => a + dayScore(d, screenOk), 0);
  return Math.round(total / list.length);
}

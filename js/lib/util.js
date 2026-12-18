/* @ts-check */
/* ==========================================================================
   ধাপ ২ — lib/util.js
   বিশুদ্ধ সহায়ক ফাংশন: কোনো DOM, কোনো স্টেট নেই → যেকোনো জায়গায় import করে ব্যবহার করা যায়।
   (আগে এগুলো js/app.js-এর শুরুতে ছিল; একই কোড, শুধু জায়গা বদল।)
   ========================================================================== */

/** @param {number} v @param {number} [a] @param {number} [b] */
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** @param {number} a @param {number} b @param {number} t */
export const lerp = (a, b, t) => a + (b - a) * t;

/** RGB অ্যারে দুটির মধ্যে মিশ্রণ @param {number[]} a @param {number[]} b @param {number} t */
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

/** নির্দিষ্ট সংখ্যা থেকে স্থির "এলোমেলো" মান (০–১) — একই ইনপুটে সবসময় একই ফল। */
export const hash = (n, k = 0) => {
  const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** @param {number} h @param {number} s @param {number} l @param {number} [a] */
export const hsl = (h, s, l, a = 1) =>
  `hsla(${h},${clamp(s, 0, 100)}%,${clamp(l, 0, 100)}%,${a})`;

/** @param {number[]} c @param {number} [a] */
export const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/**
 * বৃত্তাকার পাথ শুরু করে (fill/stroke করবে ডাকনার ইচ্ছেমতো)।
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y @param {number} rx @param {number} ry @param {number} [rot]
 */
export const ell = (ctx, x, y, rx, ry, rot = 0) => {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2);
};

/** তারিখ → "YYYY-MM-DD" @param {Date} d */
export const fmtKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** আজকের তারিখের কী @returns {string} */
export const todayKey = () => fmtKey(new Date());

/**
 * আজ থেকে ফিরে গিয়ে n দিনের তারিখ-কী (পুরনো → নতুন ক্রম)।
 * @param {number} n
 * @returns {string[]}
 */
export function lastKeys(n) {
  const out = [],
    base = new Date();
  base.setHours(12, 0, 0, 0);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    out.push(fmtKey(d));
  }
  return out;
}

/**
 * "YYYY-MM-DD" → Date (দুপুর ১২টা, টাইমজোন সমস্যা এড়াতে)।
 * @param {string} k
 * @returns {Date}
 */
export function parseKey(k) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/**
 * প্রাণীদের y-অনুযায়ী সাজানো — প্রতি ফ্রেমে নতুন অ্যারে না বানিয়ে বাফার ব্যবহার।
 * (ধাপ ১-এর অপটিমাইজেশন; lib-এ সরানো হয়েছে যেন রেন্ডার-মডিউলও ব্যবহার করতে পারে।)
 * @template T @param {T[]} list @param {T[]} buf @returns {T[]}
 */
export const sortByY = (list, buf) => {
  buf.length = 0;
  for (let i = 0; i < list.length; i++) if (!list[i].gone) buf.push(list[i]);
  buf.sort((a, b) => a.y - b.y);
  return buf;
};

/** দুই অঙ্কে প্যাড @param {number} n */
export const pad = (n) => String(n).padStart(2, "0");

/** তারিখ-কীতে n দিন যোগ @param {string} k @param {number} n */
export const addDays = (k, n) => {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return fmtKey(d);
};

/** শেষ n দিনের তারিখ-কী (ঐচ্ছিক শেষ-তারিখ সহ) @param {number} n @param {string} [end] */
export const keysBack = (n, end = todayKey()) =>
  Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));

/** দীর্ঘ তারিখ (যেমন "Monday, 5 January 2026") @param {string} k */
export const fmtLong = (k) =>
  parseKey(k).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** ছোট তারিখ ("Mon, 5 Jan") @param {string} k */
export const fmtShort = (k) =>
  parseKey(k).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** মাস-দিন ("5 Jan") @param {string} k */
export const fmtDM = (k) => parseKey(k).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** এক দশমিকে টেক্সট @param {number} x */
export const r1 = (x) => String(Math.round(x * 10) / 10);

/** @template T @param {T[]} a @param {(x: T) => number} f */
export const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

/** অধিবর্ষ কি না @param {number} y */
export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** বছরের কততম দিন @param {Date} d */
export const dayOfYear = (d) =>
  Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);

/** ধনাত্মক সংখ্যা নয়তো ০ (ইনপুট ভ্যালিডেশন) @param {unknown} v */
export const num = (v) => {
  v = +v;
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/** সীমার মধ্যে সংখ্যা, না হলে ০ @param {unknown} x @param {number} a @param {number} b */
export const clampNum = (x, a, b) => {
  x = +x;
  return Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : 0;
};

/** বহুবচন ("1 day" / "3 days") @param {number} n @param {string} w */
export const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * দুটি তারিখ-কীর মধ্যে দিন-সংখ্যা (b − a)।
 * @param {string} a @param {string} b
 * @returns {number}
 */
export function daysBetween(a, b) {
  return Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000);
}

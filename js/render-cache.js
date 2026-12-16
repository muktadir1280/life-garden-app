/* ==========================================================================
   render-cache.js — রেন্ডার ক্যাশ ইউটিলিটি (Life Garden ধাপ ১)

   কাজ: যেখানে প্রতি ফ্রেমে ফল একই, সেখানে পুনর্ব্যবহার — কোয়ালিটি বা
   অ্যানিমেশন কোনোটাই বদলায় না। তিনটি সরঞ্জাম:

     quant(v, step)          → কী বানানোর জন্য মান কোয়ান্টাইজ
     gradient(ctx, key, fn)  → একই ctx-এ একই কী হলে আগের CanvasGradient ফেরত
     StaticLayers            → পুরো-স্ক্রিন অফস্ক্রিন লেয়ার (যেমন পাহাড়)
     sprite(cache, key, fn)  → ছোট আঁকা-একবার স্প্রাইট (যেমন দিনের লেবেল)

   সতর্কতা: কোনো ক্যাশ কীতে সব প্রাসঙ্গিক মান না থাকলে পুরনো ফল দেখাবে।
   তাই প্রতিটি কী-তে যত রকম পরিবর্তনশীল আছে (আকার, wilt, g …) তার সব যোগ করুন।
   ========================================================================== */

/** মানকে ধাপ অনুযায়ী কাটা — কী তৈরিতে ব্যবহার হয়। */
export const quant = (v, step) => Math.round(v / step) * step;

/* --------------------------------------------------------------------------
   ১) গ্র্যাডিয়েন্ট মেমো — প্রতি ফ্রেমে নতুন createRadialGradient/createLinearGradient
      বাদ দিয়ে আগে বানানোটা ব্যবহার। CanvasGradient অবজেক্ট বারবার ব্যবহারযোগ্য।
   -------------------------------------------------------------------------- */
const MAX_GRADIENTS = 400;
const gradMaps = new WeakMap(); // ctx -> Map(key -> CanvasGradient)

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} key  অবস্থান/রঙ/আকার মিলিয়ে বানানো কী
 * @param {() => CanvasGradient} build কী না থাকলে গ্র্যাডিয়েন্ট বানানোর ফাংশন
 * @returns {CanvasGradient}
 */
export function gradient(ctx, key, build) {
  let m = gradMaps.get(ctx);
  if (!m) {
    m = new Map();
    gradMaps.set(ctx, m);
  }
  let g = m.get(key);
  if (g === undefined) {
    g = build();
    if (m.size >= MAX_GRADIENTS) m.clear(); // নিরাপদ সীমা, লিক রোধ
    m.set(key, g);
  }
  return g;
}

/** ডিবাগ: কতটি গ্র্যাডিয়েন্ট জমা আছে (?perf=1 হলে HUD-তে দেখায়)। */
export function gradientCount(ctx) {
  return gradMaps.get(ctx)?.size ?? 0;
}

/* --------------------------------------------------------------------------
   ২) স্থির লেয়ার — প্রতি ফ্রেমে যেসব অঙ্কন হুবহু একই (যেমন পাহাড়),
      একবার আঁকে অফস্ক্রিন ক্যানভাসে, তারপর প্রতি ফ্রেমে drawImage।
      ক্যানভাস সবসময় ডিভাইস পিক্সেলে (dpr সহ) তৈরি হয় — মান কমে না।
   -------------------------------------------------------------------------- */
export class StaticLayers {
  /** @param {number} limit একসাথে রাখা সর্বোচ্চ লেয়ার সংখ্যা */
  constructor(limit = 6) {
    this.limit = limit;
    /** @type {Map<string, {canvas: HTMLCanvasElement, meta?: any}>} */
    this.map = new Map();
  }

  /** @param {string} key */
  get(key) {
    return this.map.get(key);
  }

  /**
   * @param {string} key
   * @param {HTMLCanvasElement} canvas
   * @param {any} [meta] লেয়ারের সাথে সংরক্ষিত অতিরিক্ত তথ্য (যেমন জানালার আলোর তালিকা)
   */
  set(key, canvas, meta) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { canvas, meta });
    while (this.map.size > this.limit) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
  }

  /** সব লেয়ার ফেলে দিন — স্ক্রিনের আকার/ডিপিআর বদলালে অবশ্যই ডাকতে হবে। */
  clear() {
    this.map.clear();
  }

  get size() {
    return this.map.size;
  }

  /** ডিবাগ: মোট মেমরি আনুমানিক বাইট (ডিভাইস পিক্সেল হিসাবে)। */
  bytes() {
    let b = 0;
    for (const { canvas } of this.map.values()) b += canvas.width * canvas.height * 4;
    return b;
  }
}

/**
 * একটি লেয়ার শুরু করে দিন — ক্যানভাস + ctx ফেরত, ট্রান্সফরম dpr অনুযায়ী সেট।
 * শেষে অবশ্যই `finishLayer` ডাকতে হবে।
 * @param {HTMLCanvasElement} mainCtxCanvas মূল ক্যানভাস (dpr বের করতে)
 * @param {number} w CSS px চওড়া
 * @param {number} h CSS px উচ্চতা
 * @param {number} dpr
 */
export function beginLayer(mainCtxCanvas, w, h, dpr) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { canvas, ctx, w, h, dpr };
}

/**
 * লেয়ারটি মূল ক্যানভাসে টানা (1:1, কোনো মান-কমা ছাড়া)।
 * @param {CanvasRenderingContext2D} mainCtx
 * @param {{canvas: HTMLCanvasElement}} layer
 * @param {number} w CSS px
 * @param {number} h CSS px
 */
export function blitLayer(mainCtx, layer, w, h) {
  mainCtx.save();
  mainCtx.setTransform(1, 0, 0, 1, 0, 0); // পিক্সেল-সঠিক ১:১ ব্লিট
  mainCtx.drawImage(layer.canvas, 0, 0);
  mainCtx.restore();
}

/* --------------------------------------------------------------------------
   ৩) স্প্রাইট — ছোট অংশ একবার আঁকে রাখা (যেমন দিনের লেবেল, যেখানে প্রতি
      ফ্রেমে shadowBlur+fillText হত)। ক্যানভাস ডিভাইস পিক্সেলে থাকে।
   -------------------------------------------------------------------------- */
export const MAX_SPRITES = 300;

/**
 * স্প্রাইট তৈরির সহজ সহকারী: ক্যানভাস + ctx দিয়ে একবার অঙ্কন করে
 * CSS আকার সহ ফেরত দেয়, পরেরবার শুধু সেটা ব্যবহার হয়।
 * @param {string} key
 * @param {number} cssW
 * @param {number} cssH
 * @param {number} dpr
 * @param {(ctx: CanvasRenderingContext2D, dpr: number) => void} paint
 * @param {Map<string, any>} [cache]
 */
export function cachedCanvas(key, cssW, cssH, dpr, paint, cache, limit = MAX_SPRITES) {
  const store = cache || new Map();
  let s = store.get(key);
  if (s) return s;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paint(ctx, dpr);
  s = { canvas, w: cssW, h: cssH };
  // সীমা পূর্ণ হলে পুরনোগুলো ফেলে দেওয়া হয় — মেমরি কখনো অসীম বাড়বে না
  if (store.size >= limit) store.clear();
  store.set(key, s);
  return s;
}

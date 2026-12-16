/* ==========================================================================
   perf.js — ঐচ্ছিক পারফরম্যান্স HUD (Life Garden ধাপ ১.০)

   স্বয়ংক্রিয়ভাবে কিছুই দেখায় না। চালু করতে:
     • ঠিকানার শেষে যোগ করুন  ?perf=1     (যেমন index.html?perf=1)
     • অথবা কনসোলে          localStorage.setItem("plg-perf","1"); location.reload();
     • বন্ধ:                 localStorage.removeItem("plg-perf"); location.reload();

   কী দেখায়: fps, গড়/সর্বোচ্চ ফ্রেম সময় (ms), ফ্রেমের ভেতরের JS সময়,
   ৫০ ms-এর বেশি লম্বা টাস্ক, ক্যাশ অবস্থা ও ধাপে ধাপে অংশভিত্তিক খরচ।

   সাধারণ ব্যবহারকারীর কাছে একটিও বাড়তি কাজ হয় না (নিচের সব ফাংশন খালি)।
   ========================================================================== */

const qs = new URLSearchParams(location.search);
let stored = false;
try {
  stored = localStorage.getItem("plg-perf") === "1";
} catch {
  /* ignore */
}
export const perfOn = qs.get("perf") === "1" || stored;

const MAX_MS = 60; // গড় ও সর্বোচ্চের জন্য কতটি ফ্রেম মনে রাখবে

const state = {
  fps: 0,
  avg: 0,
  worst: 0,
  last: 0,
  js: 0,
  longTasks: 0,
  frames: 0,
  samples: /** @type {number[]} */ ([]),
  sections: /** @type {Map<string, {ms:number,n:number}>} */ (new Map()),
  statsProvider: /** @type {null | (() => Record<string, number|string>)} */ (null),
  startedAt: 0,
};

/** চালু না হলেও ডাকা যায় — কোনো কাজ হয় না। */
const noop = { begin() {}, split() {}, end() {}, register() {} };

function makeLive() {
  let sectionStart = 0;
  let current = "";
  let hud = null;
  let lastPaint = 0;
  let jsWindowStart = 0;
  let jsWindowTotal = 0;
  let frameStart = 0;

  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.duration >= 50) state.longTasks++;
    }).observe({ entryTypes: ["longtask"] });
  } catch {
    /* সমর্থন না থাকলে সমস্যা নেই */
  }

  state.startedAt = performance.now();

  function paint(el) {
    if (!el) return;
    const parts = [];
    parts.push(`fps ${state.fps.toFixed(0)}   frame ${state.avg.toFixed(1)} ms`);
    parts.push(`worst ${state.worst.toFixed(1)} ms   js ${state.js.toFixed(1)} ms`);
    parts.push(`long tasks(≥50ms) ${state.longTasks}`);
    const secs = [...state.sections.entries()].sort((a, b) => b[1].ms - a[1].ms).slice(0, 5);
    for (const [name, rec] of secs) {
      parts.push(`${name.padEnd(9)} ${(rec.ms / Math.max(1, rec.n)).toFixed(2)} ms ×${rec.n}`);
      rec.ms = 0;
      rec.n = 0;
    }
    const extra = state.statsProvider ? state.statsProvider() : null;
    if (extra) for (const k of Object.keys(extra)) parts.push(`${k} ${extra[k]}`);
    parts.push("perf off: remove ?perf=1");
    el.textContent = parts.join("\n");
  }

  function ensureHud() {
    if (hud || document.body === null) return hud;
    hud = document.createElement("div");
    hud.id = "plg-perf-hud";
    hud.setAttribute("aria-hidden", "true");
    hud.style.cssText =
      "position:fixed;right:6px;bottom:6px;z-index:2147483647;pointer-events:none;" +
      "font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;" +
      "background:rgba(2,6,23,.86);color:#a7f3d0;padding:7px 9px;border-radius:9px;" +
      "box-shadow:0 4px 18px rgba(0,0,0,.45);white-space:pre;letter-spacing:.2px;" +
      "border:1px solid rgba(167,243,208,.25)";
    document.body.appendChild(hud);
    return hud;
  }

  return {
    /** একটি ফ্রেম শুরু — frame()-এর ঠিক শুরুতে ডাকুন। */
    begin() {
      frameStart = performance.now();
      jsWindowStart = frameStart;
    },
    /** কোনো অংশ শুরু হলে ডাকুন (ঐচ্ছিক)。 */
    split(name) {
      const now = performance.now();
      if (current) {
        const rec = state.sections.get(current);
        const d = now - sectionStart;
        if (rec) {
          rec.ms += d;
          rec.n++;
        } else state.sections.set(current, { ms: d, n: 1 });
      }
      current = name;
      sectionStart = now;
    },
    /** ফ্রেম শেষ — frame()-এর শেষে ডাকুন। */
    end() {
      const now = performance.now();
      if (current) {
        const rec = state.sections.get(current);
        const d = now - sectionStart;
        if (rec) {
          rec.ms += d;
          rec.n++;
        } else state.sections.set(current, { ms: d, n: 1 });
        current = "";
      }
      const frameMs = now - frameStart;
      jsWindowTotal += now - jsWindowStart;
      state.frames++;
      state.last = frameMs;
      state.samples.push(frameMs);
      if (state.samples.length > MAX_MS) state.samples.shift();

      // প্রতি ৫০০ ms-এ HUD ও গণনা রিফ্রেশ
      if (now - lastPaint > 500) {
        const s = state.samples;
        let sum = 0;
        let worst = 0;
        for (const v of s) {
          sum += v;
          if (v > worst) worst = v;
        }
        state.avg = s.length ? sum / s.length : 0;
        state.worst = worst;
        const secs = (now - (state.startedAt || now)) / 1000;
        state.fps = secs > 0 ? state.frames / secs : 0;
        state.js = state.frames ? jsWindowTotal / state.frames : 0;
        paint(hud || ensureHud());
        state.frames = 0;
        jsWindowTotal = 0;
        state.startedAt = now;
        lastPaint = now;
      }
    },
    register(fn) {
      state.statsProvider = fn;
    },
  };
}

/** চালু থাকলে সত্যিকারের HUD, নয়তো খালি অবজেক্ট। */
export const perf = perfOn ? makeLive() : noop;

/** ডিবাগ: কনসোল থেকে দেখতে window.__plgPerf */
if (perfOn) {
  window.__plgPerf = state;
  window.__plgPerfOff = () => {
    try {
      localStorage.removeItem("plg-perf");
    } catch {
      /* ignore */
    }
    location.reload();
  };
}

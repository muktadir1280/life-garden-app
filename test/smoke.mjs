/* স্মোক টেস্ট — Node-এ মক DOM/Canvas দিয়ে app.js চালিয়ে দেখা যায়
   ধাপ ১-এর সম্পাদনায় রান-টাইম ত্রুটি আছে কিনা। কোনো ব্রাউজার লাগে না।

   চালানো:  node test/smoke.mjs
   সফল হলে:  "SMOKE OK"  ছাপাবে এবং exit code 0 হবে। */

import { readFileSync } from "node:fs";

const calls = {
  frames: 0,
  drawImage: 0,
  gradients: 0,
  fillText: 0,
  shadowBlur: 0,
  blits: 0,
};

/* পাথ অপারেশন কোন মেথড থেকে আসছে — tree খরচ খুঁজে বের করার জন্য */
const opWhere = new Map();
function bump(kind, stackSkip) {
  const st = (new Error().stack || "").split("\n").slice(1);
  const line =
    st.find((l) => l.includes("app.js") && !l.includes(stackSkip)) || "?";
  const fn = line.includes("(")
    ? line.split("(")[0].replace(/^at /, "").trim()
    : "";
  const m = line.match(/app\.js:(\d+)/);
  const where = m
    ? `${m[1]}${fn && !fn.includes("app.js") ? " " + fn : ""}`
    : line.slice(0, 40);
  const k = `${kind} ${where}`;
  opWhere.set(k, (opWhere.get(k) || 0) + 1);
}

const gradWhere = new Map();
function makeGradient() {
  calls.gradients++;
  const st = (new Error().stack || "").split("\n").slice(1);
  const line = st.find((l) => l.includes("app.js")) || st[0] || "?";
  const who = (line.trim().replace(/^at /, "").split("(")[0] || "?").slice(
    0,
    60,
  );
  gradWhere.set(who, (gradWhere.get(who) || 0) + 1);
  return { addColorStop() {} };
}

function makeCtx(owner) {
  const store = {
    canvas: owner,
    measureText: (t) => ({
      width: String(t).length * 6,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 2,
    }),
    createLinearGradient: makeGradient,
    createRadialGradient: makeGradient,
    createPattern: () => ({}),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createImageData: () => ({ data: new Uint8ClampedArray(4) }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    isPointInPath: () => false,
    isPointInStroke: () => false,
    decode: () => {},
  };
  return new Proxy(store, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === "shadowBlur") return t.__sb || 0;
      if (typeof p === "symbol") return undefined;
      // অন্য সব মেথড খালি ফাংশন
      return (...args) => {
        if (p === "fillText" || p === "strokeText") calls.fillText++;
        if (p === "drawImage") calls.drawImage++;
        if (p === "fillRect" && t.__sb) calls.shadowBlur++;
        if (p === "stroke" || p === "fill" || p === "save") bump(p, "makeCtx");
        return undefined;
      };
    },
    set(t, p, v) {
      if (p === "shadowBlur") t.__sb = v;
      t[p] = v;
      return true;
    },
  });
}

function makeEl(tag = "div") {
  const store = {
    tagName: String(tag).toUpperCase(),
    style: {},
    dataset: {},
    children: [],
    classList: {
      _s: new Set(),
      toggle(c, on) {
        if (on === undefined)
          this._s.has(c) ? this._s.delete(c) : this._s.add(c);
        else if (on) this._s.add(c);
        else this._s.delete(c);
      },
      add(c) {
        this._s.add(c);
      },
      remove(c) {
        this._s.delete(c);
      },
      contains(c) {
        return this._s.has(c);
      },
    },
    value: "",
    checked: false,
    textContent: "",
    innerHTML: "",
    width: 300,
    height: 150,
  };
  const el = () => makeEl();
  return new Proxy(store, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === "getBoundingClientRect")
        return () => ({
          width: 800,
          height: 520,
          left: 0,
          top: 0,
          right: 800,
          bottom: 520,
        });
      if (p === "getContext") return () => makeCtx(t);
      if (p === "measureText")
        return (s) => ({
          width: String(s).length * 6,
          actualBoundingBoxAscent: 8,
          actualBoundingBoxDescent: 2,
        });
      if (p === "querySelector") return () => makeEl();
      if (p === "querySelectorAll") return () => [];
      if (
        p === "addEventListener" ||
        p === "removeEventListener" ||
        p === "dispatchEvent"
      )
        return () => {};
      if (p === "appendChild" || p === "removeChild" || p === "insertBefore")
        return (c) => c;
      if (
        p === "setAttribute" ||
        p === "removeAttribute" ||
        p === "getAttribute"
      )
        return () => null;
      if (
        p === "focus" ||
        p === "click" ||
        p === "blur" ||
        p === "scrollIntoView"
      )
        return () => {};
      if (p === "toDataURL" || p === "toBlob") return () => "";
      if (p === "cloneNode") return () => makeEl();
      if (p === "then") return undefined; // প্রমিস মনে না হওয়ার জন্য
      if (typeof p === "symbol") return undefined;
      return el;
    },
    set(t, p, v) {
      t[p] = v;
      return true;
    },
  });
}

const docStore = {
  createElement: (tag) => makeEl(tag),
  createTextNode: () => makeEl("#text"),
  querySelector: () => makeEl(),
  querySelectorAll: () => [],
  getElementById: () => makeEl(),
  getElementsByClassName: () => [],
  getElementsByTagName: () => [],
  addEventListener: () => {},
  removeEventListener: () => {},
  documentElement: makeEl("html"),
  body: makeEl("body"),
  head: makeEl("head"),
  readyState: "complete",
  hidden: false,
  fonts: { ready: Promise.resolve(), load: () => Promise.resolve() },
  visibilityState: "visible",
};
const document = new Proxy(docStore, {
  get(t, p) {
    if (p in t) return t[p];
    if (typeof p === "symbol") return undefined;
    return () => makeEl();
  },
});

const store = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
};

class IO {
  constructor(cb) {
    this.cb = cb;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

let rafId = 0;
const rafQ = new Map();
const g = globalThis;

g.window = g;
g.document = document;
g.localStorage = store();
g.sessionStorage = store();
g.location = {
  hash: "",
  search: "",
  href: "http://localhost/",
  origin: "http://localhost",
  pathname: "/",
};
g.history = { pushState() {}, replaceState() {} };
// Node v26-এ globalThis.navigator রিড-অনলি — defineProperty দিয়ে সেট করতে হয়
try {
  Object.defineProperty(globalThis, "navigator", {
    value: {
      hardwareConcurrency: 8,
      deviceMemory: 8,
      userAgent: "node",
      language: "en",
    },
    configurable: true,
    writable: true,
  });
} catch {
  /* আগে থেকেই থাকলে যা আছে সেটাই চলবে */
}
g.devicePixelRatio = 2;
g.screen = {
  width: 800,
  height: 520,
  orientation: { lock: () => Promise.resolve(), unlock() {} },
};
g.matchMedia = (q) => ({
  matches: false,
  media: q,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});
g.Path2D = class Path2D {
  moveTo() {}
  lineTo() {}
  quadraticCurveTo() {}
  bezierCurveTo() {}
  arc() {}
  arcTo() {}
  ellipse() {}
  rect() {}
  roundRect() {}
  closePath() {}
  addPath() {}
};
g.Image = class Image {
  constructor() {
    this.width = 0;
    this.height = 0;
  }
  addEventListener() {}
  set src(v) {}
  get src() {
    return "";
  }
};
g.OffscreenCanvas = class OffscreenCanvas {
  constructor(w, h) {
    this.width = w;
    this.height = h;
  }
  getContext() {
    return makeCtx(this);
  }
  convertToBlob() {
    return Promise.resolve(null);
  }
};
g.IntersectionObserver = IO;
g.ResizeObserver = IO;
g.MutationObserver = IO;
g.addEventListener = () => {};
g.removeEventListener = () => {};
g.scrollTo = () => {};
g.scroll = () => {};
g.open = () => null;
g.alert = () => {};
g.confirm = () => true;
g.prompt = () => null;
g.requestAnimationFrame = (cb) => {
  const id = ++rafId;
  rafQ.set(id, cb);
  return id;
};
g.cancelAnimationFrame = (id) => rafQ.delete(id);
g.URL.createObjectURL = () => "blob:x";
g.URL.revokeObjectURL = () => {};

let failures = 0;
process.on("uncaughtException", (e) => {
  failures++;
  console.error(
    "UNCAUGHT:",
    e && e.stack ? e.stack.split("\n").slice(0, 6).join("\n") : e,
  );
  // মডিউল-স্তরের ত্রুটি হলে স্ক্রিপ্ট এখান থেকে এগোতে পারে না — সাথে সাথে বন্ধ
  // করুন, নইলে setInterval টিকে থাকে এবং টেস্ট কখনো শেষ হয় না।
  process.exit(1);
});

try {
  await import("../js/app.js");
} catch (e) {
  failures++;
  console.error(
    "IMPORT FAILED:",
    e && e.stack ? e.stack.split("\n").slice(0, 8).join("\n") : e,
  );
}

/* ২০টি ফ্রেম চালিয়ে দেখা — প্রতিটি ফ্রেমে পুরো রেন্ডার পাইপলাইন চলবে */
const start = performance.now();
for (let i = 1; i <= 20; i++) {
  const pending = [...rafQ.values()];
  rafQ.clear();
  for (const cb of pending) {
    try {
      cb(performance.now());
      calls.frames++;
    } catch (e) {
      failures++;
      console.error(
        `FRAME ${i} FAILED:`,
        e && e.stack ? e.stack.split("\n").slice(0, 6).join("\n") : e,
      );
      break;
    }
  }
  if (failures > 3) break;
}
const elapsed = (performance.now() - start).toFixed(1);

/* ক্যাশ গড়ে ওঠার পর (স্থিতিশীল অবস্থা) আরও ১০ ফ্রেম — এখানেই আসল উপকার দেখা যায় */
const steady = { frames: 0, drawImage: 0, gradients: 0, fillText: 0, ms: 0 };
calls.frames = calls.drawImage = calls.gradients = calls.fillText = 0;
const s0 = performance.now();
for (let i = 0; i < 10; i++) {
  const pending = [...rafQ.values()];
  rafQ.clear();
  for (const cb of pending) {
    try {
      cb(performance.now());
      steady.frames++;
    } catch (e) {
      failures++;
      console.error(
        "STEADY FRAME FAILED:",
        e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e,
      );
    }
  }
}
steady.ms = performance.now() - s0;
steady.drawImage = calls.drawImage;
steady.gradients = calls.gradients;
steady.fillText = calls.fillText;

console.log("---- ফলাফল ----");
console.log(`প্রথম ২০ ফ্রেম    : ${elapsed} ms  (ক্যাশ তৈরির সময়)`);
console.log(
  `স্থিতিশীল ১০ ফ্রেম: ${steady.ms.toFixed(1)} ms, drawImage ${steady.drawImage}, নতুন গ্র্যাডিয়েন্ট ${steady.gradients}, fillText ${steady.fillText}`,
);
console.log(
  `গড় ফ্রেম সময়    : ${(steady.ms / Math.max(1, steady.frames)).toFixed(2)} ms`,
);
console.log(`ফ্রেম সংখ্যা     : ${steady.frames}`);
console.log("নতুন গ্র্যাডিয়েন্ট কোথায় (স্থিতিশীল ১০ ফ্রেমে):");
for (const [who, n] of [...gradWhere.entries()]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 8))
  console.log(`  ${String(n).padStart(5)}  ${who}`);
console.log("পাথ অপারেশন (স্থিতিশীল ১০ ফ্রেমে, মোট = ১০ ফ্রেম):");
for (const [who, n] of [...opWhere.entries()]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 12))
  console.log(`  ${String(n).padStart(6)}  ${who}`);

/* ------------------------------------------------------------------
   রিগ্রেশন: প্রাণীর ড্রয়িং মডিউল (render/animals/livestock.js) সরাসরি
   চালিয়ে দেখা — এখানে `this` হারালে মূল অ্যাপে রাতে শেয়াল/গন্ধগোকুল
   আঁকার সময় TypeError হতো। আগে এই পাথ মিস হয়ে গিয়েছিল।
   ------------------------------------------------------------------ */
try {
  const {
    drawFox,
    drawCivet,
    drawNightAnimals,
    drawCows,
    drawGoats,
    drawHens,
    drawDucks,
  } = await import("../js/render/animals/livestock.js");
  const { spawnAnimals } = await import("../js/data/animals.js");
  const an = spawnAnimals();
  const stub = {
    ctx: makeCtx(null),
    w: 800,
    h: 520,
    hz: 244,
    sc: 1,
    t: 1.5,
    wilt: 0.4,
    nightLv: 1,
    eyeGlows: [],
    ducks: an.ducks,
    cows: an.cows,
    goats: an.goats,
    hens: an.hens,
    nocturnals: an.nocturnals,
    _sortBufs: { cows: [], goats: [], hens: [], night: [] },
  };
  // প্রতিটি রাত-প্রাণী আলাদাওভাবে + পুরো ড্রয় মেথড চালানো
  for (const a of stub.nocturnals) {
    const fn = a.kind === "fox" ? drawFox : drawCivet;
    const eye = fn(stub, a, 1, 0.3, 0.5, true);
    if (!Array.isArray(eye) || eye.length < 2)
      throw new Error(`${a.kind} চোখের স্থান ফেরায়নি`);
  }
  drawNightAnimals(stub);
  drawCows(stub);
  drawGoats(stub);
  drawHens(stub);
  drawDucks(stub, 100, 60);
  console.log(
    "প্রাণীর ড্রয়িং মডিউল: সরাসরি কল সফল ✅ (কোনো `this` ত্রুটি নেই)",
  );
} catch (e) {
  failures++;
  console.error(
    "ANIMALS FAILED:",
    e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e,
  );
}

/* ------------------------------------------------------------------
   নদীর অ্যানিমেশন যাচাই — মাছের লাফ ও ডলফিন।
   আসল টাইমার ৯–১৬৫ সেকেন্ড, তাই সিনথেটিক টাইমস্ট্যাম্পে dt = ৪০ms করে
   দ্রুত এগোনো হয় — টেস্টে অপেক্ষা করতে হয় না।
   ------------------------------------------------------------------ */
const G = globalThis.window && globalThis.window.__plgGarden;
if (G) {
  const ok = (c, label) => {
    if (c) console.log(`  ✓ ${label}`);
    else {
      failures++;
      console.error(`  ✗ ${label}`);
    }
  };
  let fake = performance.now() + 5000;
  const step = (ms = 40) => {
    fake += ms;
    const pending = [...rafQ.values()];
    rafQ.clear();
    for (const cb of pending) {
      try {
        cb(fake);
      } catch (e) {
        failures++;
        console.error(
          "AQUA FRAME FAILED:",
          e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e,
        );
      }
    }
  };
  // কোন আঁকার ফাংশন কতবার ডাকা হলো — পানির নিচের মাছ আঁকা হয় কিনা যাচাইয়ের জন্য
  let fishDraws = 0,
    dolDraws = 0;
  const _f = G.drawFishShape.bind(G),
    _d = G.drawDolphinShape.bind(G);
  G.drawFishShape = (...a) => (fishDraws++, _f(...a));
  G.drawDolphinShape = (...a) => (dolDraws++, _d(...a));

  console.log("নদীর অ্যানিমেশন:");

  /* ১) লাফ ছাড়া সময়ে মাছ/ডলফিন একদমই আঁকা হয় না */
  G.fishJump = G.aquaDolphin = null;
  G.fishJumpWait = G.aquaDolphinWait = 1e9;
  for (let i = 0; i < 30; i++) step();
  ok(
    fishDraws === 0 && dolDraws === 0,
    `লাফ ছাড়া ৩০ ফ্রেমে মাছ/ডলফিন আঁকা হয়নি (${fishDraws}/${dolDraws}) — পানির নিচের চলাচল অদৃশ্য`,
  );

  /* ২) নিজে থেকে শুরু: টাইমার শেষ হলে update() থেকেই লাফ শুরু হয় */
  G.fishJumpWait = 0.001;
  for (let i = 0; i < 20 && !G.fishJump; i++) step();
  ok(
    !!G.fishJump,
    "টাইমার শেষে বিদ্যমান update() থেকেই লাফ স্বয়ংক্রিয়ভাবে শুরু হয়",
  );
  while (G.fishJump) step();
  ok(
    G.fishJumpWait >= 9 && G.fishJumpWait <= 25,
    `লাফের পর পরের বিরতি ৯–২৫ সেকেন্ড (${G.fishJumpWait.toFixed(1)})`,
  );

  /* সাধারণ পরীক্ষক: একটি লাফ শেষ পর্যন্ত চালিয়ে সব বৈশিষ্ট্য যাচাই */
  const band = () => G.riverBand();
  const runLeap = (j, getCur, label, dir) => {
    const samples = [];
    let exitRipple = false,
      entryRipple = false,
      guard = 0;
    while (getCur() === j && guard++ < 400) {
      step();
      samples.push({ x: j.x, y: j.y, ang: j.ang, tau: j.tau });
      const near = (px) =>
        G.ripples.some(
          (r) => Math.abs(r.x - px) < 1 && Math.abs(r.y - j.yS) < 1,
        );
      if (j.exited && near(j.x0)) exitRipple = true;
      if (j.entered && near(j.x0 + dir * j.D)) entryRipple = true;
    }
    const b = band();
    const errs = [];
    if (j.dir !== dir) errs.push("দিক");
    if (getCur() === j) errs.push("লাফ শেষ হয়নি");
    const x1 = j.x0 + dir * j.D;
    if (
      j.x0 < G.w * 0.05 ||
      j.x0 > G.w * 0.95 ||
      x1 < G.w * 0.05 ||
      x1 > G.w * 0.95
    )
      errs.push(`শুরু/শেষ নদীর বাইরে (${j.x0.toFixed(0)}→${x1.toFixed(0)})`);
    if (j.yS < b.y0 || j.yS > b.y1) errs.push("পানির স্তর ব্যান্ডের বাইরে");
    for (const s of samples) {
      if (s.x < 0 || s.x > G.w) errs.push("x সীমার বাইরে");
      // নাক ঠিক গতির দিকে (দুদিকেই) — আগের বাগ: বামমুখী মাছ উল্টো/পাশ ফিরে পড়ত
      const nose = [dir * Math.cos(s.ang), Math.sin(s.ang)];
      const vy = -j.vy0 + j.g * s.tau,
        vm = Math.hypot(j.Vx, vy);
      const dot = (nose[0] * dir * j.Vx + nose[1] * vy) / vm;
      if (dot < 0.9999) errs.push(`নাক গতির দিকে নয় (dot=${dot.toFixed(4)})`);
      if (Math.cos(s.ang) <= 0) errs.push("পিঠ ওপরে নয়");
    }
    // কোণ ধারাবাহিক: নাক-ওপর → সমান্তরাল → নাক-নিচ (লাফিয়ে এপাশ-ওপাশ ঘোরা নেই)
    for (let k = 1; k < samples.length; k++)
      if (samples[k].ang < samples[k - 1].ang - 1e-9) {
        errs.push("কোণ উল্টো ঘুরেছে");
        break;
      }
    const first = samples[0],
      last = samples[samples.length - 1];
    if (!(first.ang < -0.3))
      errs.push(`শুরুতে নাক ওপরে নয় (${first.ang.toFixed(2)})`);
    if (!(last.ang > 0.3))
      errs.push(`শেষে নাক নিচে নয় (${last.ang.toFixed(2)})`);
    const apex = samples.reduce((m, s) => (s.y < m.y ? s : m), samples[0]);
    if (Math.abs(apex.ang) > 0.4)
      errs.push(`শীর্ষে সমান্তরাল নয় (${apex.ang.toFixed(2)})`);
    const rise = j.yS - apex.y;
    if (rise < j.H * 0.85 || rise > j.H * 1.02)
      errs.push(`উচ্চতা ${rise.toFixed(1)} ≠ H=${j.H.toFixed(1)}`);
    if (!exitRipple) errs.push("ওঠার জায়গায় রিং নেই");
    if (!entryRipple) errs.push("ঢোকার জায়গায় রিং নেই");
    return { errs, j };
  };

  /* ৩) মাছ: দুদিকে, কয়েকবার; প্রতিবার আলাদা জায়গা */
  const xs = [];
  let fishErr = [];
  fishDraws = 0;
  for (let rep = 0; rep < 8; rep++) {
    const dir = rep % 2 ? -1 : 1;
    G.fishJumpWait = 1e9;
    let j = null;
    for (let t = 0; t < 8 && !j; t++) j = G.startFishJump({ dir });
    if (!j) {
      fishErr.push("নিরাপদ জায়গা পাওয়া যায়নি");
      continue;
    }
    if (!G.landingClear(j)) fishErr.push("ওঠা বা নামার জায়গা বাধার ওপর");
    const r = runLeap(j, () => G.fishJump, "fish", dir);
    xs.push(j.x0);
    fishErr.push(...r.errs.map((e) => `[${dir > 0 ? "→" : "←"}] ${e}`));
  }
  ok(
    fishErr.length === 0,
    `৮টি মাছের লাফ (৪ ডানে + ৪ বামে): নাক গতির দিকে, পিঠ ওপরে, কোণ ধারাবাহিক, শীর্ষ=H, রিং আছে, নদীর ভেতরে${fishErr.length ? " — " + [...new Set(fishErr)].join("; ") : ""}`,
  );
  ok(fishDraws > 0, `লাফের সময় মাছ আঁকা হয়েছে (${fishDraws} ফ্রেম)`);
  ok(xs.length >= 6, `মাছের লাফের জায়গা পাওয়া গেছে (${xs.length}/৮)`);
  ok(G.fishJump === null, "লাফ শেষে অবস্থা পরিষ্কার (কিছু আটকে নেই)");

  /* ৪) ডলফিন: দুদিকে; মাছের চেয়ে বড়, আগের ডলফিনের চেয়ে ছোট; বড় স্প্ল্যাশ */
  let dolErr = [];
  dolDraws = 0;
  let bigRing = false;
  for (let rep = 0; rep < 4; rep++) {
    const dir = rep % 2 ? -1 : 1;
    G.aquaDolphinWait = 1e9;
    let j = null;
    for (let t = 0; t < 8 && !j; t++) j = G.startAquaDolphin({ dir });
    if (!j) {
      dolErr.push("নিরাপদ জায়গা পাওয়া যায়নি");
      continue;
    }
    if (!G.landingClear(j)) dolErr.push("ওঠা বা নামার জায়গা বাধার ওপর");
    const jKeep = j;
    if (!(jKeep.len > 28 * G.sc && jKeep.len <= 50 * G.sc))
      dolErr.push(`আকার ${jKeep.len.toFixed(1)}`);
    const r = runLeap(jKeep, () => G.aquaDolphin, "dolphin", dir);
    dolErr.push(...r.errs.map((e) => `[${dir > 0 ? "→" : "←"}] ${e}`));
  }
  ok(
    dolErr.length === 0,
    `৪টি ডলফিনের লাফ (২ ডানে + ২ বামে): মাছের চেয়ে বড়, আগের ডলফিনের চেয়ে ছোট, নৌকা/হাঁসের ওপর নামে না${dolErr.length ? " — " + [...new Set(dolErr)].join("; ") : ""}`,
  );
  ok(dolDraws > 0, `লাফের সময় ডলফিন আঁকা হয়েছে (${dolDraws} ফ্রেম)`);
  {
    G.ripples.length = 0;
    G.splashes = [];
    G.aquaSplash(100, 250, 1);
    const fishDrops = G.splashes.length,
      fishM = Math.max(...G.ripples.map((r) => r.m || 16));
    G.ripples.length = 0;
    G.splashes = [];
    G.aquaSplash(100, 250, 1.9);
    const dolDrops = G.splashes.length,
      dolM = Math.max(...G.ripples.map((r) => r.m || 16));
    bigRing = dolM > fishM && dolDrops > fishDrops;
    ok(
      bigRing,
      `ডলফিনের স্প্ল্যাশ মাছের চেয়ে বড় (ফোঁটা ${dolDrops} > ${fishDrops}, রিং ${dolM} > ${fishM})`,
    );
  }
  ok(G.aquaDolphin === null, "ডলফিনের লাফ শেষে অবস্থা পরিষ্কার");
  ok(
    G.aquaDolphinWait >= 75 && G.aquaDolphinWait <= 165,
    `ডলফিনের পরের বিরতি ৭৫–১৬৫ সেকেন্ড (${G.aquaDolphinWait.toFixed(0)}) — মাছের চেয়ে বহুগুণ বিরল`,
  );

  /* ৫) সোর্স-স্তরের নিশ্চয়তা */
  const src = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const a = src.indexOf("/* ---------- নদীর অ্যানিমেশন: মাছের লাফ ও ডলফিন");
  const b = src.indexOf("/* ---------- Village River, Swimming Fish & Moored");
  const aq = a >= 0 && b > a ? src.slice(a, b) : "";
  ok(aq.length > 1000, "জলজ ব্লক খুঁজে পাওয়া গেছে");
  ok(
    !/setInterval\(|setTimeout\(|requestAnimationFrame\(|addEventListener\(|document\.createElement/.test(
      aq,
    ),
    "জলজ ব্লকে নতুন টাইমার/rAF/ইভেন্ট/DOM নেই",
  );
  ok(
    !src.includes("const fx = f.x * w;"),
    "পানির নিচের মাছ আঁকার লুপ বাদ — সাঁতার অদৃশ্য",
  );
  ok(
    /fishGap: \[9, 25\]/.test(src) &&
      /dolphinGap: \[75, 165\]/.test(src) &&
      src.includes("const AQUA_TIMING"),
    "বিরতি AQUA_TIMING-এ: মাছ ৯–২৫ সে., ডলফিন ৭৫–১৬৫ সে.",
  );
  ok(
    /this\.fishJump = null; \/\/ আকার বদলালে/.test(src),
    "resize-এ চলমান লাফ বাতিল (নদীর বাইরে যাওয়ার সুযোগ নেই)",
  );
  ok(
    /r\.s \|\| 1/.test(src) && /r\.m \|\| 16/.test(src),
    "বিদ্যমান রিপল-সিস্টেম পুনর্ব্যবহৃত (ঐচ্ছিক আকার, পুরনো রিপল অপরিবর্তিত)",
  );
} else {
  failures++;
  console.error("নদীর অ্যানিমেশন: window.__plgGarden পাওয়া যায়নি");
}

if (failures === 0 && steady.frames >= 10) {
  console.log("\nSMOKE OK");
  process.exit(0);
} else {
  console.log(`\nSMOKE FAILED (${failures} সমস্যা)`);
  process.exit(1);
}

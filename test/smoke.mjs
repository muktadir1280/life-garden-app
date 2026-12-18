/* স্মোক টেস্ট — Node-এ মক DOM/Canvas দিয়ে app.js চালিয়ে দেখা যায়
   ধাপ ১-এর সম্পাদনায় রান-টাইম ত্রুটি আছে কিনা। কোনো ব্রাউজার লাগে না।

   চালানো:  node test/smoke.mjs
   সফল হলে:  "SMOKE OK"  ছাপাবে এবং exit code 0 হবে। */

const calls = { frames: 0, drawImage: 0, gradients: 0, fillText: 0, shadowBlur: 0, blits: 0 };

/* পাথ অপারেশন কোন মেথড থেকে আসছে — tree খরচ খুঁজে বের করার জন্য */
const opWhere = new Map();
function bump(kind, stackSkip) {
  const st = (new Error().stack || "").split("\n").slice(1);
  const line = st.find((l) => l.includes("app.js") && !l.includes(stackSkip)) || "?";
  const fn = line.includes("(") ? line.split("(")[0].replace(/^at /, "").trim() : "";
  const m = line.match(/app\.js:(\d+)/);
  const where = m ? `${m[1]}${fn && !fn.includes("app.js") ? " " + fn : ""}` : line.slice(0, 40);
  const k = `${kind} ${where}`;
  opWhere.set(k, (opWhere.get(k) || 0) + 1);
}

const gradWhere = new Map();
function makeGradient() {
  calls.gradients++;
  const st = (new Error().stack || "").split("\n").slice(1);
  const line = st.find((l) => l.includes("app.js")) || st[0] || "?";
  const who = (line.trim().replace(/^at /, "").split("(")[0] || "?").slice(0, 60);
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
        if (on === undefined) this._s.has(c) ? this._s.delete(c) : this._s.add(c);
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
        return () => ({ width: 800, height: 520, left: 0, top: 0, right: 800, bottom: 520 });
      if (p === "getContext") return () => makeCtx(t);
      if (p === "measureText")
        return (s) => ({ width: String(s).length * 6, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (p === "querySelector") return () => makeEl();
      if (p === "querySelectorAll") return () => [];
      if (p === "addEventListener" || p === "removeEventListener" || p === "dispatchEvent") return () => {};
      if (p === "appendChild" || p === "removeChild" || p === "insertBefore") return (c) => c;
      if (p === "setAttribute" || p === "removeAttribute" || p === "getAttribute") return () => null;
      if (p === "focus" || p === "click" || p === "blur" || p === "scrollIntoView") return () => {};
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
g.location = { hash: "", search: "", href: "http://localhost/", origin: "http://localhost", pathname: "/" };
g.history = { pushState() {}, replaceState() {} };
// Node v26-এ globalThis.navigator রিড-অনলি — defineProperty দিয়ে সেট করতে হয়
try {
  Object.defineProperty(globalThis, "navigator", {
    value: { hardwareConcurrency: 8, deviceMemory: 8, userAgent: "node", language: "en" },
    configurable: true,
    writable: true,
  });
} catch {
  /* আগে থেকেই থাকলে যা আছে সেটাই চলবে */
}
g.devicePixelRatio = 2;
g.screen = { width: 800, height: 520, orientation: { lock: () => Promise.resolve(), unlock() {} } };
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
  console.error("UNCAUGHT:", e && e.stack ? e.stack.split("\n").slice(0, 6).join("\n") : e);
});

try {
  await import("../js/app.js");
} catch (e) {
  failures++;
  console.error("IMPORT FAILED:", e && e.stack ? e.stack.split("\n").slice(0, 8).join("\n") : e);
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
      console.error(`FRAME ${i} FAILED:`, e && e.stack ? e.stack.split("\n").slice(0, 6).join("\n") : e);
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
      console.error("STEADY FRAME FAILED:", e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e);
    }
  }
}
steady.ms = performance.now() - s0;
steady.drawImage = calls.drawImage;
steady.gradients = calls.gradients;
steady.fillText = calls.fillText;

console.log("---- ফলাফল ----");
console.log(`প্রথম ২০ ফ্রেম    : ${elapsed} ms  (ক্যাশ তৈরির সময়)`);
console.log(`স্থিতিশীল ১০ ফ্রেম: ${steady.ms.toFixed(1)} ms, drawImage ${steady.drawImage}, নতুন গ্র্যাডিয়েন্ট ${steady.gradients}, fillText ${steady.fillText}`);
console.log(`গড় ফ্রেম সময়    : ${(steady.ms / Math.max(1, steady.frames)).toFixed(2)} ms`);
console.log(`ফ্রেম সংখ্যা     : ${steady.frames}`);
console.log("নতুন গ্র্যাডিয়েন্ট কোথায় (স্থিতিশীল ১০ ফ্রেমে):");
for (const [who, n] of [...gradWhere.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8))
  console.log(`  ${String(n).padStart(5)}  ${who}`);
console.log("পাথ অপারেশন (স্থিতিশীল ১০ ফ্রেমে, মোট = ১০ ফ্রেম):");
for (const [who, n] of [...opWhere.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12))
  console.log(`  ${String(n).padStart(6)}  ${who}`);

/* ------------------------------------------------------------------
   রিগ্রেশন: প্রাণীর ড্রয়িং মডিউল (render/animals/livestock.js) সরাসরি
   চালিয়ে দেখা — এখানে `this` হারালে মূল অ্যাপে রাতে শেয়াল/গন্ধগোকুল
   আঁকার সময় TypeError হতো। আগে এই পাথ মিস হয়ে গিয়েছিল।
   ------------------------------------------------------------------ */
try {
  const { drawFox, drawCivet, drawNightAnimals, drawCows, drawGoats, drawHens, drawDucks } =
    await import("../js/render/animals/livestock.js");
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
    if (!Array.isArray(eye) || eye.length < 2) throw new Error(`${a.kind} চোখের স্থান ফেরায়নি`);
  }
  drawNightAnimals(stub);
  drawCows(stub);
  drawGoats(stub);
  drawHens(stub);
  drawDucks(stub, 100, 60);
  console.log("প্রাণীর ড্রয়িং মডিউল: সরাসরি কল সফল ✅ (কোনো `this` ত্রুটি নেই)");
} catch (e) {
  failures++;
  console.error("ANIMALS FAILED:", e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e);
}

if (failures === 0 && steady.frames >= 10) {
  console.log("\nSMOKE OK");
  process.exit(0);
} else {
  console.log(`\nSMOKE FAILED (${failures} সমস্যা)`);
  process.exit(1);
}

/* মক DOM সহ extras.js লিংক-যাচাই */
const calls = { n: 0 };
function makeCtx() {
  const store = { canvas: null, measureText: (t) => ({ width: 20, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) };
  return new Proxy(store, { get(t, p) { if (p in t) return t[p]; if (typeof p === "symbol") return undefined; return () => undefined; }, set(t, p, v) { t[p] = v; return true; } });
}
function makeEl(tag = "div") {
  const s = { tagName: tag.toUpperCase(), style: {}, dataset: {}, children: [], classList: { _s: new Set(), toggle(c, on) { if (on === undefined) this._s.has(c) ? this._s.delete(c) : this._s.add(c); else if (on) this._s.add(c); else this._s.delete(c); }, add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } }, value: "", checked: false, textContent: "", innerHTML: "", width: 300, height: 150, clientWidth: 300, hidden: false };
  const f = () => makeEl();
  return new Proxy(s, { get(t, p) { if (p in t) return t[p];
    if (p === "getBoundingClientRect") return () => ({ width: 800, height: 520, left: 0, top: 0 });
    if (p === "getContext") return () => makeCtx();
    if (p === "closest") return () => null;
    if (p === "contains") return () => false;
    if (p === "querySelector") return () => makeEl();
    if (p === "querySelectorAll") return () => [];
    if (p === "addEventListener" || p === "removeEventListener") return () => {};
    if (p === "appendChild" || p === "removeChild") return (c) => c;
    if (p === "setAttribute" || p === "getAttribute") return () => null;
    if (p === "focus" || p === "click" || p === "blur" || p === "remove") return () => {};
    if (p === "then") return undefined;
    if (typeof p === "symbol") return undefined;
    return f; }, set(t, p, v) { t[p] = v; return true; } });
}
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const g = globalThis;
const doc = { createElement: (t) => makeEl(t), createTextNode: () => makeEl("#text"), querySelector: () => makeEl(), querySelectorAll: () => [], getElementById: () => makeEl(), getElementsByClassName: () => [], addEventListener: () => {}, removeEventListener: () => {}, documentElement: makeEl("html"), body: makeEl("body"), head: makeEl("head"), readyState: "complete", hidden: false, fonts: { ready: Promise.resolve() }, visibilityState: "visible" };
g.window = g;
g.document = new Proxy(doc, { get(t, p) { if (p in t) return t[p]; if (typeof p === "symbol") return undefined; return () => makeEl(); } });
g.localStorage = store(); g.sessionStorage = store();
g.location = { hash: "", search: "", href: "http://localhost/", origin: "http://localhost" };
// Node v18+ এ globalThis.navigator একটি getter-only প্রপার্টি; সরাসরি অ্যাসাইন করলে
// "Cannot set property navigator … which has only a getter" TypeError দেয়।
// তাই defineProperty দিয়ে (configurable + writable) সেট করা হয়।
const MOCK_NAVIGATOR = { hardwareConcurrency: 8, deviceMemory: 8, userAgent: "node", language: "en" };
try {
  Object.defineProperty(g, "navigator", {
    value: MOCK_NAVIGATOR, configurable: true, writable: true, enumerable: true,
  });
} catch {
  try { Object.defineProperty(g, "navigator", { value: MOCK_NAVIGATOR, configurable: true }); } catch {}
}
g.devicePixelRatio = 2; g.screen = { width: 800, height: 520 };
g.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, addListener() {} });
g.IntersectionObserver = class { constructor() {} observe() {} unobserve() {} disconnect() {} };
g.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() {} unobserve() {} disconnect() {} };
g.addEventListener = () => {}; g.removeEventListener = () => {};
g.scrollTo = () => {}; g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
g.URL.createObjectURL = () => "blob:x"; g.URL.revokeObjectURL = () => {};
g.confirm = () => true; g.open = () => null;

let fails = 0;
try { await import("../js/extras.js"); calls.n++; console.log("extras.js লিংক + চালানো সফল ✅"); }
catch (e) { fails++; console.error("EXTRAS FAILED:", e.message, "\n", (e.stack || "").split("\n").slice(1, 4).join("\n")); }
process.exit(fails ? 1 : 0);

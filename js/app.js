import { CONFIG } from "./config.js";
import { weekHealth, SCORE_TEXT } from "./score.js";
// ধাপ ১ (পারফরম্যান্স): স্থির লেয়ার/গ্র্যাডিয়েন্ট/স্প্রাইট ক্যাশ ও ঐচ্ছিক HUD
import {
  quant,
  gradient,
  StaticLayers,
  blitLayer,
  beginLayer,
  cachedCanvas,
  gradientCount,
} from "./render-cache.js";
import { perf } from "./perf.js";

/* ==========================================================================
   SCENE SETTINGS – easy knobs to tweak the look of the garden
   ========================================================================== */
const SCENE = {
  leafSize: 1.35, // size of tree leaves: 1 = the old size, 1.35 = bigger, 2 = very big
  leafDensity: 1.4, // how many leaves on each twig (1 = old amount, 2 = twice as many)
  butterflyMax: 7, // most butterflies shown (when screen time is lowest)
  butterflyMin: 0, // butterflies that are always there in the daytime
  fruitSize: 1.3, // size of the fruits on the tree: 1 = old size, 1.5 = bigger, 0.8 = smaller
};

/* ==========================================================================
   2. UTILS
   ========================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const hash = (n, k = 0) => {
  const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const hsl = (h, s, l, a = 1) =>
  `hsla(${h},${clamp(s, 0, 100)}%,${clamp(l, 0, 100)}%,${a})`;
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const ell = (ctx, x, y, rx, ry, rot = 0) => {
  ctx.beginPath();
  ctx.ellipse(
    x,
    y,
    Math.max(0.01, rx),
    Math.max(0.01, ry),
    rot,
    0,
    Math.PI * 2,
  );
};
const show = (el, on) => el.classList.toggle("hidden", !on);
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fmtKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayKey = () => fmtKey(new Date());
function lastKeys(n) {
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
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  show(t, true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => show(t, false), 3200);
}

/* ==========================================================================
   3. DATA MODEL
   Firestore: users/{ownerUid}/days/{YYYY-MM-DD}
   { date, prayers:{fajr,dhuhr,asr,maghrib,isha}, study(h), screen(h), deeds(n), quran(pages), note }
   ========================================================================== */
const PRAYERS = [
  { id: "fajr", name: "Fajr", icon: "🌅", color: "#ff8fb1" },
  { id: "dhuhr", name: "Dhuhr", icon: "☀️", color: "#fcc419" },
  { id: "asr", name: "Asr", icon: "🌤️", color: "#ff922b" },
  { id: "maghrib", name: "Maghrib", icon: "🌇", color: "#e64980" },
  { id: "isha", name: "Isha", icon: "🌙", color: "#8ea2ff" },
];

function normalize(raw, date) {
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
const prayerCount = (d) => PRAYERS.filter((p) => d.prayers[p.id]).length;

/** Turns raw history into everything the garden needs to render. */
function deriveState(map, range) {
  const list = lastKeys(range).map((k) => normalize(map[k], k));
  const totalStudy = Object.values(map).reduce(
    (a, d) => a + (+d.study || 0),
    0,
  );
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
const emptyState = () => ({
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

function weekStats(map) {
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

function demoData() {
  const notes = [
    "Helped a neighbour with groceries",
    "Donated to the local food bank",
    "Visited a sick friend",
    "Fed the street cats",
    "Gave sadaqah after Jumu'ah",
    "Taught a younger student",
  ];
  const m = {};
  lastKeys(30).forEach((k, i) => {
    const prayers = {};
    PRAYERS.forEach(
      (p, j) => (prayers[p.id] = hash(i + 1, j + 20) > (i > 25 ? 0.05 : 0.22)),
    );
    const deeds = Math.floor(hash(i, 4) * 3.5);
    m[k] = {
      date: k,
      prayers,
      study: +(0.5 + hash(i, 2) * 4).toFixed(2),
      screen: +(
        i >= 27 ? 1.5 + hash(i, 3) * 1.5 : 1.5 + hash(i, 3) * 6.5
      ).toFixed(2),
      deeds,
      quran: Math.floor(hash(i, 5) * 12),
      note: deeds ? notes[i % notes.length] : "",
    };
  });
  return m;
}

/* ==========================================================================
   4. STORAGE  (শুধু এই ফোনের localStorage — কোনো ক্লাউড নেই)
      অ্যাপ আনইনস্টল করলে এই সব ডেটা মুছে যায়।
   ========================================================================== */
const LS = { data: "plg-data-v1", profile: "plg-profile-v1" };

/** একটা দিনে কোনো আসল তথ্য নেই (সব শূন্য/ফাঁকা)? */
const isBlankDay = (r) =>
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

class LocalAdapter {
  constructor() {
    this.subs = new Set();
    addEventListener("storage", (e) => {
      if (e.key === LS.data) this._emit();
    });
    this._tidy(); // আগের ফাঁকা রেকর্ড পরিষ্কার
  }
  _read() {
    try {
      return JSON.parse(localStorage.getItem(LS.data)) || {};
    } catch {
      return {};
    }
  }
  _tidy() {
    const all = this._read();
    let dirty = false;
    for (const k of Object.keys(all)) {
      if (isBlankDay(all[k])) {
        delete all[k];
        dirty = true;
      }
    }
    if (dirty) localStorage.setItem(LS.data, JSON.stringify(all));
  }
  _emit() {
    const d = this._read();
    this.subs.forEach((f) => f(d));
  }
  subscribe(cb) {
    this.subs.add(cb);
    cb(this._read());
    return () => this.subs.delete(cb);
  }
  async saveDay(day) {
    const all = this._read();
    const merged = { ...all[day.date], ...day, updatedAt: Date.now() };
    if (!merged.rest) delete merged.rest;
    if (isBlankDay(merged)) delete all[day.date];
    else all[day.date] = merged;
    localStorage.setItem(LS.data, JSON.stringify(all));
    this._emit();
  }
  async clearAll() {
    localStorage.removeItem(LS.data);
    this._emit();
  }
}
/* ---------- ব্যবহারকারীর প্রোফাইল (নাম, জন্মতারিখ, লিঙ্গ) ---------- */
function getProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(LS.profile));
    return p && p.name ? p : null;
  } catch {
    return null;
  }
}
function saveProfile(p) {
  localStorage.setItem(LS.profile, JSON.stringify(p));
}

/* ---------- সময় অনুযায়ী সম্ভাষণ ---------- */
function greetingFor(hour) {
  const g = CONFIG.greeting;
  if (hour >= g.night || hour < g.morning)
    return { text: "Good Night", icon: "🌙" };
  if (hour < g.afternoon) return { text: "Good Morning", icon: "🌅" };
  if (hour < g.evening) return { text: "Good Afternoon", icon: "☀️" };
  return { text: "Good Evening", icon: "🌇" };
}

/* ==========================================================================
   5. VILLAGE GARDEN RENDERER (Canvas 2D)
   Draw order: scene → lighting tint (source-atop) → glow → sky (destination-over)
   ========================================================================== */
const SKY = [
  // hour, top, bottom, tint[r,g,b,a], ambient
  [0, [11, 16, 38], [26, 35, 71], [10, 16, 48, 0.5], 0.3],
  [5, [20, 27, 61], [58, 58, 107], [10, 16, 48, 0.42], 0.38],
  [6.3, [74, 90, 154], [244, 160, 122], [255, 150, 100, 0.16], 0.65],
  [8, [90, 169, 230], [207, 234, 255], [255, 255, 255, 0], 1],
  [16.5, [79, 154, 224], [255, 226, 176], [255, 230, 180, 0.06], 0.95],
  [18.2, [90, 111, 176], [255, 154, 98], [255, 130, 70, 0.2], 0.75],
  [19.7, [31, 39, 80], [106, 74, 122], [30, 30, 80, 0.35], 0.5],
  [21.5, [11, 16, 38], [26, 35, 71], [10, 16, 48, 0.5], 0.3],
  [24, [11, 16, 38], [26, 35, 71], [10, 16, 48, 0.5], 0.3],
];
function skyAt(h) {
  h = ((h % 24) + 24) % 24;
  let i = 0;
  while (i < SKY.length - 2 && h >= SKY[i + 1][0]) i++;
  const a = SKY[i],
    b = SKY[i + 1],
    t = clamp((h - a[0]) / (b[0] - a[0]));
  return {
    top: mix(a[1], b[1], t),
    bot: mix(a[2], b[2], t),
    tint: mix(a[3], b[3], t),
    amb: lerp(a[4], b[4], t),
  };
}
function phaseOf(h) {
  if (h < 4.5 || h >= 20.5) return ["🌙", "Night"];
  if (h < 7) return ["🌅", "Dawn"];
  if (h < 16.5) return ["☀️", "Day"];
  return ["🌇", "Sunset"];
}

/* Flower heads — drawn around (0,0) in local units. k = saturation factor, w = wilt */
const FLOWERS = {
  fajr: {
    h: 38,
    head(c, k, w) {
      // tulip
      const col = (l) => hsl(338, 85 * k, l - w * 8);
      [
        [-0.5, 66],
        [0.5, 66],
        [0, 75],
      ].forEach(([an, l]) => {
        c.fillStyle = col(l);
        ell(c, Math.sin(an) * 4, -Math.cos(an) * 6.5, 4.3, 8, an);
        c.fill();
      });
      c.fillStyle = col(56);
      ell(c, 0, -1, 4, 3);
      c.fill();
    },
  },
  dhuhr: {
    h: 60,
    head(c, k, w) {
      // sunflower
      for (let r = 0; r < 2; r++) {
        c.fillStyle = hsl(r ? 40 : 47, 95 * k, (r ? 48 : 56) - w * 8);
        for (let i = 0; i < 14; i++) {
          const an = (i / 14) * 6.283 + r * 0.22,
            d = 9.5 - r * 1.5;
          ell(c, Math.cos(an) * d, Math.sin(an) * d, 5.2 - r * 0.5, 2.3, an);
          c.fill();
        }
      }
      c.fillStyle = hsl(25, 55 * k + 10, 24);
      ell(c, 0, 0, 6.2, 6.2);
      c.fill();
      c.fillStyle = hsl(30, 50 * k + 10, 40);
      for (let i = 0; i < 7; i++) {
        const an = i * 2.4;
        ell(c, Math.cos(an) * i * 0.65, Math.sin(an) * i * 0.65, 0.8, 0.8);
        c.fill();
      }
    },
  },
  asr: {
    h: 44,
    head(c, k, w) {
      // marigold
      c.fillStyle = hsl(27, 100 * k, 48 - w * 8);
      for (let i = 0; i < 10; i++) {
        const an = (i / 10) * 6.283;
        ell(c, Math.cos(an) * 6, Math.sin(an) * 6, 4.6, 2.7, an);
        c.fill();
      }
      c.fillStyle = hsl(38, 100 * k, 58 - w * 8);
      for (let i = 0; i < 8; i++) {
        const an = (i / 8) * 6.283 + 0.3;
        ell(c, Math.cos(an) * 3.4, Math.sin(an) * 3.4, 3.2, 2, an);
        c.fill();
      }
      c.fillStyle = hsl(20, 90 * k, 40);
      ell(c, 0, 0, 2, 2);
      c.fill();
    },
  },
  maghrib: {
    h: 50,
    head(c, k, w) {
      // rose
      [
        [8, 37],
        [6.3, 45],
        [4.5, 53],
        [2.6, 62],
      ].forEach(([r, l], i) => {
        c.fillStyle = hsl(340 + i * 3, 72 * k, l - w * 8);
        ell(c, i * 0.4, -i * 0.3, r, r);
        c.fill();
      });
      c.strokeStyle = "rgba(80,0,30,.45)";
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(0, 0, 3.6, 0.5, 4.2);
      c.stroke();
    },
  },
  isha: {
    h: 42,
    head(c, k, w) {
      // moon-flower
      c.beginPath();
      for (let i = 0; i < 12; i++) {
        const r = i % 2 ? 3.6 : 9.5,
          an = (i / 12) * 6.283 - 1.57;
        i
          ? c.lineTo(Math.cos(an) * r, Math.sin(an) * r)
          : c.moveTo(Math.cos(an) * r, Math.sin(an) * r);
      }
      c.closePath();
      c.fillStyle = hsl(225, 70 * k, 95 - w * 10);
      c.fill();
      c.strokeStyle = hsl(232, 55 * k, 78);
      c.lineWidth = 0.8;
      c.stroke();
      c.fillStyle = hsl(48, 95 * k, 60);
      ell(c, 0, 0, 2.3, 2.3);
      c.fill();
    },
  },
};

/** ধাপ ১.৪: প্রতি ফ্রেমে নতুন অ্যারে বানানোর বদলে পুনর্ব্যবহারযোগ্য বাফারে সাজানো।
 *  একই বাফার একাধিক মেথড একসাথে ব্যবহার করবে না — কোনোটি শেষ না হওয়া পর্যন্ত অন্যটি শুরু হয় না। */
const sortByY = (list, buf) => {
  buf.length = 0;
  for (let i = 0; i < list.length; i++) if (!list[i].gone) buf.push(list[i]);
  buf.sort((a, b) => a.y - b.y);
  return buf;
};

class Garden {
  constructor(canvas, { onHover } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onHover = onHover;
    this.state = emptyState();
    this.manualHour = null;
    this.t = 0;
    this.last = 0;
    // Keep the full desktop rendering rate; use a slightly lighter cadence on touch devices.
    // ধাপ ১: ডিভাইসের ধরন একবার মাপা হয় (প্রতিবার matchMedia নয়) এবং
    // baseFrameInterval = সর্বোচ্চ যে রেটে চালানো যায়; adaptBudget() সেটার মধ্যে থেকে কমায়।
    this.coarse = matchMedia("(pointer: coarse)").matches;
    this.baseFrameInterval = this.coarse ? 1000 / 50 : 0;
    this.frameInterval = this.baseFrameInterval;
    this.ftAvg = 0;
    this.ftN = 0;
    this.hover = null;
    // animated (eased) values
    this.g = 0.1;
    this.dens = 1;
    this.wilt = 0;
    this.lush = 0.25;
    this.fruitN = 0;
    this.riverN = 0;
    this.anim = new Map();
    // Reuse pre-rendered flower heads: their geometry and colors do not change
    // every frame, while the stem and sway remain fully animated.
    this.flowerHeadCache = new Map();
    this.dayLabelCache = new Map();
    // ধাপ ১: দিনের লেবেল স্প্রাইট (shadowBlur+fillText বন্ধ করে drawImage)
    this.labelSprites = new Map();
    this.fruitCache = new Map(); // ফলের শরীরের স্প্রাইট (ধাপ ১.৬)
    // ধাপ ১-গ: পাতার স্প্রাইট — সীমা ৬০০ (≈১.৫ MB), সীমা পূর্ণ হলে পুরনোগুলো ফেলে দেওয়া হয়
    this.leafCache = new Map();
    this.baseT = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; // ফ্রেমের মূল ট্রান্সফরম
    // ধাপ ১-ঘ: ঘাস/বীজ/ক্লোভারের জ্যামিতি — প্রতি ফ্রেমে ~২৫০০টি ছোট অ্যারে বানানো বন্ধ
    this._grass = [[], [], [], []];
    this._seeds = [];
    this._clovers = [];
    this._weedColors = new Map(); // আগাছার রঙ স্থির — একবার বানিয়ে রাখা হয়
    // ধাপ ১-ঘ: পুল — প্রতি ফ্রেমে নতুন অবজেক্ট বানানো হয় না (GC চাপ কমে)
    this._tipPool = [];
    this._fruitPool = [];
    this._hitPool = []; // দিনের হিট-বক্স (drawPatch)
    this.base = { x: 0, y: 0 };
    this._c = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
    // ধাপ ১: স্থির লেয়ার — পাহাড়ের মতো যা প্রতি ফ্রেমে হুবহু একই
    this.staticLayers = new StaticLayers(3); // ফুল-স্ক্রিন ক্যানভাস বলে সংখ্যা কম রাখা
    this.dpr = 1;
    // প্রাণীদের y-অনুযায়ী সাজানোর জন্য পুনর্ব্যবহারযোগ্য বাফার (প্রতি ফ্রেমে নতুন অ্যারে নয়)
    this._sortBufs = { cows: [], goats: [], hens: [], night: [] };
    // ধাপ ১.৬: ডালের জ্যামিতি প্রতি ফ্রেমে অ্যারেতে জমা হয়, শেষে গভীরতা অনুযায়ী
    // একসাথে আঁকা হয় (৭টি stroke, কয়েকশো নয়)। প্রতিটি গভীরতার রঙ/পুরুত্ব একই।
    this.branchSegs = Array.from({ length: 7 }, () => []);
    this.windowGlows = []; // frame() এ খালি করা হয়, পাহাড়ের জানালা এখানে জমা হয়
    // ফন্ট লোড হলে আগের লেবেল স্প্রাইট ফেলে দিতে হবে (নইলে ফলব্যাক ফন্টে ক্যাশ থেকে যায়)
    if (document.fonts && document.fonts.ready)
      document.fonts.ready
        .then(() => this.labelSprites.clear())
        .catch(() => {});
    perf.register(() => ({
      layers: this.staticLayers.size,
      layerMB: (this.staticLayers.bytes() / 1048576).toFixed(1),
      grads: gradientCount(this.ctx),
      labels: this.labelSprites.size,
    }));
    this.today = todayKey();
    this.drops = [];
    this.ripples = [];
    this.falling = [];
    this.dropAcc = 0;
    this.leafAcc = 0;
    this.tips = [];
    this.fruitPts = [];
    this.glowPts = [];
    this.hits = [];
    this.boatLantern = null;
    this.crown = { x0: 0, x1: 0, y0: 0, y1: 0, ok: false };

    // Sky & nature elements
    this.stars = Array.from({ length: 90 }, (_, i) => ({
      x: hash(i, 1),
      y: hash(i, 2) * 0.5,
      r: hash(i, 3) * 1.3 + 0.3,
      p: hash(i, 4) * 6,
    }));
    this.clouds = Array.from({ length: 6 }, (_, i) => ({
      x: hash(i, 5),
      y: 0.05 + hash(i, 6) * 0.2,
      s: 0.7 + hash(i, 7) * 0.8,
      v: 0.004 + hash(i, 8) * 0.006,
    }));
    this.fireflies = Array.from({ length: 22 }, (_, i) => ({
      x: hash(i, 9),
      y: hash(i, 10),
      p: hash(i, 11) * 6,
      s: 0.5 + hash(i, 12),
    }));
    this.butterflies = Array.from({ length: SCENE.butterflyMax }, (_, i) => ({
      cx: 0.1 + hash(i, 13) * 0.8,
      cy: 0.62 + hash(i, 14) * 0.28,
      p: hash(i, 15) * 6,
      hue: [330, 45, 200, 280, 20, 160, 60][i % 7] + Math.floor(i / 7) * 25,
    }));

    // Flying birds across the sky
    this.birds = Array.from({ length: 9 }, (_, i) => ({
      x: hash(i, 81),
      y: 0.09 + hash(i, 82) * 0.25,
      v: 0.028 + hash(i, 83) * 0.025,
      s: 0.65 + hash(i, 84) * 0.55,
      p: hash(i, 85) * 6.28,
      flap: 6.5 + hash(i, 86) * 3.5,
    }));

    // Fish swimming in the river (varied colors, sizes, speeds, vertical bobbing)
    const fishColors = [
      { body: "#ff7b39", fin: "#ffb36b", belly: "#ffe3c4" }, // goldfish orange
      { body: "#f5b82e", fin: "#ffe07d", belly: "#fff5d1" }, // golden carp
      { body: "#e85d75", fin: "#ff9eb0", belly: "#ffd6de" }, // coral rohu
      { body: "#4ea8de", fin: "#90e0ef", belly: "#caf0f8" }, // silver-blue minnow
      { body: "#f28482", fin: "#f5cac3", belly: "#fff1e6" }, // salmon
      { body: "#52b788", fin: "#95d5b2", belly: "#d8f3dc" }, // river emerald
    ];
    this.fishes = Array.from({ length: 12 }, (_, i) => ({
      x: hash(i, 91),
      y: 0.22 + hash(i, 92) * 0.58, // relative depth inside river
      dir: i % 2 === 0 ? 1 : -1,
      v: 0.022 + hash(i, 93) * 0.038,
      s: 0.55 + hash(i, 94) * 0.85, // different sizes
      p: hash(i, 95) * 6.28,
      bobAmp: 1.8 + hash(i, 96) * 2.8,
      bobSpd: 1.6 + hash(i, 97) * 1.6,
      col: fishColors[i % fishColors.length],
    }));

    // Ducks floating on the river surface (daytime only)
    const duckColors = [
      { body: "#fbfbf6", wing: "#e1e6ea", head: "#fbfbf6" }, // white duck
      { body: "#b9a88f", wing: "#8a7761", head: "#2f7d5b" }, // mallard
      { body: "#f4ecd8", wing: "#ddd1b4", head: "#f4ecd8" }, // cream duck
    ];
    this.ducks = Array.from({ length: 3 }, (_, i) => ({
      x: 0.3 + i * 0.22 + hash(i, 111) * 0.06,
      y: 0.5 + hash(i, 112) * 0.28, // relative depth inside river
      dir: i % 2 === 0 ? 1 : -1,
      face: i % 2 === 0 ? 1 : -1,
      v: 0.012 + hash(i, 113) * 0.01,
      s: 0.85 + hash(i, 114) * 0.3,
      p: hash(i, 115) * 6.28,
      bobSpd: 1.1 + hash(i, 116) * 0.8,
      col: duckColors[i],
    }));

    // Village cows roaming & grazing in the meadow (দিনের বেলা)
    this.cows = [
      {
        id: 0,
        x: 0.26,
        y: 0.305,
        dir: 1,
        v: 0.022,
        s: 0.92,
        state: "graze",
        timer: 3.5,
        walkP: 0,
        headDown: 1,
        coat: "#b55d35",
        spot: "#f7f3eb",
        isSpotted: false,
      },
      {
        id: 1,
        x: 0.74,
        y: 0.315,
        dir: -1,
        v: 0.02,
        s: 0.98,
        state: "walk",
        timer: 4.2,
        walkP: 1.7,
        headDown: 0,
        coat: "#f7f4ed",
        spot: "#3d352e",
        isSpotted: true,
      },
      {
        id: 2,
        x: 0.86,
        y: 0.285,
        dir: -1,
        v: 0.025,
        s: 0.74,
        state: "idle",
        timer: 2.4,
        walkP: 3.1,
        headDown: 0,
        coat: "#d99b52",
        spot: "#fffaf0",
        isSpotted: false,
      },
    ];
    // গরুর জন্য রাত/দিনে আসা-যাওয়ার ফিল্ড (gone = মাঠের বাইরে, গোয়ালে)
    this.cows.forEach((c) => {
      c.gone = false;
      c.goAt = 0;
      c.comeAt = 0;
    });

    // Night visitors: শেয়াল (fox) ও গন্ধগোকুল (civet) — রাতে মাঠে ঘোরে
    // এখানে সংখ্যা/রঙ/গতি বদলানো যায়। x,y = শুরুর অবস্থান, v = গতি, s = আকার
    this.nocturnals = [
      {
        id: 10,
        kind: "fox",
        x: 0.22,
        y: 0.365,
        dir: 1,
        face: 1,
        v: 0.04,
        s: 1.0,
        coat: "#c8642b",
        belly: "#f4e6d2",
        tip: "#fbf3e6",
        sniffRot: 0.8,
        sniffDrop: 4,
      },
      {
        id: 11,
        kind: "fox",
        x: 0.7,
        y: 0.3,
        dir: -1,
        face: -1,
        v: 0.046,
        s: 0.92,
        coat: "#b9561f",
        belly: "#f1dfc8",
        tip: "#f8efe0",
        sniffRot: 0.8,
        sniffDrop: 4,
      },
      {
        id: 12,
        kind: "fox",
        x: 0.46,
        y: 0.4,
        dir: 1,
        face: 1,
        v: 0.052,
        s: 0.72,
        coat: "#d3763a",
        belly: "#f6e9d6",
        tip: "#fbf3e6",
        sniffRot: 0.8,
        sniffDrop: 4,
      }, // বাচ্চা শেয়াল
      {
        id: 13,
        kind: "civet",
        x: 0.84,
        y: 0.385,
        dir: -1,
        face: -1,
        v: 0.028,
        s: 0.95,
        coat: "#8a8174",
        sniffRot: 0.55,
        sniffDrop: 1.5,
      },
      {
        id: 14,
        kind: "civet",
        x: 0.12,
        y: 0.295,
        dir: 1,
        face: 1,
        v: 0.032,
        s: 0.85,
        coat: "#7d756a",
        sniffRot: 0.55,
        sniffDrop: 1.5,
      },
    ].map((a, i) => ({
      state: "walk",
      timer: 2 + i * 0.9,
      walkP: i * 1.9,
      head: 0.1,
      drop: 0,
      gone: true,
      goAt: 0,
      comeAt: 0,
      flipAt: 0,
      flipped: false,
      ...a,
    }));
    // Goats & hens in the meadow (daytime only, same day/night rules as the cows)
    this.goats = [
      {
        id: 20,
        x: 0.4,
        y: 0.345,
        dir: 1,
        v: 0.024,
        s: 0.8,
        state: "graze",
        timer: 3,
        walkP: 0,
        headDown: 1,
        coat: "#efe8da",
        mark: "#8a6a4a",
      },
      {
        id: 21,
        x: 0.64,
        y: 0.355,
        dir: -1,
        v: 0.027,
        s: 0.7,
        state: "walk",
        timer: 3.5,
        walkP: 1.3,
        headDown: 0,
        coat: "#4b3e34",
        mark: "#d9cdb8",
      },
    ];
    this.hens = [
      {
        id: 30,
        x: 0.3,
        y: 0.38,
        dir: 1,
        v: 0.03,
        s: 1.0,
        state: "peck",
        timer: 2,
        walkP: 0,
        headDown: 1,
        body: "#f4efe4",
        wing: "#d9d0bd",
        tail: "#cfc6b3",
        comb: "#d9363e",
      },
      {
        id: 31,
        x: 0.56,
        y: 0.39,
        dir: -1,
        v: 0.033,
        s: 1.05,
        state: "walk",
        timer: 2.5,
        walkP: 1.1,
        headDown: 0,
        body: "#a8582a",
        wing: "#8a4420",
        tail: "#3b2a20",
        comb: "#d9363e",
      },
      {
        id: 32,
        x: 0.78,
        y: 0.4,
        dir: -1,
        v: 0.028,
        s: 0.95,
        state: "idle",
        timer: 1.5,
        walkP: 2.2,
        headDown: 0,
        body: "#7a6452",
        wing: "#5d4a3a",
        tail: "#2c2420",
        comb: "#d9363e",
      },
    ];
    [...this.goats, ...this.hens].forEach((c) => {
      c.gone = false;
      c.goAt = 0;
      c.comeAt = 0;
    });
    this.isNight = null; // প্রথম ফ্রেমে ঠিক হবে
    this.nightLv = 0;
    this.eyeGlows = [];

    // রাতের আকাশে মাঝে মাঝে বাদুড় ও প্যাঁচা
    this.fliers = [];
    this.flierTimer = 1.5;

    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    // Do not continuously repaint the animated Garden while it is fully off-screen.
    // This leaves more CPU/GPU time for the sections being scrolled into view.
    this.frameRequest = 0;
    this.isInView = true;
    this.visibilityObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        this.isInView = visible;
        if (visible && !this.frameRequest && !document.hidden) {
          this.last = 0;
          this.frameRequest = requestAnimationFrame((ts) => this.frame(ts));
        } else if (!visible && this.frameRequest) {
          cancelAnimationFrame(this.frameRequest);
          this.frameRequest = 0;
        }
      },
      { threshold: 0 },
    );
    this.visibilityObserver.observe(canvas);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.frameRequest) {
        cancelAnimationFrame(this.frameRequest);
        this.frameRequest = 0;
      } else if (!document.hidden && this.isInView && !this.frameRequest) {
        this.last = 0;
        this.frameRequest = requestAnimationFrame((ts) => this.frame(ts));
      }
    });
    canvas.addEventListener("pointermove", (e) => this.pointer(e));
    canvas.addEventListener("pointerdown", (e) => this.pointer(e));
    canvas.addEventListener("pointerleave", () => {
      this.hover = null;
      this.onHover?.(null);
    });
    this.frameRequest = requestAnimationFrame((ts) => this.frame(ts));
  }
  setState(s) {
    this.state = s;
  }
  hour() {
    if (this.manualHour != null) return this.manualHour;
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width) return;
    // A lower backing resolution on touch devices substantially reduces mobile GPU fill work.
    // ধাপ ১.৫: মিড/লো-এন্ড টাচ ডিভাইসে ব্যাকিং রেজোলিউশন একটু কমে। CSS সাইজ, লেআউট
    // ও ডিজাইন অপরিবর্তিত থাকে তাই লেআউট ভাঙে না। ডেস্কটপ (সবসময় ২) ও ভালো ফোন
    // (১.৫) — কোনোটিতেই কোনো বদল হয় না; শুধু ৪ GB র‍্যাম বা ৪ কোরের নিচে ১.২৫।
    const mem = navigator.deviceMemory || 8;
    const cores = navigator.hardwareConcurrency || 8;
    const lowEnd = this.coarse && (mem <= 4 || cores <= 4);
    const mobileDpr = this.coarse ? (lowEnd ? 1.25 : 1.5) : 2;
    const dpr = Math.min(mobileDpr, devicePixelRatio || 1);
    const changed =
      dpr !== this.dpr || r.width !== this.w || r.height !== this.h;
    this.dpr = dpr;
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.sc = clamp(Math.min(this.w / 900, this.h / 520), 0.5, 1.25);
    this.hz = this.h * 0.47;
    // আকার/ডিপিআর বদলালে পুরনো স্থির লেয়ার ও স্প্রাইট ফেলে দিতে হবে,
    // নইলে ভুল আকার/রেজোলিউশনের ছবি টানা হবে (ফুলস্ক্রিন, রোটেশন, জুম)।
    if (changed) {
      this.staticLayers.clear();
      this.labelSprites.clear();
    }
  }
  pointer(e) {
    const r = this.canvas.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    // প্রতি পয়েন্টার মুভে নতুন অ্যারে কপি নয় — শেষ থেকে উল্টো খোঁজা (আগেরটাই উপরে)
    let hit = null;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const a = this.hits[i];
      if (x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1) {
        hit = a;
        break;
      }
    }
    this.hover = hit ? hit.day.date : null;
    this.onHover?.(hit ? hit.day : null, e.clientX, e.clientY);
  }

  /* ---------- দিন/রাতে প্রাণীদের আসা-যাওয়া ---------- */
  /** পর্দার বাইরে যাওয়ার দূরত্ব (স্ক্রিনের প্রস্থের ভগ্নাংশ) */
  edgeMargin() {
    return (70 * this.sc) / this.w + 0.02;
  }

  /** দিন↔রাত বদলালে প্রতিটি প্রাণী আলাদা আলাদা সময়ে যাবে/আসবে, যেন একসাথে হুড়মুড় না করে */
  scheduleShift() {
    const set = (list) =>
      list.forEach((a, i) => {
        a.goAt = this.t + i * 1.6 + Math.random() * 3;
        a.comeAt = this.t + 2 + i * 1.8 + Math.random() * 4;
      });
    set(this.cows);
    set(this.nocturnals);
    set(this.goats);
    set(this.hens);
  }

  /**
   * গরু ও রাতের প্রাণী — দুই দলের জন্যই এক নিয়ম।
   * active = এখন কি এই দলের মাঠে থাকার সময়?
   * true ফেরত দিলে প্রাণীটি মাঠে স্বাভাবিকভাবে ঘুরছে; false মানে আসছে/যাচ্ছে/বাইরে।
   */
  stepEdge(c, dt, active) {
    const m = this.edgeMargin();
    if (c.gone) {
      if (active && this.t >= c.comeAt) {
        // পাশ দিয়ে মাঠে ঢোকে
        c.gone = false;
        c.state = "enter";
        c.dir = Math.random() < 0.5 ? 1 : -1;
        c.x = c.dir === 1 ? -m : 1 + m;
        c.face = c.dir;
        c.timer = 3;
      }
      return false;
    }
    if (active && c.state === "leave") {
      c.state = "walk";
      c.timer = 2;
    } // মত বদলাল
    else if (!active && c.state !== "leave" && this.t >= c.goAt) {
      c.state = "leave";
      c.dir = c.x < 0.5 ? -1 : 1;
    } // কাছের প্রান্ত দিয়ে বেরোয়
    if (c.state === "leave") {
      c.x += c.dir * c.v * 1.9 * dt;
      c.walkP += dt * 8;
      if (c.x < -m || c.x > 1 + m) c.gone = true;
      return false;
    }
    if (c.state === "enter") {
      c.x += c.dir * c.v * 1.7 * dt;
      c.walkP += dt * 8;
      if (c.dir === 1 ? c.x > 0.1 : c.x < 0.9) {
        c.state = "walk";
        c.timer = 2 + Math.random() * 3;
      }
      return false;
    }
    return true;
  }

  /** আকাশে বাদুড়/প্যাঁচা পাঠানো */
  spawnFlier() {
    const dir = Math.random() < 0.5 ? 1 : -1,
      owl = Math.random() < 0.4;
    const make = (kind, back, y) => ({
      kind,
      dir,
      x: (dir === 1 ? -0.12 : 1.12) - dir * back,
      y,
      v:
        kind === "owl"
          ? 0.055 + Math.random() * 0.02
          : 0.1 + Math.random() * 0.05,
      s:
        kind === "owl"
          ? 0.95 + Math.random() * 0.25
          : 0.8 + Math.random() * 0.35,
      p: Math.random() * 6.28,
      flap: kind === "owl" ? 4.2 : 15 + Math.random() * 3,
    });
    if (owl) this.fliers.push(make("owl", 0, 0.13 + Math.random() * 0.17));
    else {
      this.fliers.push(make("bat", 0, 0.1 + Math.random() * 0.2));
      if (Math.random() < 0.4)
        this.fliers.push(
          make("bat", 0.07 + Math.random() * 0.05, 0.12 + Math.random() * 0.2),
        );
    }
  }

  update(dt, sky) {
    const s = this.state,
      e = 1 - Math.exp(-dt * 2);
    this.g += (s.g - this.g) * e;
    this.dens += (s.dens - this.dens) * e;
    this.wilt += (s.wilt - this.wilt) * e;
    this.lush += (s.lush - this.lush) * e;
    this.fruitN += (s.fruits - this.fruitN) * (1 - Math.exp(-dt * 1.5));
    this.riverN += (clamp(s.quran / 60) - this.riverN) * e;
    this.ease = 1 - Math.exp(-dt * 1.7);

    // Update fish swimming across the river & bobbing up/down
    const activeFishes = 6 + Math.round(this.riverN * 6);
    for (let i = 0; i < activeFishes; i++) {
      const f = this.fishes[i];
      f.x += f.dir * f.v * dt;
      if (f.x > 1.06) {
        f.x = 1.06;
        f.dir = -1;
      } else if (f.x < -0.06) {
        f.x = -0.06;
        f.dir = 1;
      }
      // occasional natural turn in the river
      if (f.x > 0.15 && f.x < 0.85 && Math.random() < dt * 0.01) {
        f.dir *= -1;
      }
    }

    // ---- রাত নামল না ভোর হলো? (hysteresis দিয়ে, যেন বারবার না বদলায়) ----
    const nightNow = clamp((0.72 - sky.amb) / 0.4);
    this.nightLv = nightNow;
    if (this.isNight === null) {
      // প্রথমবার: যে সময়, সেই প্রাণীরাই মাঠে
      this.isNight = nightNow > 0.4;
      this.cows.forEach((c) => (c.gone = this.isNight));
      this.goats.forEach((c) => (c.gone = this.isNight));
      this.hens.forEach((c) => (c.gone = this.isNight));
      this.nocturnals.forEach((a) => (a.gone = !this.isNight));
    } else if (!this.isNight && nightNow > 0.45) {
      this.isNight = true;
      this.scheduleShift();
    } else if (this.isNight && nightNow < 0.2) {
      this.isNight = false;
      this.scheduleShift();
    }

    // Ducks drifting along the river surface (see drawDucks)
    this.ducks.forEach((d) => {
      const sp = d.v * (0.6 + 0.4 * Math.sin(this.t * 0.4 + d.p));
      d.x += d.dir * sp * dt;
      if (d.x > 0.94) {
        d.x = 0.94;
        d.dir = -1;
      } else if (d.x < 0.06) {
        d.x = 0.06;
        d.dir = 1;
      }
      // now and then turn around in mid-river
      if (d.x > 0.2 && d.x < 0.8 && Math.random() < dt * 0.03) d.dir *= -1;
      d.face += (d.dir - d.face) * (1 - Math.exp(-dt * 5)); // smooth turn
    });

    // Update cows walking across the field & stopping to graze (শুধু দিনে)
    this.cows.forEach((c) => {
      if (this.stepEdge(c, dt, !this.isNight)) {
        c.timer -= dt;
        if (c.timer <= 0) {
          const r = Math.random();
          if (c.state === "walk") {
            c.state = r < 0.72 ? "graze" : "idle";
            c.timer = 3.0 + Math.random() * 3.5;
          } else if (c.state === "graze") {
            c.state = r < 0.75 ? "walk" : "idle";
            c.timer = 2.5 + Math.random() * 4.0;
            if (c.state === "walk" && Math.random() < 0.35) c.dir *= -1;
          } else {
            c.state = r < 0.6 ? "walk" : "graze";
            c.timer = 3.0 + Math.random() * 3.5;
          }
        }
        if (c.state === "walk") {
          c.x += c.dir * c.v * dt;
          c.walkP += dt * 7.2;
          if (c.x > 0.93) {
            c.x = 0.93;
            c.dir = -1;
          }
          if (c.x < 0.07) {
            c.x = 0.07;
            c.dir = 1;
          }
        }
      }
      const targetHead = c.state === "graze" ? 1 : 0;
      c.headDown += (targetHead - c.headDown) * (1 - Math.exp(-dt * 4.5));
    });

    // Goats: walk, stop, graze (daytime only)
    this.goats.forEach((c) => {
      if (this.stepEdge(c, dt, !this.isNight)) {
        c.timer -= dt;
        if (c.timer <= 0) {
          const r = Math.random();
          if (c.state === "walk") {
            c.state = r < 0.6 ? "graze" : "idle";
            c.timer = 2.5 + Math.random() * 3;
          } else if (c.state === "graze") {
            c.state = r < 0.7 ? "walk" : "idle";
            c.timer = 2 + Math.random() * 3.5;
            if (c.state === "walk" && Math.random() < 0.4) c.dir *= -1;
          } else {
            c.state = r < 0.6 ? "walk" : "graze";
            c.timer = 2 + Math.random() * 3;
          }
        }
        if (c.state === "walk") {
          c.x += c.dir * c.v * dt;
          c.walkP += dt * 8;
          if (c.x > 0.93) {
            c.x = 0.93;
            c.dir = -1;
          }
          if (c.x < 0.07) {
            c.x = 0.07;
            c.dir = 1;
          }
        }
      }
      c.headDown +=
        ((c.state === "graze" ? 1 : 0) - c.headDown) * (1 - Math.exp(-dt * 5));
    });

    // Hens: short walks, then peck the ground (daytime only)
    this.hens.forEach((c) => {
      if (this.stepEdge(c, dt, !this.isNight)) {
        c.timer -= dt;
        if (c.timer <= 0) {
          const r = Math.random();
          if (c.state === "walk") {
            c.state = r < 0.7 ? "peck" : "idle";
            c.timer = 1.5 + Math.random() * 2.5;
          } else {
            c.state = r < 0.5 ? "walk" : "peck";
            c.timer =
              c.state === "walk"
                ? 1 + Math.random() * 2
                : 1.5 + Math.random() * 2.5;
            if (c.state === "walk" && Math.random() < 0.4) c.dir *= -1;
          }
        }
        if (c.state === "walk") {
          c.x += c.dir * c.v * dt;
          c.walkP += dt * 12;
          if (c.x > 0.93) {
            c.x = 0.93;
            c.dir = -1;
          }
          if (c.x < 0.07) {
            c.x = 0.07;
            c.dir = 1;
          }
        }
      }
      c.headDown +=
        ((c.state === "peck" ? 1 : 0) - c.headDown) * (1 - Math.exp(-dt * 6));
    });

    // শেয়াল ও গন্ধগোকুল: হাঁটে → থামে → এদিক-ওদিক তাকায় / মাটি শোঁকে (শুধু রাতে)
    const k5 = 1 - Math.exp(-dt * 5);
    this.nocturnals.forEach((a) => {
      if (this.stepEdge(a, dt, this.isNight)) {
        a.timer -= dt;
        if (a.state === "look" && !a.flipped && a.timer <= a.flipAt) {
          // তাকাতে তাকাতে উল্টো দিকে ঘুরে দেখে
          a.flipped = true;
          if (Math.random() < 0.6) a.dir *= -1;
        }
        if (a.timer <= 0) {
          if (a.state === "walk") {
            const r = Math.random();
            a.state = r < 0.42 ? "look" : r < 0.82 ? "sniff" : "walk";
            a.timer =
              a.state === "walk"
                ? 3 + Math.random() * 3
                : 2.4 + Math.random() * 3;
            a.flipAt = a.timer * (0.3 + Math.random() * 0.35);
            a.flipped = false;
          } else {
            a.state = "walk";
            a.timer = 4 + Math.random() * 5;
            if (Math.random() < 0.35) a.dir *= -1;
          }
        }
        if (a.state === "walk") {
          a.x += a.dir * a.v * dt;
          a.walkP += dt * (a.kind === "fox" ? 9 : 8);
          if (a.x > 0.93) {
            a.x = 0.93;
            a.dir = -1;
          }
          if (a.x < 0.07) {
            a.x = 0.07;
            a.dir = 1;
          }
        }
      }
      a.face += (a.dir - a.face) * (1 - Math.exp(-dt * 7)); // ঘুরে দাঁড়ানো মসৃণ
      const tgt =
        a.state === "look"
          ? -0.22 + Math.sin(this.t * 1.6 + a.id * 2) * 0.1 // মাথা তুলে চারপাশ দেখে
          : a.state === "sniff"
            ? a.sniffRot + Math.sin(this.t * 8 + a.id) * 0.05 // নাক নামিয়ে শোঁকে
            : a.kind === "fox"
              ? 0.08
              : 0.16;
      a.head += (tgt - a.head) * k5;
      a.drop += ((a.state === "sniff" ? a.sniffDrop : 0) - a.drop) * k5;
    });

    // বাদুড়/প্যাঁচা: গভীর রাতে মাঝে মাঝে এক-দুটি
    if (nightNow > 0.5) {
      this.flierTimer -= dt;
      if (this.flierTimer <= 0 && this.fliers.length < 2) {
        this.spawnFlier();
        this.flierTimer = 5 + Math.random() * 8;
      }
    }
    this.fliers.forEach((f) => (f.x += f.dir * f.v * dt));
    this.fliers = this.fliers.filter((f) =>
      f.dir === 1 ? f.x < 1.14 : f.x > -0.14,
    );
    if (nightNow < 0.1) this.fliers.length = 0;
    this.updateBirdEvent(dt);
  }

  frame(ts) {
    this.frameRequest = requestAnimationFrame((t) => this.frame(t));
    if (!this.w || !this.isInView || document.hidden) return;
    // Avoid spending a full render on every display refresh on phones; simulation
    // time is still measured from the previous rendered frame for smooth motion.
    if (this.frameInterval && ts - this.last < this.frameInterval) return;
    const t0 = performance.now();
    perf.begin();
    const dt = Math.min(0.05, (ts - this.last) / 1000 || 0.016);
    this.last = ts;
    this.t += dt;
    const { ctx, w, h } = this;
    const hour = this.hour(),
      sky = skyAt(hour);
    perf.split("sim");
    this.update(dt, sky);
    this.today = todayKey();
    // অ্যারেগুলো খালি করে রাখা হয় (নতুন অ্যারে তৈরি করা হয় না)
    this.glowPts.length = 0;
    this.hits.length = 0;
    this.boatLantern = null;
    this.windowGlows.length = 0;
    this.eyeGlows.length = 0;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    perf.split("static");
    this.drawHills();
    this.drawGround();
    this.drawRiverAndBoat();
    perf.split("animals");
    this.drawCows();
    this.drawGoats();
    this.drawHens();
    this.drawEgret();
    this.drawNightAnimals();
    perf.split("tree");
    this.drawTree();
    this.drawBirdEvent();
    this.drawFx(dt);
    this.drawRows();
    perf.split("light");
    // ambient light tint (only on painted pixels)
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = rgb(sky.tint, sky.tint[3]);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    this.drawGlow(sky);
    ctx.globalCompositeOperation = "destination-over";
    this.drawBirds(sky);
    this.drawNightFliers();
    this.drawSky(sky, hour);
    ctx.globalCompositeOperation = "source-over";
    perf.end();
    this.adaptBudget(performance.now() - t0);
  }
  /** ধাপ ১.৫: গড় ফ্রেম সময় দেখে ফ্রেম রেট নিজে থেকে কমানো/বাড়ানো (কোয়ালিটি অপরিবর্তিত)। */
  adaptBudget(ms) {
    this.ftAvg = this.ftAvg ? this.ftAvg * 0.9 + ms * 0.1 : ms;
    if (++this.ftN < 90) return;
    this.ftN = 0;
    const base = this.baseFrameInterval,
      cur = this.frameInterval || 16.7;
    if (this.ftAvg > 18 && cur < 33.4)
      this.frameInterval = Math.min(33.4, cur + 4);
    else if (this.ftAvg < 11 && this.frameInterval > base)
      this.frameInterval = Math.max(base, this.frameInterval - 4);
  }
  /* ---------- Bird visits: kingfisher on the mooring pole (decoration only) ---------- */
  startKingfisher() {
    const K = BIRD_EVENT.kingfisher,
      { w, h, sc } = this,
      p = this.pole;
    const r = Math.random();
    const inDir = Math.random() < 0.5 ? 1 : -1; // 1 = comes from the left, flies right
    const side = Math.random() < K.pRight ? 1 : -1; // dive side: 1 = right of the pole, -1 = left
    const e = {
      kind: "kingfisher",
      ph: "in",
      age: 0,
      dur: 1,
      t: 0,
      inDir,
      outDir: Math.random() < K.pBack ? -inDir : inDir, // back where it came from, or on to the other side
      px: p.x,
      py: p.y - 17 * sc,
      side,
      diveX: p.x + side * (side > 0 ? K.gapR : K.gapL) * sc,
      diveY: p.y + 4 * sc,
      dive: r < K.pCatch + K.pEmpty,
      catch: r < K.pCatch,
      fish: false,
      sitFor: birdRand(K.sit),
      x: inDir > 0 ? -w * 0.06 : w * 1.06,
      y: h * (0.08 + Math.random() * 0.1),
      x0: 0,
      y0: 0,
      ty: 0,
      face: inDir,
      faceT: inDir,
      up: 0,
      hp: 0, // head angle (0 = straight, + = looking down, - = looking up)
      hpT: 0,
      hs: 1, // head turned sideways (1 = side view, 0.5 = turned away/toward us)
      hsT: 1,
      lean: 0, // body leans forward when it is about to dive
      leanT: 0,
      look: 1,
      pitch: 0,
      hidden: false,
      splashed: false,
      rip: [],
      spl: [],
    };
    e.x0 = e.x;
    e.y0 = e.y;
    e.dur = clamp(
      Math.hypot(e.px - e.x, e.py - e.y) / (K.speed * sc),
      1.8,
      4.5,
    );
    this.bev = e;
  }
  kfGo(e, ph, dur) {
    e.ph = ph;
    e.age = 0;
    e.dur = Math.max(dur, 0.01);
    e.x0 = e.x;
    e.y0 = e.y;
  }
  kfAway(e) {
    const { w, h, sc } = this,
      K = BIRD_EVENT.kingfisher;
    const tx = e.outDir > 0 ? w * 1.08 : -w * 0.08;
    e.ty = Math.max(h * 0.06, e.y - h * 0.2);
    this.kfGo(e, "away", clamp(Math.abs(tx - e.x) / (K.speed * sc), 1.3, 4.5));
  }
  kfSplash(e, k) {
    const sc = this.sc;
    e.rip.push(
      { x: e.diveX, y: e.diveY + 1, age: 0 },
      { x: e.diveX, y: e.diveY + 1, age: -0.2 },
      { x: e.diveX, y: e.diveY + 1, age: -0.4 },
    );
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * (0.15 + 0.7 * Math.random()),
        sp = (60 + Math.random() * 90) * sc * k;
      e.spl.push({
        x: e.diveX + (Math.random() - 0.5) * 6 * sc,
        y: e.diveY - 1 * sc,
        vx: Math.cos(a) * sp * 0.6,
        vy: Math.sin(a) * sp,
      });
    }
  }
  updateBirdEvent(dt) {
    const B = BIRD_EVENT,
      K = B.kingfisher,
      pole = this.pole;
    if (!pole) return; // river not drawn yet (very first frame)
    const { w, sc } = this;
    const night = !!this.isNight;
    const e = this.bev;

    // waiting for the next visitor (never at night)
    if (!e) {
      if (this.birdWait == null) this.birdWait = birdRand(B.firstDelay);
      if (night) this.birdWait = Math.max(this.birdWait, B.firstDelay[0]);
      else this.birdWait -= dt;
      if (this.birdWait <= 0) this.startVisitor();
      return;
    }

    if (e.kind === "egret") {
      this.updateEgret(dt, e);
      return;
    }
    e.t += dt;
    e.age += dt;
    e.px = pole.x;
    e.py = pole.y - 17 * sc;
    e.diveX = pole.x + e.side * (e.side > 0 ? K.gapR : K.gapL) * sc;
    e.diveY = pole.y + 4 * sc;
    if (e.t > 40) {
      // safety net: never get stuck
      this.bev = null;
      this.birdWait = birdRand(B.gap);
      return;
    }
    // night is coming: fly away (a bird that has started to aim/dive finishes first)
    if (night && (e.ph === "in" || e.ph === "sit")) {
      if (e.ph === "in") e.outDir = -e.inDir;
      this.kfAway(e);
    }

    // ripples and splash drops
    e.rip.forEach((r) => (r.age += dt));
    e.rip = e.rip.filter((r) => r.age < 1.6);
    e.spl.forEach((q) => {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += 520 * sc * dt;
    });
    e.spl = e.spl.filter((q) => q.y < e.diveY);

    // head, by default straight and in line with the body (sit/aim/hop set their own)
    if (e.ph !== "sit" && e.ph !== "aim" && e.ph !== "hop") {
      e.hpT = 0;
      e.hsT = 1;
      e.leanT = 0;
    }

    const ox = e.x,
      oy = e.y;
    const p = clamp(e.age / e.dur, 0, 1);
    const ease = (q) => 1 - (1 - q) * (1 - q);
    switch (e.ph) {
      case "in": {
        const u = 1 - Math.pow(1 - p, 1.7),
          v = p * p * (3 - 2 * p);
        e.x = lerp(e.x0, e.px, u);
        e.y =
          lerp(e.y0, e.py, v) + Math.sin(p * Math.PI * 3) * 3 * sc * (1 - p);
        e.up = clamp((p - 0.82) / 0.18, 0, 1);
        e.faceT = e.inDir;
        if (p >= 1) {
          e.x = e.px;
          e.y = e.py;
          e.up = 1;
          e.look = 0.8; // first look: head straight
          this.kfGo(e, "sit", e.sitFor);
        }
        break;
      }
      case "sit": {
        e.x = e.px;
        e.y = e.py;
        e.up = 1;
        e.look -= dt;
        if (e.look <= 0) {
          const r = Math.random();
          e.hsT = 1;
          if (r < 0.5) {
            e.hpT = 0.45; // looks down at the water (most of the time)
            e.look = 1.2 + Math.random() * 1.6;
          } else if (r < 0.65) {
            e.hpT = 0; // head straight
            e.look = 0.6 + Math.random() * 0.9;
          } else if (r < 0.8) {
            e.hpT = -0.5; // glances up
            e.look = 0.5 + Math.random() * 0.7;
          } else if (r < 0.94) {
            e.hpT = 0.1; // head turns sideways (left/right look)
            e.hsT = 0.5;
            e.look = 0.7 + Math.random() * 0.8;
          } else {
            e.faceT = -e.faceT; // turns right around
            e.hpT = 0.2;
            e.look = 1 + Math.random();
          }
        }
        if (p >= 1) {
          if (e.dive) {
            e.hsT = 1;
            this.kfGo(e, "aim", birdRand(K.aim));
          } else this.kfAway(e);
        }
        break;
      }
      case "aim": {
        // turns to face the water (left or right of the pole), stares down, locks on
        e.x = e.px;
        e.y = e.py;
        e.up = 1;
        e.faceT = e.side;
        e.hsT = 1;
        const lock = e.age > e.dur - 0.4;
        e.hpT = lock ? 0.75 : 0.6 + Math.sin(e.age * 6) * 0.08;
        e.leanT = lock ? 0.35 : 0.12;
        if (p >= 1) this.kfGo(e, "hop", 0.35);
        break;
      }
      case "hop": {
        const u = ease(p);
        e.faceT = e.side;
        e.x = lerp(e.x0, e.px + e.side * 5 * sc, u);
        e.y = e.y0 - 11 * sc * u;
        e.up = 1 - u;
        if (p >= 1) this.kfGo(e, "plunge", 0.4);
        break;
      }
      case "plunge": {
        e.faceT = e.side;
        e.x = lerp(e.x0, e.diveX, p);
        e.y = lerp(e.y0, e.diveY + 16 * sc, p * p);
        e.up = 0;
        if (!e.splashed && e.y >= e.diveY - 10 * sc) {
          e.splashed = true;
          this.kfSplash(e, 1);
        }
        if (p >= 1) {
          e.hidden = true;
          this.kfGo(e, "under", birdRand(K.under));
        }
        break;
      }
      case "under": {
        e.x = e.diveX;
        e.y = e.diveY + 16 * sc;
        if (p >= 1) {
          e.hidden = false;
          e.fish = e.catch;
          e.faceT = e.outDir;
          this.kfSplash(e, 0.6);
          this.kfGo(e, "emerge", 0.45);
        }
        break;
      }
      case "emerge": {
        const u = ease(p);
        e.x = lerp(e.x0, e.diveX + e.outDir * 10 * sc, u);
        e.y = lerp(e.y0, e.diveY - 18 * sc, u);
        e.up = 0;
        e.faceT = e.outDir;
        if (p >= 1) this.kfAway(e);
        break;
      }
      case "away": {
        const tx = e.outDir > 0 ? w * 1.08 : -w * 0.08,
          f = Math.pow(p, 1.4);
        e.x = lerp(e.x0, tx, f);
        e.y = lerp(e.y0, e.ty, f);
        e.up = 1 - clamp(e.age / 0.3, 0, 1);
        e.faceT = e.outDir;
        if (p >= 1) {
          this.bev = null;
          this.birdWait = birdRand(B.gap);
          return;
        }
        break;
      }
    }

    // smooth turning, head movement and body tilt along the direction of travel
    e.face += (e.faceT - e.face) * (1 - Math.exp(-dt * 10));
    e.hp += (e.hpT - e.hp) * (1 - Math.exp(-dt * 8));
    e.hs += (e.hsT - e.hs) * (1 - Math.exp(-dt * 8));
    e.lean += (e.leanT - e.lean) * (1 - Math.exp(-dt * 6));
    const mv = Math.hypot(e.x - ox, e.y - oy);
    const tp =
      mv > 0.01
        ? clamp(
            Math.atan2(e.y - oy, Math.abs(e.x - ox) + 0.0001) * 0.85,
            -1.4,
            1.4,
          )
        : 0;
    e.pitch += (tp - e.pitch) * (1 - Math.exp(-dt * 12));
  }
  drawBirdEvent() {
    const e = this.bev;
    if (!e || e.kind === "egret") return; // the egret is drawn by drawEgret()
    const { ctx, sc } = this,
      s = sc * BIRD_EVENT.kingfisher.size;
    ctx.save();
    // water ripples and splash drops
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = Math.max(1, 1.1 * sc);
    e.rip.forEach((r) => {
      if (r.age < 0) return;
      const rx = (3 + r.age * 20) * sc;
      ctx.globalAlpha = (1 - r.age / 1.6) * 0.65;
      ell(ctx, r.x, r.y, rx, rx * 0.3);
      ctx.stroke();
    });
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#e8f6ff";
    e.spl.forEach((q) => {
      ell(ctx, q.x, q.y, 1.1 * sc, 1.1 * sc);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (!e.hidden) {
      if (e.ph === "plunge" || e.ph === "emerge") {
        // the part below the water line is hidden
        ctx.beginPath();
        ctx.rect(0, 0, this.w, e.diveY);
        ctx.clip();
      }
      this.drawKingfisher(e, s);
    }
    ctx.restore();
  }
  /** মাছরাঙা (white-throated kingfisher). Drawn facing right; e.x/e.y = the feet. */
  drawKingfisher(e, s) {
    const { ctx, t } = this,
      up = e.up,
      tilt = BIRD_EVENT.kingfisher.tilt + e.lean; // body angle while perched
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(e.face, 1);
    ctx.rotate(lerp(e.pitch, tilt, up)); // flying = level, perched = tilted up
    ctx.translate(1.5 * s, -1.6 * s); // feet -> body centre
    const wingA = lerp(-0.5 + Math.sin(t * 34) * 1.5, -1.5, up);
    const wing = (ang, col) => {
      ctx.save();
      ctx.translate(0.2 * s, -1 * s);
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ell(ctx, 0, -2.6 * s, 1.45 * s, 2.9 * s);
      ctx.fill();
      ctx.restore();
    };
    // tail
    ctx.fillStyle = "#1b7f93";
    ctx.beginPath();
    ctx.moveTo(-3.4 * s, -0.8 * s);
    ctx.lineTo(-7.4 * s, -0.6 * s);
    ctx.lineTo(-7.3 * s, 0.9 * s);
    ctx.lineTo(-3.4 * s, 1.3 * s);
    ctx.closePath();
    ctx.fill();
    // far wing (behind the body)
    wing(wingA + 0.25, "#0c6b7e");
    // body, blue back, bright rump, white throat
    ctx.fillStyle = "#b1622f";
    ell(ctx, 0, 0.3 * s, 4.5 * s, 2.5 * s);
    ctx.fill();
    ctx.fillStyle = "#17a2b8";
    ell(ctx, -0.9 * s, -0.9 * s, 3.5 * s, 1.4 * s, -0.04);
    ctx.fill();
    ctx.fillStyle = "#58d0e2";
    ell(ctx, -3 * s, -0.8 * s, 1.3 * s, 0.7 * s);
    ctx.fill();
    ctx.fillStyle = "#f5f0e4";
    ell(ctx, 2.9 * s, 0.5 * s, 1.8 * s, 1.3 * s);
    ctx.fill();
    // near wing
    wing(wingA, "#1493a8");
    // head + beak (+ fish). While perched the head has its own angle (e.hp)
    // measured against the horizon, so it can look straight, down or up
    // whatever the body angle is.
    ctx.save();
    ctx.translate(3.2 * s, -0.3 * s);
    ctx.rotate(up * (e.hp - tilt + Math.sin(t * 3 + 1) * 0.03));
    ctx.scale(lerp(1, e.hs, up), 1);
    ctx.translate(-3.2 * s, 0.3 * s);
    ctx.fillStyle = "#8c4624";
    ell(ctx, 4 * s, -0.7 * s, 2.4 * s, 2.2 * s);
    ctx.fill();
    ctx.fillStyle = "#d8352a";
    ctx.beginPath();
    ctx.moveTo(5.6 * s, -1.5 * s);
    ctx.lineTo(11.4 * s, -0.5 * s);
    ctx.lineTo(5.6 * s, 0.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#1b1410";
    ell(ctx, 4.9 * s, -1.3 * s, 0.5 * s, 0.5 * s);
    ctx.fill();
    if (e.fish) {
      ctx.save();
      ctx.translate(9.6 * s, -0.2 * s);
      ctx.rotate(1.25 + Math.sin(t * 14) * 0.12 * (1 - up));
      ctx.fillStyle = "#c3cfdb";
      ctx.beginPath();
      ctx.moveTo(-2.4 * s, 0);
      ctx.lineTo(-4.3 * s, -1.2 * s);
      ctx.lineTo(-4.3 * s, 1.2 * s);
      ctx.closePath();
      ctx.fill();
      ell(ctx, 0, 0, 2.7 * s, 0.95 * s);
      ctx.fill();
      ctx.fillStyle = "#eef3f8";
      ell(ctx, 0.1 * s, 0.4 * s, 2.1 * s, 0.45 * s);
      ctx.fill();
      ctx.fillStyle = "#1e293b";
      ell(ctx, 1.7 * s, -0.2 * s, 0.28 * s, 0.28 * s);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    ctx.restore();
  }

  /* ---------- Bird visits: white egret (সাদা বক), decoration only ---------- */
  startVisitor() {
    if (Math.random() < BIRD_EVENT.pEgret) this.startEgret();
    else this.startKingfisher();
  }
  /** bottom edge of the river (same formula as drawRiverAndBoat) */
  egBank() {
    return this.hz + (this.h - this.hz) * (0.2 + 0.03 * this.riverN);
  }
  startEgret() {
    const K = BIRD_EVENT.egret,
      { w, h, sc } = this;
    const inDir = Math.random() < 0.5 ? 1 : -1; // 1 = comes from the left
    const land = Math.random() >= K.pCross;
    const left = Math.random() < 0.5; // hunts on the left or the right of the tree
    const hxF = left
      ? lerp(0.3, 0.43, Math.random())
      : lerp(0.62, 0.88, Math.random());
    let lxF =
      hxF + (Math.random() < 0.5 ? -1 : 1) * (0.05 + Math.random() * 0.1);
    lxF = left ? clamp(lxF, 0.27, 0.44) : clamp(lxF, 0.57, 0.93);
    const e = {
      kind: "egret",
      ph: land ? "in" : "cross",
      age: 0,
      dur: 1,
      t: 0,
      inDir,
      outDir: !land ? inDir : Math.random() < K.pBack ? -inDir : inDir,
      hunt: Math.random() < K.pHunt,
      catch: Math.random() < K.pCatch,
      fish: false,
      lxF, // landing spot (fraction of width)
      hxF, // hunting spot (fraction of width)
      landOff: 10 + Math.random() * 8, // landing depth below the river bank
      x: inDir > 0 ? -w * 0.08 : w * 1.08,
      y: h * (0.08 + Math.random() * 0.12),
      x0: 0,
      y0: 0,
      ty: h * (0.08 + Math.random() * 0.14),
      face: inDir,
      faceT: inDir,
      fl: 1, // 1 = flying, 0 = standing
      flT: 1,
      wf: 1, // wing spread: 1 = open, 0 = folded
      wfT: 1,
      cr: 0, // crouch while stalking
      crT: 0,
      wp: Math.random() * 6, // walk phase
      mv: 0, // walking amount
      fp: Math.random() * 6, // flap phase
      ps: Math.random() * 6,
      P: EG_POSE.fly,
      C: { ...EG_POSE.fly },
      rate: 8,
      pitch: 0,
      splashed: false,
      sy: 1e9,
      rip: [],
      spl: [],
    };
    e.x0 = e.x;
    e.y0 = e.y;
    if (land) {
      const lx = w * lxF,
        ly = this.egBank() + e.landOff * sc;
      e.dur = clamp(Math.hypot(lx - e.x, ly - e.y) / (K.speed * sc), 3, 7);
    } else {
      e.dur = clamp((w * 1.16) / (K.speed * sc), 5, 14);
    }
    this.bev = e;
  }
  egGo(e, ph, dur) {
    e.ph = ph;
    e.age = 0;
    e.dur = Math.max(dur, 0.01);
    e.x0 = e.x;
    e.y0 = e.y;
  }
  egAway(e) {
    const { w, h, sc } = this,
      K = BIRD_EVENT.egret;
    if (e.ph === "in") e.outDir = e.inDir; // already flying: just carry on
    const tx = e.outDir > 0 ? w * 1.08 : -w * 0.08;
    e.ty = h * (0.07 + Math.random() * 0.1);
    this.egGo(e, "away", clamp(Math.abs(tx - e.x) / (K.speed * sc), 3.2, 7));
  }
  egEnd() {
    this.bev = null;
    this.birdWait = birdRand(BIRD_EVENT.gap);
  }
  egSplash(e, x, y) {
    const sc = this.sc;
    e.sy = y + 1 * sc;
    e.rip.push({ x, y, age: 0 }, { x, y, age: -0.2 }, { x, y, age: -0.4 });
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * (0.15 + 0.7 * Math.random()),
        sp = (50 + Math.random() * 80) * sc;
      e.spl.push({
        x: x + (Math.random() - 0.5) * 6 * sc,
        y: y - 1 * sc,
        vx: Math.cos(a) * sp * 0.6,
        vy: Math.sin(a) * sp,
      });
    }
  }
  updateEgret(dt, e) {
    const K = BIRD_EVENT.egret,
      { w, h, sc } = this,
      s = sc * K.size;
    e.t += dt;
    e.age += dt;
    if (e.t > 60) {
      // safety net: never get stuck
      this.egEnd();
      return;
    }
    // night is coming: leave (a bird that has started to strike finishes first)
    if (this.isNight && ["in", "settle", "walk", "stalk"].includes(e.ph))
      this.egAway(e);

    // ripples and splash drops
    e.rip.forEach((r) => (r.age += dt));
    e.rip = e.rip.filter((r) => r.age < 1.6);
    e.spl.forEach((q) => {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += 520 * sc * dt;
    });
    e.spl = e.spl.filter((q) => q.y < e.sy);

    // defaults for this frame (the phases below override what they need)
    e.P = EG_POSE.stand;
    e.rate = 8;
    e.flT = 0;
    e.crT = 0;
    e.wfT = 0; // wings folded unless a phase opens them
    let spd = 0;
    let fr = 9.5; // wing-beat speed

    const ox = e.x,
      oy = e.y;
    const p = clamp(e.age / e.dur, 0, 1);
    const bank = this.egBank(),
      yHunt = bank - 2.5 * sc,
      yLand = bank + e.landOff * sc;
    switch (e.ph) {
      case "cross": {
        // just flies across the sky
        const tx = e.outDir > 0 ? w * 1.08 : -w * 0.08;
        e.x = lerp(e.x0, tx, p);
        e.y = lerp(e.y0, e.ty, p) + Math.sin(p * Math.PI * 2.4) * 4 * sc;
        e.P = EG_POSE.fly;
        e.flT = 1;
        e.wfT = 1;
        e.faceT = e.inDir;
        if (p >= 1) {
          this.egEnd();
          return;
        }
        break;
      }
      case "in": {
        // glides down to the grass, flaps harder just before landing
        const lx = w * e.lxF,
          u = 1 - Math.pow(1 - p, 1.8),
          v = Math.pow(p, 1.5);
        e.x = lerp(e.x0, lx, u);
        e.y =
          lerp(e.y0, yLand, v) + Math.sin(p * Math.PI * 3) * 3 * sc * (1 - p);
        e.P = p > 0.72 ? EG_POSE.land : EG_POSE.fly; // body swings upright for landing
        e.flT = p > 0.8 ? 0 : 1; // legs come down
        e.wfT = 1; // wings stay open and flare until touchdown
        e.faceT = e.inDir;
        if (p > 0.72) fr = 12;
        if (p >= 1) {
          e.x = lx;
          e.y = yLand;
          this.egGo(e, "settle", birdRand(K.settle));
        }
        break;
      }
      case "settle": {
        e.P = EG_POSE.stand;
        e.wfT = e.age < 0.35 ? 1 : 0; // a last flutter, then the wings fold
        if (p >= 1) this.egGo(e, "walk", 40);
        break;
      }
      case "walk": {
        // slow steps with small pauses towards the water
        const hx = w * e.hxF,
          ty = e.hunt ? yHunt : yLand,
          dx = hx - e.x,
          dy = ty - e.y,
          dist = Math.hypot(dx, dy);
        spd = clamp(0.55 + 0.9 * Math.sin(e.age * 2.3 + e.ps), 0, 1);
        const step = K.walk * sc * spd * dt;
        e.P = EG_POSE.walk;
        if (Math.abs(dx) > 3) e.faceT = dx > 0 ? 1 : -1;
        if (dist <= Math.max(step, 1.5)) {
          e.x = hx;
          e.y = ty;
          if (e.hunt) this.egGo(e, "stalk", birdRand(K.stalk));
          else this.egGo(e, "after", birdRand(K.after));
        } else {
          e.x += (dx / dist) * step;
          e.y += (dy / dist) * step;
        }
        break;
      }
      case "stalk": {
        // neck lowered, body low, staring at the water
        e.P = EG_POSE.stalk;
        e.crT = 1;
        if (p >= 1) this.egGo(e, "strike", 0.5);
        break;
      }
      case "strike": {
        // body leans forward, the neck shoots out and the head goes into the water
        e.P = EG_POSE.strike;
        e.rate = 20;
        if (!e.splashed && e.C.y > -3) {
          e.splashed = true;
          this.egSplash(e, e.x + e.faceT * 27 * s, e.y - 1.5 * s);
        }
        if (p >= 1) this.egGo(e, "under", birdRand(K.under));
        break;
      }
      case "under": {
        // the head is under the water: nothing of it is drawn (like the kingfisher's dive)
        e.P = EG_POSE.strike;
        e.rate = 10;
        if (p >= 1) {
          e.fish = e.catch;
          this.egSplash(e, e.x + e.faceT * 27 * s, e.y - 1.5 * s);
          this.egGo(e, "lift", 0.6);
        }
        break;
      }
      case "lift": {
        // the head comes up out of the water, with the fish if it caught one
        e.P = EG_POSE.lift;
        e.rate = 7;
        if (p >= 1) this.egGo(e, "after", birdRand(K.after));
        break;
      }
      case "after": {
        // a caught fish is thrown back and swallowed before the bird leaves
        if (e.fish && e.age > e.dur * 0.6) e.fish = false;
        e.P = e.fish
          ? e.age > e.dur * 0.3
            ? EG_POSE.toss
            : EG_POSE.up
          : EG_POSE.stand;
        e.rate = 7;
        if (e.age > e.dur * 0.55) e.faceT = e.outDir; // turns towards the way out
        if (p >= 1) this.egAway(e);
        break;
      }
      case "away": {
        const tx = e.outDir > 0 ? w * 1.08 : -w * 0.08,
          f = Math.pow(p, 1.2),
          g = 1 - Math.pow(1 - p, 1.7);
        e.x = lerp(e.x0, tx, f);
        e.y = lerp(e.y0, e.ty, g);
        e.P = EG_POSE.fly;
        e.flT = 1;
        e.wfT = 1;
        e.faceT = e.outDir;
        if (e.age < 1.2) fr = 12.5;
        if (p >= 1) {
          this.egEnd();
          return;
        }
        break;
      }
    }

    // smooth turning, body and head movement
    e.face += (e.faceT - e.face) * (1 - Math.exp(-dt * 9));
    e.fl += (e.flT - e.fl) * (1 - Math.exp(-dt * 6));
    e.cr += (e.crT - e.cr) * (1 - Math.exp(-dt * 3));
    e.wf += (e.wfT - e.wf) * (1 - Math.exp(-dt * 6));
    e.mv += (spd - e.mv) * (1 - Math.exp(-dt * 8));
    e.wp += dt * 10.5 * e.mv;
    e.fp += dt * fr;
    const kp = 1 - Math.exp(-dt * e.rate);
    ["x", "y", "L", "sa", "b", "by", "bx", "ba"].forEach(
      (k) => (e.C[k] += (e.P[k] - e.C[k]) * kp),
    );
    const dm = Math.hypot(e.x - ox, e.y - oy);
    const tp =
      dm > 0.01
        ? clamp(
            Math.atan2(e.y - oy, Math.abs(e.x - ox) + 0.0001) * 0.6,
            -0.6,
            0.6,
          )
        : 0;
    e.pitch += (tp - e.pitch) * (1 - Math.exp(-dt * 6));
  }
  drawEgret() {
    const e = this.bev;
    if (!e || e.kind !== "egret") return;
    const { ctx, sc, t } = this,
      s = sc * BIRD_EVENT.egret.size,
      fl = e.fl;
    // how much the feet are in the shallow water (0 = on the grass)
    const wd =
      (1 - fl) * clamp(1 - (e.y - (this.egBank() - 2.5 * sc)) / (7 * sc), 0, 1);
    ctx.save();
    if (fl < 0.9) {
      // ground shadow
      ctx.fillStyle = `rgba(0,0,0,${0.16 * (1 - fl) * (1 - wd)})`;
      ell(ctx, e.x, e.y + 0.6 * s, 9 * s, 1.9 * s);
      ctx.fill();
    }
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = Math.max(1, 1.1 * sc);
    if (wd > 0.02) {
      // little rings around the feet while wading
      for (let i = 0; i < 2; i++) {
        const k = (t * 0.5 + i * 0.5) % 1;
        ctx.globalAlpha = (1 - k) * 0.6 * wd;
        ell(ctx, e.x, e.y + 0.5 * s, (4 + k * 6) * s, (1 + k * 1.6) * s);
        ctx.stroke();
      }
    }
    e.rip.forEach((r) => {
      if (r.age < 0) return;
      const rx = (3 + r.age * 20) * sc;
      ctx.globalAlpha = (1 - r.age / 1.6) * 0.65;
      ell(ctx, r.x, r.y, rx, rx * 0.3);
      ctx.stroke();
    });
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#e8f6ff";
    e.spl.forEach((q) => {
      ell(ctx, q.x, q.y, 1.1 * sc, 1.1 * sc);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    this.drawEgretBird(e, s);
    ctx.restore();
  }
  /** সাদা বক (egret). Drawn facing right; e.x/e.y = point between the feet. */
  drawEgretBird(e, s) {
    const { ctx, t } = this,
      fl = e.fl, // 1 = flying, 0 = on the ground
      wf = e.wf, // wing spread: 1 = open, 0 = folded
      P = e.C,
      th = e.fp, // wing-beat phase (both wings share it, so they always move together)
      bob = Math.cos(th) * 0.9 * fl * wf, // body rises with every down-stroke
      bx = P.bx * (1 - fl),
      by = P.by + bob,
      ba = P.ba,
      ca = Math.cos(ba),
      sa = Math.sin(ba),
      line = "rgba(72,84,98,.55)",
      soft = "rgba(72,84,98,.32)",
      lw = Math.max(0.8, 0.8 * s),
      WY = -1.5; // water surface (local units): whatever is lower is hidden under the water
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(e.face, 1);
    // tilt around the body centre along the climb / descent
    ctx.translate(0, by * s);
    ctx.rotate(e.pitch * fl);
    ctx.translate(0, -by * s);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // keep everything that goes below the water surface hidden (like the kingfisher's dive)
    const aboveWater = (fn) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-200 * s, -200 * s, 400 * s, (200 + WY) * s);
      ctx.clip();
      fn();
      ctx.restore();
    };

    // ---- wings: ONE shared phase for both, built from an arm + a hand with fanned primaries ----
    const flyWing = (far) => {
      if (wf < 0.06) return;
      const u = (Math.sin(th) + 1) / 2, // 1 = top of the up-stroke
        flap = lerp(2.35, -0.55, u),
        a = lerp(-1.5, flap, wf),
        bend = 0.45 * Math.cos(th) * wf, // wing tips lag behind the stroke
        k = 0.45 + 0.55 * wf,
        L1 = 9.5 * k,
        L2 = 12.5 * k;
      const col = far ? "#d9e1e8" : "#ffffff",
        edge = far ? "rgba(72,84,98,.25)" : soft;
      ctx.save();
      ctx.translate(bx * s, by * s);
      ctx.rotate(ba);
      ctx.translate(
        1.6 * s + (far ? -0.6 * s : 0),
        (-2.5 + (far ? -0.7 : 0)) * s,
      );
      ctx.rotate(a);
      ctx.fillStyle = col;
      ctx.strokeStyle = edge;
      ctx.lineWidth = lw * 0.8;
      // secondaries along the trailing edge of the arm
      for (let i = 0; i < 5; i++) {
        const yy = -L1 * (0.1 + 0.19 * i) * s,
          ang = Math.PI - 0.32 - i * 0.05,
          len = (6.4 - i * 0.3) * k * s;
        ell(
          ctx,
          Math.cos(ang) * len * 0.5,
          yy + Math.sin(ang) * len * 0.5,
          len * 0.5,
          1.15 * s,
          ang,
        );
        ctx.fill();
        ctx.stroke();
      }
      // arm blade
      ctx.beginPath();
      ctx.moveTo(1.5 * s, 0);
      ctx.quadraticCurveTo(2.6 * s, -L1 * 0.5 * s, 1.3 * s, -L1 * s);
      ctx.lineTo(-1.8 * s, -L1 * s);
      ctx.lineTo(-3 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // hand: primaries fanned out from the wrist
      ctx.translate(0, -L1 * s);
      ctx.rotate(bend);
      for (let i = 0; i < 7; i++) {
        const ang =
            lerp(0.1, -0.55, i / 6) + 0.1 * Math.sin(th - i * 0.35) * wf,
          len = L2 * (1 - 0.05 * i) * s,
          ax = Math.sin(ang),
          ay = -Math.cos(ang);
        ell(
          ctx,
          ax * len * 0.5,
          ay * len * 0.5,
          len * 0.5,
          1.3 * s,
          ang - Math.PI / 2,
        );
        ctx.fill();
        ctx.stroke();
      }
      ell(ctx, -0.3 * s, -3 * s, 2.3 * s, 4.6 * s);
      ctx.fill();
      ctx.restore();
    };
    // wing folded along the body (standing / walking)
    const foldedWing = () => {
      ctx.save();
      ctx.translate(bx * s, by * s);
      ctx.rotate(ba);
      ctx.globalAlpha = clamp((0.5 - wf) / 0.35);
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = line;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(5.8 * s, -2.6 * s);
      ctx.quadraticCurveTo(-1 * s, -4.8 * s, -9 * s, -2.2 * s);
      ctx.lineTo(-17.5 * s, 1.8 * s); // primaries reaching past the rump
      ctx.quadraticCurveTo(-8 * s, 4.4 * s, 0.5 * s, 3.6 * s);
      ctx.quadraticCurveTo(5.5 * s, 2.6 * s, 5.8 * s, -2.6 * s);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(72,84,98,.28)";
      ctx.lineWidth = lw * 0.7;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo((3.5 - i * 2.2) * s, (-2.6 + i * 1.5) * s);
        ctx.quadraticCurveTo(
          (-4 - i * 2) * s,
          (-2.6 + i * 1.8) * s,
          (-13 + i * 1.6) * s,
          (0.2 + i * 1.1) * s,
        );
        ctx.stroke();
      }
      ctx.restore();
    };
    flyWing(true); // far wing

    // ---- legs: two-joint legs, the heel bends backwards like a real bird's ----
    const hipY = by + 3.2,
      l1 = 10.2,
      l2 = 10.2;
    const leg = (hx, ph, col) => {
      const sw = Math.sin(e.wp + ph) * e.mv,
        lift = Math.max(0, Math.cos(e.wp + ph)) * e.mv;
      const hx0 = bx + hx,
        fx = lerp(hx + sw * 4.5, hx0 - 17, fl),
        fy = lerp(-lift * 4, by + 6.5, fl);
      let dx = fx - hx0,
        dy = fy - hipY,
        d = Math.hypot(dx, dy) || 0.001;
      const dd = Math.min(d, l1 + l2 - 0.05),
        ux = dx / d,
        uy = dy / d,
        a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd),
        hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
      let kx = hx0 + ux * a - uy * hh,
        ky = hipY + uy * a + ux * hh; // knee, pushed backwards
      if (kx > hx0 + ux * a) {
        kx = hx0 + ux * a + uy * hh;
        ky = hipY + uy * a - ux * hh;
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, 1.15 * s);
      ctx.beginPath();
      ctx.moveTo(hx0 * s, hipY * s);
      ctx.lineTo(kx * s, ky * s);
      ctx.lineTo(fx * s, fy * s);
      ctx.stroke();
      // toes
      ctx.lineWidth = Math.max(0.9, 0.9 * s);
      ctx.beginPath();
      ctx.moveTo(fx * s, fy * s);
      ctx.lineTo((fx + 3.6 - 6 * fl) * s, (fy + 0.3 - 0.4 * fl) * s);
      ctx.moveTo(fx * s, fy * s);
      ctx.lineTo((fx - 1.4 * (1 - fl)) * s, (fy + 0.2) * s);
      ctx.stroke();
    };
    leg(-2.5, Math.PI, "#3a3f45");
    leg(1.5, 0, "#1f2326");

    // ---- tail + body ----
    ctx.save();
    ctx.translate(bx * s, by * s);
    ctx.rotate(ba);
    ctx.lineWidth = lw;
    ctx.strokeStyle = line;
    ctx.fillStyle = "#f4f6f4";
    const spread = 0.05 + 0.12 * fl;
    for (let i = -1; i <= 1; i++) {
      ell(
        ctx,
        -13 * s,
        (0.9 + i * 0.9) * s,
        5.4 * s,
        1.5 * s,
        0.1 + i * spread,
      );
      ctx.fill();
      ctx.stroke();
    }
    const bodyShapes = () => {
      ell(ctx, 0, 0, 10.5 * s, 4.7 * s);
      ctx.fill();
      ell(ctx, -6.5 * s, 0.9 * s, 6.5 * s, 3.1 * s, 0.12);
      ctx.fill();
      ell(ctx, 6.6 * s, -0.7 * s, 4.7 * s, 3.9 * s);
      ctx.fill();
    };
    ctx.fillStyle = line;
    ctx.strokeStyle = line;
    ctx.lineWidth = lw * 1.9;
    [
      [0, 0, 10.5, 4.7, 0],
      [-6.5, 0.9, 6.5, 3.1, 0.12],
      [6.6, -0.7, 4.7, 3.9, 0],
    ].forEach(([x, y, rx, ry, r]) => {
      ell(ctx, x * s, y * s, rx * s, ry * s, r);
      ctx.stroke();
    });
    ctx.fillStyle = "#fbfcfa";
    bodyShapes();
    ctx.fillStyle = "#e4e9ee";
    ell(ctx, -0.5 * s, 2.5 * s, 8 * s, 1.8 * s);
    ctx.fill();
    // fine lacy back plumes
    ctx.strokeStyle = "rgba(110,124,140,.35)";
    ctx.lineWidth = Math.max(0.6, 0.6 * s);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo((3 - i * 2.4) * s, -4.2 * s);
      ctx.quadraticCurveTo(
        (-4 - i * 2.4) * s,
        (-5.2 + i * 0.3) * s,
        (-12 - i * 1.4) * s,
        (0.8 + i * 0.5) * s,
      );
      ctx.stroke();
    }
    ctx.restore();
    if (wf < 0.5) foldedWing();

    // ---- neck: tapered S-curve whose length never changes ----
    const S = { x: bx + 8 * ca + 1 * sa, y: by + 8 * sa - 1 * ca };
    const hw = {
      x: P.x + Math.sin(e.wp * 2) * 1.2 * e.mv + Math.sin(t * 1.7 + e.ps) * 0.4,
      y: P.y + Math.sin(e.wp * 2 + 1) * 0.5 * e.mv,
    };
    const pts = egNeck(S, hw, P.L, P.sa);
    const H = pts[pts.length - 1];
    const N = pts.length - 1;
    const side = (sgn) =>
      pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)],
          b = pts[Math.min(N, i + 1)],
          dx = b.x - a.x,
          dy = b.y - a.y,
          m = Math.hypot(dx, dy) || 1,
          u = i / N,
          w = lerp(3.3, 1.55, Math.pow(u, 0.7)) / 2;
        return { x: p.x + (-dy / m) * w * sgn, y: p.y + (dx / m) * w * sgn };
      });
    const A = side(1),
      B = side(-1);
    aboveWater(() => {
      ctx.beginPath();
      ctx.moveTo(A[0].x * s, A[0].y * s);
      A.forEach((p) => ctx.lineTo(p.x * s, p.y * s));
      for (let i = N; i >= 0; i--) ctx.lineTo(B[i].x * s, B[i].y * s);
      ctx.closePath();
      ctx.fillStyle = "#fbfcfa";
      ctx.fill();
      ctx.strokeStyle = line;
      ctx.lineWidth = lw;
      [A, B].forEach((E) => {
        ctx.beginPath();
        ctx.moveTo(E[3].x * s, E[3].y * s);
        for (let i = 4; i <= N; i++) ctx.lineTo(E[i].x * s, E[i].y * s);
        ctx.stroke();
      });
    });

    // near wing (in front of the neck base)
    if (wf < 0.5) foldedWing();
    flyWing(false);

    // ---- head, beak, eye (+ fish) ----
    const dx = Math.cos(P.b),
      dy = Math.sin(P.b),
      nx = -dy,
      ny = dx;
    aboveWater(() => {
      ctx.fillStyle = "#fbfcfa";
      ctx.strokeStyle = line;
      ctx.lineWidth = lw;
      ell(ctx, H.x * s, H.y * s, 3.1 * s, 1.85 * s, P.b);
      ctx.fill();
      ctx.stroke();
      // beak (long dagger) + mouth line
      ctx.fillStyle = "#f2c230";
      ctx.beginPath();
      ctx.moveTo((H.x + dx * 2 + nx * 1.0) * s, (H.y + dy * 2 + ny * 1.0) * s);
      ctx.lineTo((H.x + dx * 11.2) * s, (H.y + dy * 11.2) * s);
      ctx.lineTo((H.x + dx * 2 - nx * 0.9) * s, (H.y + dy * 2 - ny * 0.9) * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(150,110,20,.6)";
      ctx.lineWidth = Math.max(0.5, 0.5 * s);
      ctx.beginPath();
      ctx.moveTo(
        (H.x + dx * 2.2 - nx * 0.1) * s,
        (H.y + dy * 2.2 - ny * 0.1) * s,
      );
      ctx.lineTo(
        (H.x + dx * 9.2 - nx * 0.05) * s,
        (H.y + dy * 9.2 - ny * 0.05) * s,
      );
      ctx.stroke();
      // yellow face skin + eye
      ctx.fillStyle = "#e9d56a";
      ell(
        ctx,
        (H.x + dx * 1.7 - nx * 0.5) * s,
        (H.y + dy * 1.7 - ny * 0.5) * s,
        1.1 * s,
        0.6 * s,
        P.b,
      );
      ctx.fill();
      ctx.fillStyle = "#1e293b";
      ell(
        ctx,
        (H.x + dx * 1.0 - nx * 0.55) * s,
        (H.y + dy * 1.0 - ny * 0.55) * s,
        0.45 * s,
        0.45 * s,
      );
      ctx.fill();
      if (e.fish) {
        const fs = s * 1.35;
        ctx.save();
        ctx.translate((H.x + dx * 8.6) * s, (H.y + dy * 8.6) * s);
        ctx.rotate(P.b + 1.35 + Math.sin(t * 14) * 0.14);
        ctx.fillStyle = "#c3cfdb";
        ctx.beginPath();
        ctx.moveTo(-2.4 * fs, 0);
        ctx.lineTo(-4.3 * fs, -1.2 * fs);
        ctx.lineTo(-4.3 * fs, 1.2 * fs);
        ctx.closePath();
        ctx.fill();
        ell(ctx, 0, 0, 2.7 * fs, 0.95 * fs);
        ctx.fill();
        ctx.fillStyle = "#eef3f8";
        ell(ctx, 0.1 * fs, 0.4 * fs, 2.1 * fs, 0.45 * fs);
        ctx.fill();
        ctx.fillStyle = "#1e293b";
        ell(ctx, 1.7 * fs, -0.2 * fs, 0.28 * fs, 0.28 * fs);
        ctx.fill();
        ctx.restore();
      }
    });

    // water closing around the neck while the head is under (what happens below is not shown)
    const sub = pts.findIndex((p) => p.y > WY);
    if (sub > 0) {
      const q = pts[sub];
      ctx.strokeStyle = "rgba(255,255,255,.75)";
      ctx.fillStyle = "rgba(220,238,255,.35)";
      ctx.lineWidth = Math.max(0.8, 0.8 * s);
      ell(ctx, q.x * s, WY * s, 2.6 * s, 0.8 * s);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- background & birds ---------- */
  drawBirds(sky) {
    const { ctx, w, h, sc, t } = this;
    const dayVis = clamp((sky.amb - 0.36) / 0.35);
    if (dayVis <= 0.02) return;
    ctx.save();
    ctx.strokeStyle = `rgba(38, 46, 66, ${0.72 * dayVis})`;
    ctx.lineCap = "round";
    this.birds.forEach((b, i) => {
      const bx = (((b.x + t * b.v) % 1.24) - 0.12) * w;
      const by = b.y * h + Math.sin(t * 1.1 + b.p) * 9 * sc;
      const s = b.s * sc * 7.5;
      // occasional glide mixed with gentle wing flaps
      const glide = Math.sin(t * 0.7 + i * 2) > 0.65 ? 0.25 : 1;
      const wing = Math.sin(t * b.flap + b.p) * s * 0.65 * glide;
      ctx.lineWidth = Math.max(1.1, 1.5 * b.s * sc);
      ctx.beginPath();
      ctx.moveTo(bx - s * 1.35, by - wing);
      ctx.quadraticCurveTo(bx - s * 0.55, by - s * 0.45 - wing * 0.35, bx, by);
      ctx.quadraticCurveTo(
        bx + s * 0.55,
        by - s * 0.45 - wing * 0.35,
        bx + s * 1.35,
        by - wing,
      );
      ctx.stroke();
    });
    ctx.restore();
  }

  /* ---------- রাতের আকাশ: বাদুড় (bat) ও প্যাঁচা (owl) ----------
     দ্রষ্টব্য: এই ফেজে composite = destination-over, তাই পরে আঁকা জিনিস আগেরটার *পেছনে* যায়।
     এজন্য সবচেয়ে সামনের অংশ (মাথা) আগে, ডানা সবার শেষে আঁকা হয়েছে। */
  drawNightFliers() {
    const { ctx, w, h, sc, t } = this;
    const vis = clamp((this.nightLv - 0.15) / 0.35);
    if (vis <= 0.02 || !this.fliers.length) return;
    ctx.save();
    ctx.globalAlpha = vis;
    this.fliers.forEach((f) => {
      const bat = f.kind === "bat";
      const x = f.x * w;
      const y =
        f.y * h +
        Math.sin(t * (bat ? 1.9 : 0.9) + f.p) * (bat ? 13 : 7) * sc +
        (bat ? Math.sin(t * 5.1 + f.p * 2) * 4 * sc : 0);
      bat ? this.drawBat(x, y, f, sc) : this.drawOwl(x, y, f, sc);
    });
    ctx.restore();
  }
  /** একটা ডানা: dip < 0 = বাদুড়ের খাঁজকাটা কিনারা, dip > 0 = প্যাঁচার পালকের গোল কিনারা */
  flyWing(sd, s, wy, ty, span, dip) {
    const { ctx } = this,
      ex = sd * s;
    const T = { x: ex * span, y: ty },
      B = { x: ex * 0.6, y: 1.7 * s };
    ctx.beginPath();
    ctx.moveTo(0, -0.3 * s);
    ctx.quadraticCurveTo(ex * span * 0.28, wy - 0.55 * s, ex * span * 0.54, wy);
    ctx.lineTo(T.x, T.y);
    let p = T;
    [0.33, 0.66, 1].forEach((k) => {
      const q = { x: lerp(T.x, B.x, k), y: lerp(T.y, B.y, k) };
      ctx.quadraticCurveTo(
        (p.x + q.x) / 2,
        (p.y + q.y) / 2 + dip * s,
        q.x,
        q.y,
      );
      p = q;
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  /** বাদুড়ের ডানার আঙুলের হাড় ও বাহু (পর্দার সামনে, তাই আগে আঁকা হয়) */
  batWingBones(sd, s, wy, ty, span) {
    const { ctx } = this,
      ex = sd * s;
    const T = { x: ex * span, y: ty },
      B = { x: ex * 0.6, y: 1.7 * s },
      W = { x: ex * span * 0.54, y: wy };
    ctx.beginPath();
    [0, 0.33, 0.66, 1].forEach((k) => {
      ctx.moveTo(W.x, W.y);
      ctx.lineTo(lerp(T.x, B.x, k), lerp(T.y, B.y, k));
    });
    ctx.moveTo(0, -0.3 * s);
    ctx.quadraticCurveTo(ex * span * 0.28, wy - 0.55 * s, W.x, W.y);
    ctx.moveTo(W.x, W.y); // বুড়ো আঙুলের নখ
    ctx.lineTo(W.x + sd * 0.12 * s, W.y - 0.7 * s);
    ctx.stroke();
  }
  /** প্যাঁচার ডানার পালকের ভাগ-রেখা */
  owlWingFeathers(sd, s, wy, ty, span) {
    const { ctx } = this,
      ex = sd * s;
    const T = { x: ex * span, y: ty },
      B = { x: ex * 0.6, y: 1.7 * s },
      W = { x: ex * span * 0.54, y: wy };
    ctx.beginPath();
    [0.2, 0.4, 0.6, 0.8].forEach((k) => {
      ctx.moveTo(lerp(W.x, T.x, k * 0.8 + 0.1), lerp(W.y, T.y, k * 0.8 + 0.1));
      ctx.lineTo(lerp(T.x, B.x, k), lerp(T.y, B.y, k) + 0.4 * s);
    });
    ctx.stroke();
    // ডানার গায়ের ছিটে ছিটে দাগ
    ctx.fillStyle = "rgba(120,88,44,.7)";
    for (let q = 0; q < 6; q++) {
      const k = 0.2 + q * 0.12;
      ell(
        ctx,
        lerp(ex * 0.8, ex * span * 0.8, k) + ((q % 2) - 0.5) * 0.3 * s,
        lerp(0.2 * s, (wy + ty) / 2, k) + (q % 3) * 0.25 * s,
        0.16 * s,
        0.16 * s,
      );
      ctx.fill();
    }
  }
  drawBat(x, y, f, sc) {
    const { ctx, t } = this,
      s = f.s * sc * 3.6;
    const flap = Math.sin(t * f.flap + f.p);
    const wy = -s * (0.95 + 0.85 * flap),
      ty = -s * (0.1 + 1.25 * flap);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(f.dir * 0.08 + Math.sin(t * 2.3 + f.p) * 0.06);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    // ১) চোখের ঝিলিক, নাক, কানের ভেতর (সবচেয়ে সামনে)
    ctx.fillStyle = "rgba(255,185,140,.95)";
    [-1, 1].forEach((sd) => {
      ell(ctx, sd * 0.32 * s, -1.45 * s, 0.09 * s, 0.09 * s);
      ctx.fill();
    });
    ctx.fillStyle = "#3a2230";
    ell(ctx, 0, -1.0 * s, 0.2 * s, 0.14 * s);
    ctx.fill();
    ctx.fillStyle = "#4a2a3c";
    [-1, 1].forEach((sd) => {
      ctx.beginPath();
      ctx.moveTo(sd * 0.3 * s, -2.0 * s);
      ctx.lineTo(sd * 0.7 * s, -2.8 * s);
      ctx.lineTo(sd * 0.8 * s, -1.95 * s);
      ctx.closePath();
      ctx.fill();
    });
    // ২) মাথা
    ctx.fillStyle = "#1c1519";
    ctx.strokeStyle = "rgba(165,180,230,.4)";
    ctx.lineWidth = 1.5;
    ell(ctx, 0, -1.3 * s, 0.85 * s, 0.8 * s);
    ctx.fill();
    ctx.stroke();
    // ৩) লম্বা সূঁচালো কান
    [-1, 1].forEach((sd) => {
      ctx.beginPath();
      ctx.moveTo(sd * 0.12 * s, -1.95 * s);
      ctx.lineTo(sd * 0.7 * s, -3.4 * s);
      ctx.lineTo(sd * 1.05 * s, -1.75 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
    // ৪) শরীর ও ছোট পা
    ell(ctx, 0, 0.6 * s, 0.95 * s, 1.7 * s);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#0b0a10";
    ctx.lineWidth = Math.max(1, 0.12 * s);
    ctx.beginPath();
    [-1, 1].forEach((sd) => {
      ctx.moveTo(sd * 0.3 * s, 2.2 * s);
      ctx.lineTo(sd * 0.6 * s, 3.0 * s);
      ctx.lineTo(sd * 0.45 * s, 3.25 * s);
    });
    ctx.stroke();
    // ৫) ডানা: আগে আঙুলের হাড়, সবার পেছনে পর্দা
    ctx.strokeStyle = "rgba(150,165,215,.5)";
    ctx.lineWidth = Math.max(1, 0.1 * s);
    [-1, 1].forEach((sd) => this.batWingBones(sd, s, wy, ty, 5));
    ctx.fillStyle = "#130e18";
    ctx.strokeStyle = "rgba(165,180,230,.4)";
    ctx.lineWidth = 1.6;
    [-1, 1].forEach((sd) => this.flyWing(sd, s, wy, ty, 5, -1));
    ctx.restore();
  }
  drawOwl(x, y, f, sc) {
    const { ctx, t } = this,
      s = f.s * sc * 3.2;
    const glide = Math.sin(t * 0.5 + f.p * 1.3) > 0.55 ? 0.3 : 1; // মাঝে মাঝে ডানা না নেড়ে ভেসে যায়
    const fl = Math.sin(t * f.flap + f.p) * glide;
    const wy = -s * (0.5 + 0.8 * fl),
      ty = -s * (-0.3 + 1.1 * fl);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(f.dir * 0.05);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    // ১) চোখ, চোখের ছায়া ও ঠোঁট (সবচেয়ে সামনে)
    ctx.fillStyle = "#0d0a08";
    [-1, 1].forEach((sd) => {
      ell(ctx, sd * 0.78 * s, -1.75 * s, 0.42 * s, 0.5 * s);
      ctx.fill();
    });
    ctx.fillStyle = "rgba(255,255,255,.8)";
    [-1, 1].forEach((sd) => {
      ell(ctx, sd * 0.68 * s, -1.9 * s, 0.1 * s, 0.1 * s);
      ctx.fill();
    });
    ctx.fillStyle = "rgba(120,90,50,.35)";
    [-1, 1].forEach((sd) => {
      ell(ctx, sd * 0.78 * s, -1.75 * s, 0.64 * s, 0.74 * s);
      ctx.fill();
    });
    ctx.fillStyle = "#d9c9a0";
    ctx.beginPath();
    ctx.moveTo(-0.22 * s, -1.45 * s);
    ctx.lineTo(0.22 * s, -1.45 * s);
    ctx.lineTo(0, -0.75 * s);
    ctx.closePath();
    ctx.fill();
    // ২) হৃদয়াকৃতি মুখের ডিস্ক
    ctx.fillStyle = "#f6f0e1";
    ctx.strokeStyle = "rgba(168,128,70,.75)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -3.1 * s);
    ctx.bezierCurveTo(0.5 * s, -3.9 * s, 2.2 * s, -3.9 * s, 2.7 * s, -2.6 * s);
    ctx.bezierCurveTo(3.0 * s, -1.2 * s, 1.6 * s, 0, 0, 0.5 * s);
    ctx.bezierCurveTo(-1.6 * s, 0, -3.0 * s, -1.2 * s, -2.7 * s, -2.6 * s);
    ctx.bezierCurveTo(-2.2 * s, -3.9 * s, -0.5 * s, -3.9 * s, 0, -3.1 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // ৩) মাথার সোনালি-বাদামি পেছন
    ctx.fillStyle = "#cfae72";
    ell(ctx, 0, -1.8 * s, 2.25 * s, 1.95 * s);
    ctx.fill();
    // ৪) বুক (ছিটে দাগ) ও শরীর
    ctx.fillStyle = "rgba(138,106,60,.6)";
    [
      [-0.6, 0.2],
      [0.5, 0.7],
      [-0.3, 1.5],
      [0.7, 1.9],
      [-0.8, 2.4],
    ].forEach(([px, py]) => {
      ell(ctx, px * s, py * s, 0.12 * s, 0.14 * s);
      ctx.fill();
    });
    ctx.fillStyle = "#efe7d3";
    ell(ctx, 0, 1.2 * s, 1.7 * s, 2.5 * s);
    ctx.fill();
    ctx.fillStyle = "#d8c08a"; // ছোট লেজ
    ctx.beginPath();
    ctx.moveTo(-1.1 * s, 3.1 * s);
    ctx.lineTo(-0.9 * s, 5.2 * s);
    ctx.lineTo(0.9 * s, 5.2 * s);
    ctx.lineTo(1.1 * s, 3.1 * s);
    ctx.closePath();
    ctx.fill();
    // ৫) ডানা: পালকের রেখা আগে, সোনালি পর্দা সবার পেছনে
    ctx.strokeStyle = "rgba(90,66,36,.55)";
    ctx.lineWidth = 1;
    [-1, 1].forEach((sd) => this.owlWingFeathers(sd, s, wy, ty, 6.4));
    ctx.fillStyle = "#c6a56a";
    ctx.strokeStyle = "rgba(230,225,200,.25)";
    ctx.lineWidth = 1.4;
    [-1, 1].forEach((sd) => this.flyWing(sd, s, wy, ty, 6.4, 0.7));
    ctx.restore();
  }

  drawSky(sky, hour) {
    const { ctx, w, h, hz, sc, t } = this,
      night = clamp((0.72 - sky.amb) / 0.4);
    // clouds — ফুলে ওঠা কিউমুলাস মেঘ: আলো-ছায়ার স্তর, সমতল তলা, ধীরে ফোলা-কমা
    // (এই ফেজে destination-over: যা আগে আঁকা হয় তা সামনে থাকে, তাই চূড়ার আলো → শরীর → নিচের ছায়া)
    const cc = mix([70, 80, 120], [255, 255, 255], sky.amb),
      storm = this.wilt * 0.7,
      cBody = mix(cc, [150, 156, 168], storm),
      cLit = mix(cBody, [255, 255, 255], 0.55 * (1 - storm)),
      cShade = mix(
        mix(cBody, [96, 112, 142], 0.42 + storm * 0.2),
        sky.bot,
        0.22 * (1 - night),
      );
    const nC = 3 + Math.round(this.wilt * 3);
    for (let i = 0; i < nC; i++) {
      const c = this.clouds[i],
        x = (((c.x + t * c.v) % 1.3) - 0.15) * w,
        y = c.y * h,
        s = c.s * sc * 38,
        n = 7 + (i % 3),
        puffs = [];
      for (let j = 0; j < n; j++) {
        const u = (j / (n - 1)) * 2 - 1,
          dome = 1 - Math.pow(Math.abs(u), 1.7),
          r = s * (0.38 + 0.42 * dome * (0.75 + 0.5 * hash(i * 11 + j, 41))),
          br = Math.sin(t * 0.25 + j * 1.7 + i) * 0.04;
        puffs.push({
          x: x + u * s * 1.45,
          y: y - dome * s * 0.42 + (hash(i * 7 + j, 42) - 0.5) * s * 0.12,
          r: r * (1 + br),
        });
      }
      ctx.fillStyle = rgb(cLit, 0.9); // ১) রোদ পড়া চূড়া
      puffs.forEach((p) => {
        ell(ctx, p.x - p.r * 0.12, p.y - p.r * 0.22, p.r * 0.78, p.r * 0.62);
        ctx.fill();
      });
      ctx.fillStyle = rgb(cBody, 0.95); // ২) মেঘের শরীর
      puffs.forEach((p) => {
        ell(ctx, p.x, p.y, p.r * 1.02, p.r * 0.82);
        ctx.fill();
      });
      ctx.fillStyle = rgb(cShade, 0.9); // ৩) নিচের ছায়া ও সমতল তলা
      puffs.forEach((p) => {
        ell(ctx, p.x + p.r * 0.05, p.y + p.r * 0.28, p.r * 1.0, p.r * 0.7);
        ctx.fill();
      });
      ell(ctx, x, y + s * 0.34, s * 1.65, s * 0.22);
      ctx.fill();
    }
    // sun
    const sp = (hour - 5.8) / 13;
    if (sp >= 0 && sp <= 1) {
      const x = w * (0.08 + 0.84 * sp),
        y = hz * 0.95 - Math.sin(Math.PI * sp) * hz * 0.8,
        hi = Math.sin(Math.PI * sp);
      const col = mix([255, 140, 70], [255, 238, 160], hi);
      // ধাপ ১-ঘ: সূর্যের আভা অবস্থান ও রঙ খুব ধীরে বদলায় — কাছাকাছি হলে আগেরটাই ব্যবহার।
      // পার্থক্য: অবস্থান ≤ ০.৫ px, আলফা ≤ ০.০৩ — নরম আভায় চোখে অদৃশ্য।
      const g = gradient(
        ctx,
        `sun|${Math.round(x)}|${Math.round(y)}|${rgb(col)}|${quant(hi, 0.05)}|${quant(sc, 0.01)}`,
        () => {
          const gg = ctx.createRadialGradient(x, y, 0, x, y, 130 * sc);
          gg.addColorStop(0, rgb(col, 0.55 * clamp(hi * 3)));
          gg.addColorStop(1, rgb(col, 0));
          return gg;
        },
      );
      ctx.fillStyle = g;
      ctx.fillRect(x - 140 * sc, y - 140 * sc, 280 * sc, 280 * sc);
      ctx.fillStyle = rgb(col, clamp(hi * 4));
      ell(ctx, x, y, 26 * sc, 26 * sc);
      ctx.fill();
    }
    // moon
    const mh = hour >= 18.3 ? hour - 18.3 : hour + 5.7,
      mp = mh / 12;
    if (mp >= 0 && mp <= 1) {
      const x = w * (0.08 + 0.84 * mp),
        y = hz * 0.95 - Math.sin(Math.PI * mp) * hz * 0.8,
        a = clamp(Math.sin(Math.PI * mp) * 3);
      // ধাপ ১-ঘ: চাঁদের আভাও কাছাকাছি অবস্থান/আলফায় আগেরটাই ব্যবহার হয় (≤ ০.৫ px / ০.০২)
      const g = gradient(
        ctx,
        `moon|${Math.round(x)}|${Math.round(y)}|${quant(a, 0.05)}|${quant(sc, 0.01)}`,
        () => {
          const gg = ctx.createRadialGradient(x, y, 0, x, y, 90 * sc);
          gg.addColorStop(0, `rgba(190,205,255,${0.4 * a})`);
          gg.addColorStop(1, "rgba(190,205,255,0)");
          return gg;
        },
      );
      ctx.fillStyle = g;
      ctx.fillRect(x - 100 * sc, y - 100 * sc, 200 * sc, 200 * sc);
      ctx.fillStyle = `rgba(240,244,255,${a})`;
      ell(ctx, x, y, 19 * sc, 19 * sc);
      ctx.fill();
      ctx.fillStyle = `rgba(190,200,230,${0.5 * a})`;
      ell(ctx, x - 5 * sc, y - 3 * sc, 4 * sc, 4 * sc);
      ctx.fill();
      ell(ctx, x + 6 * sc, y + 5 * sc, 3 * sc, 3 * sc);
      ctx.fill();
    }
    // stars
    if (night > 0.02)
      this.stars.forEach((s) => {
        ctx.fillStyle = `rgba(255,255,255,${night * (0.5 + 0.5 * Math.sin(t * 2 + s.p))})`;
        ell(ctx, s.x * w, s.y * hz * 1.6, s.r * sc, s.r * sc);
        ctx.fill();
      });
    // ধাপ ১: আকাশের গ্র্যাডিয়েন্ট — রঙ কাছাকাছি হলেই (৪ ধাপে কাটা) আগেরটা ব্যবহার।
    // পার্থক্য ≤ ২/২৫৫ (চোখে অদৃশ্য), কিন্তু প্রতি ফ্রেমে নতুন গ্র্যাডিয়েন্ট বানানো বন্ধ।
    const q = (c) => rgb([quant(c[0], 4), quant(c[1], 4), quant(c[2], 4)]);
    const g = gradient(
      ctx,
      `sky|${q(sky.top)}|${q(sky.bot)}|${Math.round(hz)}`,
      () => {
        const gg = ctx.createLinearGradient(0, 0, 0, hz + 10);
        gg.addColorStop(0, q(sky.top));
        gg.addColorStop(1, q(sky.bot));
        return gg;
      },
    );
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, hz + 12);
  }

  drawHills() {
    // ধাপ ১.১: এই দৃশ্য কোনো সময়-নির্ভর নয় (t ব্যবহার হয় না) — তাই একবার আঁকে
    // অফস্ক্রিন ক্যানভাসে রাখা যায়, প্রতি ফ্রেমে শুধু ব্লিট। রঙ wilt দিয়ে বদলায়।
    const key = `hills|${this.w}|${this.h}|${this.sc}|${quant(this.wilt, 0.02)}`;
    const cached = this.staticLayers.get(key);
    if (cached) {
      blitLayer(this.ctx, cached, this.w, this.h);
      // জানালার আলো ক্যাশের সাথে সংরক্ষিত — নইলে ক্যাশ-হিটে রাতে জানালা নিভে যেত
      if (cached.meta) for (const g of cached.meta) this.windowGlows.push(g);
      return;
    }
    const L = beginLayer(this.canvas, this.w, this.h, this.dpr);
    L.hz = this.hz;
    L.sc = this.sc;
    const { ctx, w, hz, sc } = L,
      wl = this.wilt;
    const hill = (base, a1, f1, p1, a2, f2, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, hz + 6);
      for (let x = 0; x <= w + 10; x += 10)
        ctx.lineTo(
          x,
          base - Math.sin(x * f1 + p1) * a1 - Math.sin(x * f2) * a2,
        );
      ctx.lineTo(w, hz + 6);
      ctx.closePath();
      ctx.fill();
    };
    hill(
      hz - 22 * sc,
      15 * sc,
      0.007,
      1,
      7 * sc,
      0.021,
      hsl(150 - wl * 40, 35 - wl * 10, 66),
    );
    hill(
      hz - 6 * sc,
      11 * sc,
      0.011,
      3,
      5 * sc,
      0.03,
      hsl(140 - wl * 40, 38 - wl * 10, 55),
    );

    // গ্রামের দূরের ঘরবাড়ি: টিনের চালার ঘর, খড়ের কুঁড়েঘর, খড়ের গাদা, কলাগাছ ও ঝোপ
    const baseY = hz - 2 * sc;
    const gshadow = (x, y, rx) => {
      ctx.fillStyle = "rgba(20,40,20,.22)";
      ell(ctx, x, y + 0.6 * sc, rx, 1.5 * sc);
      ctx.fill();
    };
    const bush = (x, y, r, l) => {
      ctx.fillStyle = hsl(136 - wl * 35, 38, l - 6);
      ell(ctx, x, y - r * 0.55, r * 1.15, r * 0.75);
      ctx.fill();
      ctx.fillStyle = hsl(138 - wl * 35, 40, l + 4);
      ell(ctx, x - r * 0.25, y - r * 0.8, r * 0.8, r * 0.55);
      ctx.fill();
    };
    const banana = (x, y, k) => {
      ctx.strokeStyle = "#6b5a3a";
      ctx.lineWidth = 1.3 * sc * k;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 8 * sc * k);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.62;
        ctx.fillStyle = hsl(112 - wl * 30 + i * 3, 46, 36 + (i % 2) * 6);
        ell(
          ctx,
          x + Math.cos(a) * 4 * sc * k,
          y - 8 * sc * k + Math.sin(a) * 3.2 * sc * k,
          4.6 * sc * k,
          1.3 * sc * k,
          a,
        );
        ctx.fill();
      }
    };
    // টিনের চালার পাকা-কাঁচা ঘর
    const tinHouse = (x, y, k) => {
      const u = sc * k;
      gshadow(x, y, 15 * u);
      ctx.fillStyle = hsl(34, 30, 60); // মাটির দেয়াল
      ctx.fillRect(x - 9 * u, y - 7.5 * u, 18 * u, 8 * u);
      ctx.fillStyle = hsl(34, 28, 48); // ভিত
      ctx.fillRect(x - 9 * u, y - 1.2 * u, 18 * u, 1.4 * u);
      ctx.fillStyle = "#3c2818"; // দরজা
      ctx.fillRect(x + 2.2 * u, y - 5.8 * u, 4 * u, 5.8 * u);
      ctx.fillStyle = "#d9b46c"; // জানালা (রাতে আলো জ্বলে)
      ctx.fillRect(x - 6.5 * u, y - 5.8 * u, 4 * u, 3.2 * u);
      ctx.strokeStyle = "#3c2818";
      ctx.lineWidth = Math.max(0.6, 0.7 * u);
      ctx.strokeRect(x - 6.5 * u, y - 5.8 * u, 4 * u, 3.2 * u);
      ctx.beginPath();
      ctx.moveTo(x - 4.5 * u, y - 5.8 * u);
      ctx.lineTo(x - 4.5 * u, y - 2.6 * u);
      ctx.moveTo(x - 6.5 * u, y - 4.2 * u);
      ctx.lineTo(x - 2.5 * u, y - 4.2 * u);
      ctx.stroke();
      this.windowGlows.push({ x: x - 4.5 * u, y: y - 4.2 * u, r: 8 * u });
      // টিনের চালা
      const rg = ctx.createLinearGradient(0, y - 14.5 * u, 0, y - 6.5 * u);
      rg.addColorStop(0, "#b3bec5");
      rg.addColorStop(1, "#7f8c95");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(x - 14 * u, y - 6.5 * u);
      ctx.lineTo(x - 8 * u, y - 14.5 * u);
      ctx.lineTo(x + 8 * u, y - 14.5 * u);
      ctx.lineTo(x + 14 * u, y - 6.5 * u);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = Math.max(0.5, 0.6 * sc);
      ctx.strokeStyle = "rgba(255,255,255,.3)"; // ঢেউ-টিনের খাঁজ
      ctx.beginPath();
      for (let i = -6; i <= 6; i++) {
        const bx = i * 2.1 * u;
        ctx.moveTo(x + bx, y - 6.5 * u);
        ctx.lineTo(x + bx * 0.571, y - 14.5 * u);
      }
      ctx.stroke();
      ctx.strokeStyle = "rgba(120,70,40,.28)"; // মরচের দাগ
      ctx.beginPath();
      ctx.moveTo(x - 6.3 * u, y - 6.5 * u);
      ctx.lineTo(x - 3.6 * u, y - 11 * u);
      ctx.moveTo(x + 8.4 * u, y - 6.5 * u);
      ctx.lineTo(x + 4.8 * u, y - 12 * u);
      ctx.stroke();
      ctx.strokeStyle = "#dfe6ea"; // চালের মট্কা
      ctx.lineWidth = Math.max(0.8, 1.1 * u);
      ctx.beginPath();
      ctx.moveTo(x - 8 * u, y - 14.5 * u);
      ctx.lineTo(x + 8 * u, y - 14.5 * u);
      ctx.stroke();
      ctx.fillStyle = "rgba(0,0,0,.25)"; // কার্নিশের ছায়া
      ctx.fillRect(x - 9 * u, y - 6.5 * u, 18 * u, 1.2 * u);
    };
    // খড়ের চালের কুঁড়েঘর
    const thatchHut = (x, y, k, tone) => {
      const u = sc * k;
      gshadow(x, y, 13 * u);
      ctx.fillStyle = hsl(28, 30, 48 + tone); // মাটির দেয়াল
      ctx.fillRect(x - 7 * u, y - 5.5 * u, 14 * u, 6 * u);
      ctx.fillStyle = hsl(28, 28, 38 + tone);
      ctx.fillRect(x - 7 * u, y - 1.2 * u, 14 * u, 1.2 * u);
      ctx.fillStyle = "#2b1c12"; // খিলান দরজা
      ctx.beginPath();
      ctx.moveTo(x - 1.8 * u, y);
      ctx.lineTo(x - 1.8 * u, y - 3.6 * u);
      ctx.quadraticCurveTo(x, y - 5.6 * u, x + 1.8 * u, y - 3.6 * u);
      ctx.lineTo(x + 1.8 * u, y);
      ctx.fill();
      this.windowGlows.push({ x, y: y - 2 * u, r: 5 * u });
      const tg = ctx.createLinearGradient(0, y - 16 * u, 0, y - 3 * u);
      tg.addColorStop(0, hsl(44, 52, 60 + tone));
      tg.addColorStop(1, hsl(36, 46, 38 + tone));
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(x + 12 * u, y - 3.6 * u);
      ctx.quadraticCurveTo(x + 9 * u, y - 11 * u, x + 1.2 * u, y - 15.5 * u);
      ctx.quadraticCurveTo(x, y - 16.3 * u, x - 1.2 * u, y - 15.5 * u);
      ctx.quadraticCurveTo(x - 9 * u, y - 11 * u, x - 12 * u, y - 3.6 * u);
      for (let i = 0; i < 12; i++) {
        // ঝালর
        ctx.lineTo(x - 12 * u + (i + 0.5) * 2 * u, y - 2.2 * u);
        ctx.lineTo(x - 12 * u + (i + 1) * 2 * u, y - 3.6 * u);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(70,45,15,.3)"; // খড়ের আঁশ
      ctx.lineWidth = Math.max(0.5, 0.7 * sc);
      ctx.beginPath();
      for (let i = 0; i < 11; i++) {
        const bx = (i - 5) * 2.2 * u;
        ctx.moveTo(x + bx * 0.35, y - 13 * u);
        ctx.lineTo(x + bx, y - 4 * u);
      }
      ctx.stroke();
      ctx.strokeStyle = "rgba(60,38,12,.45)"; // বাঁধন-দড়ি
      ctx.lineWidth = Math.max(0.6, 0.9 * sc);
      ctx.beginPath();
      ctx.moveTo(x - 9.4 * u, y - 7.4 * u);
      ctx.quadraticCurveTo(x, y - 9.6 * u, x + 9.4 * u, y - 7.4 * u);
      ctx.stroke();
      ctx.fillStyle = hsl(34, 40, 30 + tone); // মাথার খড়ের আঁটি
      ell(ctx, x, y - 15.6 * u, 1.7 * u, 0.9 * u);
      ctx.fill();
    };
    const haystack = (x, y, k) => {
      const u = sc * k;
      gshadow(x, y, 6 * u);
      ctx.fillStyle = hsl(42, 50, 54);
      ctx.beginPath();
      ctx.moveTo(x - 5 * u, y);
      ctx.quadraticCurveTo(x - 5.6 * u, y - 6 * u, x, y - 9 * u);
      ctx.quadraticCurveTo(x + 5.6 * u, y - 6 * u, x + 5 * u, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(90,60,20,.32)";
      ctx.lineWidth = Math.max(0.5, 0.6 * sc);
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        ctx.moveTo(x + (i - 2) * 0.5 * u, y - 8 * u);
        ctx.lineTo(x + (i - 2) * 1.9 * u, y - 0.6 * u);
      }
      ctx.stroke();
    };
    const huts = [0.14, 0.78, 0.85];
    huts.forEach((rx) => {
      const hx = w * rx;
      bush(hx - 14 * sc, baseY, 9 * sc, 40);
      bush(hx + 15 * sc, baseY, 8 * sc, 42);
    });
    tinHouse(w * 0.14, baseY, 1);
    banana(w * 0.14 + 16 * sc, baseY + 0.5 * sc, 1);
    haystack(w * 0.78 - 18 * sc, baseY, 0.8);
    thatchHut(w * 0.78, baseY, 1, 0);
    thatchHut(w * 0.85, baseY, 0.78, -4);
    banana(w * 0.85 + 13 * sc, baseY + 0.5 * sc, 0.8);
    // ক্যাশ সম্পন্ন: জানালার আলো সহ সংরক্ষণ, তারপর মূল ক্যানভাসে ব্লিট
    this.staticLayers.set(key, L.canvas, this.windowGlows.slice());
    blitLayer(this.ctx, L, this.w, this.h);
  }

  drawGround() {
    const { ctx, w, h, hz, sc, t } = this,
      wl = this.wilt;
    // ধাপ ১: এই গ্র্যাডিয়েন্ট শুধু wilt বদলালে বদলায় — প্রতি ফ্রেমে নতুন করে নয়।
    // (ঘাসের ডগা নিচে t দিয়ে নড়ে, সেটা সম্পূর্ণ অপরিবর্তিত আছে।)
    const g = gradient(
      ctx,
      `ground|${quant(wl, 0.02)}|${Math.round(hz)}|${Math.round(h)}`,
      () => {
        const gg = ctx.createLinearGradient(0, hz, 0, h);
        gg.addColorStop(0, hsl(128 - wl * 38, 42 - wl * 12, 52));
        gg.addColorStop(1, hsl(138 - wl * 42, 44 - wl * 14, 32));
        return gg;
      },
    );
    ctx.fillStyle = g;
    ctx.fillRect(0, hz, w, h - hz + 1);
    // Pasture grass (the kind cows and goats eat): thick tufts of tapered blades,
    // a few with seed heads, plus clover patches with tiny white flowers.
    const n = 170 + Math.round(this.lush * 190);
    ctx.lineCap = "round";
    // ধাপ ১-ঘ: প্রতি ফ্রেমে নতুন অ্যারে নয় — আগে থেকে রাখা অ্যারে খালি করে ব্যবহার।
    // ফ্ল্যাট সংখ্যা-তালিকা (প্রতি একটির ৫/৪টি মান) ব্যবহার হয়, তাই প্রতি ফ্রেমে
    // ~২৫০০টি ছোট অ্যারে তৈরি হয় না (GC-র চাপ কমে)। আঁকার ফল হুবহু একই।
    const buckets = this._grass,
      seeds = this._seeds,
      clovers = this._clovers;
    buckets[0].length = 0;
    buckets[1].length = 0;
    buckets[2].length = 0;
    buckets[3].length = 0;
    seeds.length = 0;
    clovers.length = 0;
    for (let i = 0; i < n; i++) {
      const yn = hash(i, 32);
      if (yn < 0.24) continue; // keep grass blades out of the river band
      const x = hash(i, 31) * w,
        y = hz + (h - hz) * yn,
        s = sc * (0.45 + 0.7 * yn),
        nb = 9 + Math.floor(hash(i, 33) * 5),
        sw = Math.sin(t * 1.5 + i) * 1.6 * s;
      for (let b = 0; b < nb; b++) {
        const k = hash(i * 13 + b, 34),
          hb = (10 + k * 13) * s,
          lean = (b / (nb - 1) - 0.5) * 10 * s + sw * (hb / (14 * s)),
          bx = x + (b / (nb - 1) - 0.5) * 5 * s;
        buckets[(b + i) % 4].push(bx, y, lean, hb, 1.05 * s);
      }
      if (i % 6 === 0) seeds.push(x + 2 * s, y, s, sw, hash(i, 35));
      if (i % 7 === 0) clovers.push(x - 5 * s, y + 1.5 * s, s, i);
    }
    // soft darker base under every tuft is the ground gradient; now the blades, one fill per shade
    const lit = [20, 27, 35, 44];
    buckets.forEach((list, k) => {
      ctx.fillStyle = hsl(118 - wl * 40 + k * 3, 48 - wl * 14, lit[k] + 4);
      ctx.beginPath();
      for (let q = 0; q < list.length; q += 5) {
        const bx = list[q],
          y = list[q + 1],
          lean = list[q + 2],
          hb = list[q + 3],
          wd = list[q + 4];
        ctx.moveTo(bx - wd, y);
        ctx.quadraticCurveTo(
          bx - wd * 0.3 + lean * 0.25,
          y - hb * 0.6,
          bx + lean,
          y - hb,
        );
        ctx.quadraticCurveTo(
          bx + wd * 0.3 + lean * 0.45,
          y - hb * 0.55,
          bx + wd,
          y,
        );
      }
      ctx.fill();
    });
    // seed heads on thin stalks (like real pasture grass)
    ctx.strokeStyle = hsl(70 - wl * 20, 30, 46 - wl * 8);
    ctx.lineWidth = Math.max(0.8, 0.8 * sc);
    ctx.beginPath();
    for (let q = 0; q < seeds.length; q += 5) {
      const x = seeds[q],
        y = seeds[q + 1],
        s = seeds[q + 2],
        sw = seeds[q + 3],
        k = seeds[q + 4];
      const hh = (20 + k * 8) * s,
        tx = x + sw * 1.2 + 2 * s;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 0.5 * s, y - hh * 0.6, tx, y - hh);
      for (let m = 0; m < 3; m++) {
        ctx.moveTo(tx, y - hh + m * 1.6 * s);
        ctx.lineTo(
          tx + (m - 1) * 1.8 * s + 1.2 * s,
          y - hh - 4 * s + m * 1.2 * s,
        );
      }
    }
    ctx.stroke();
    // clover patches
    // ধাপ ১.৬: এক ক্লোভারের ১৫টি পাতা হুবহু একই রঙ — তাই একটি পাথে জমিয়ে একবার fill।
    // (১৫ fill → ১ fill; রঙ/আকার/পাতার অবস্থান অপরিবর্তিত, পাতার আপস-ওভারল্যাপও একই রঙ বলে অক্ষত।)
    for (let q = 0; q < clovers.length; q += 4) {
      const x = clovers[q],
        y = clovers[q + 1],
        s = clovers[q + 2],
        i = clovers[q + 3];
      ctx.fillStyle = hsl(128 - wl * 40, 46 - wl * 12, 36 + (i % 3) * 3);
      ctx.beginPath();
      for (let m = 0; m < 5; m++) {
        const cx = x + (m - 2) * 2.3 * s,
          cy = y - Math.abs(m - 2) * 0.5 * s - 0.8 * s;
        for (let l = 0; l < 3; l++) {
          const a = -1.57 + (l - 1) * 2.1,
            ex = cx + Math.cos(a) * 1.1 * s,
            ey = cy + Math.sin(a) * 1.1 * s,
            rx = Math.max(0.01, 1.15 * s);
          ctx.moveTo(ex + rx, ey); // শূন্য-দৈর্ঘ্য সংযোগ, নইলে পাথে সংযোগ-রেখা আসবে
          ctx.ellipse(ex, ey, rx, Math.max(0.01, 1.15 * s), 0, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      if (i % 14 === 0) {
        ctx.fillStyle = "rgba(255,255,255,.9)";
        ell(ctx, x, y - 3.4 * s, 1.1 * s, 1.1 * s);
        ctx.fill();
        ctx.fillStyle = "#e8c93a";
        ell(ctx, x, y - 3.4 * s, 0.4 * s, 0.4 * s);
        ctx.fill();
      }
    }
  }

  /* ---------- Village River, Swimming Fish & Moored Swaying Boat ---------- */
  drawRiverAndBoat() {
    const { ctx, w, h, hz, sc, t } = this,
      p = this.riverN;
    const ry0 = hz + 3 * sc;
    const ry1 = hz + (h - hz) * (0.2 + 0.03 * p);
    const rH = ry1 - ry0;

    // Sandy/earthy riverbanks
    ctx.fillStyle = hsl(34, 32, 42, 0.55);
    ctx.beginPath();
    ctx.moveTo(0, ry0 - 2 * sc);
    for (let x = 0; x <= w + 12; x += 12)
      ctx.lineTo(x, ry0 + Math.sin(x * 0.012 + 1.2) * 2.2 * sc);
    ctx.lineTo(w, ry1 + 3.5 * sc);
    for (let x = w; x >= -12; x -= 12)
      ctx.lineTo(x, ry1 + 3 * sc + Math.sin(x * 0.01 + 2.4) * 2.8 * sc);
    ctx.closePath();
    ctx.fill();

    // River water body
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, ry0);
    for (let x = 0; x <= w + 12; x += 12)
      ctx.lineTo(x, ry0 + Math.sin(x * 0.012 + 1.2) * 2.2 * sc);
    ctx.lineTo(w, ry1);
    for (let x = w; x >= -12; x -= 12)
      ctx.lineTo(x, ry1 + Math.sin(x * 0.01 + 2.4) * 2.8 * sc);
    ctx.closePath();
    ctx.clip();

    // ধাপ ১: জলের গ্র্যাডিয়েন্ট — শুধু নদীর আকার/রঙ বদলালেই বদলায়
    const wg = gradient(
      ctx,
      `river|${Math.round(ry0)}|${Math.round(ry1)}|${p > 0.35 ? 1 : 0}`,
      () => {
        const g2 = ctx.createLinearGradient(0, ry0, 0, ry1);
        g2.addColorStop(0, p > 0.35 ? "#89d4f5" : "#9acde3");
        g2.addColorStop(0.55, p > 0.35 ? "#48a9db" : "#65a8c9");
        g2.addColorStop(1, "#2f82b5");
        return g2;
      },
    );
    ctx.fillStyle = wg;
    ctx.fillRect(0, ry0 - 4, w, rH + 10);

    // Subtle flowing current streaks
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = Math.max(1, 1.1 * sc);
    for (let i = 0; i < 14; i++) {
      const fx = ((hash(i, 101) * w + t * (16 + i * 2) * sc) % (w + 80)) - 40;
      const fy = ry0 + rH * (0.15 + hash(i, 102) * 0.72);
      const len = (18 + hash(i, 103) * 26) * sc;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + len, fy);
      ctx.stroke();
    }

    // Swimming colorful fish of various sizes (underwater layer)
    const activeFishes = 6 + Math.round(p * 6);
    for (let i = 0; i < activeFishes; i++) {
      const f = this.fishes[i];
      const fx = f.x * w;
      const fy = ry0 + rH * f.y + Math.sin(t * f.bobSpd + f.p) * f.bobAmp * sc;
      const fs = f.s * sc * 7.2;
      const wag = Math.sin(t * 9.5 + f.p) * 0.32;

      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(f.dir, 1);
      const L = fs;
      // শরীরের পুরুত্বের নকশা (নাক থেকে লেজের গোড়া পর্যন্ত)
      const prof = [
        [0, 0],
        [0.05, 0.2],
        [0.2, 0.4],
        [0.42, 0.47],
        [0.68, 0.33],
        [0.9, 0.17],
        [1, 0.12],
      ];
      const hAt = (u) => {
        for (let q = 1; q < prof.length; q++)
          if (u <= prof[q][0]) {
            const a = prof[q - 1],
              b = prof[q],
              k = (u - a[0]) / (b[0] - a[0]);
            return lerp(a[1], b[1], k * k * (3 - 2 * k)) * L;
          }
        return prof[prof.length - 1][1] * L;
      };
      const xAt = (u) => L * (1 - 1.85 * u);
      const cAt = (u) => wag * L * 0.55 * u * u; // লেজের দিকে শরীর বাঁকে
      const us = [
        0, 0.015, 0.04, 0.08, 0.13, 0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.68,
        0.76, 0.84, 0.92, 1,
      ];
      const top = us.map((u) => [xAt(u), cAt(u) - hAt(u) * 0.95]);
      const bot = us.map((u) => [xAt(u), cAt(u) + hAt(u) * 1.02]);
      const tx = xAt(1),
        tc = cAt(1),
        tsw = wag * L * 0.9;

      // কাঁটাযুক্ত লেজ (দুই ভাগ)
      ctx.fillStyle = f.col.fin;
      ctx.beginPath();
      ctx.moveTo(tx + 0.1 * L, tc - 0.1 * L);
      ctx.quadraticCurveTo(
        tx - 0.3 * L,
        tc - 0.4 * L + tsw * 0.4,
        tx - 0.85 * L,
        tc - 0.7 * L + tsw,
      );
      ctx.quadraticCurveTo(
        tx - 0.5 * L,
        tc - 0.2 * L + tsw * 0.6,
        tx - 0.55 * L,
        tc + tsw * 0.55,
      );
      ctx.quadraticCurveTo(
        tx - 0.5 * L,
        tc + 0.25 * L + tsw * 0.6,
        tx - 0.85 * L,
        tc + 0.7 * L + tsw,
      );
      ctx.quadraticCurveTo(
        tx - 0.3 * L,
        tc + 0.4 * L + tsw * 0.4,
        tx + 0.1 * L,
        tc + 0.1 * L,
      );
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.3)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      [
        [-0.85, -0.7],
        [-0.6, -0.3],
        [-0.55, 0],
        [-0.6, 0.3],
        [-0.85, 0.7],
      ].forEach(([dx, dy]) => {
        ctx.moveTo(tx + 0.05 * L, tc);
        ctx.lineTo(tx + dx * L, tc + dy * L + tsw);
      });
      ctx.stroke();
      // পিঠের পাখনা, পেটের পাখনা
      const dA = top[6],
        dB = top[10];
      ctx.fillStyle = f.col.fin;
      ctx.beginPath();
      ctx.moveTo(dA[0], dA[1] + 0.06 * L);
      ctx.quadraticCurveTo(
        dA[0] - 0.05 * L,
        dA[1] - 0.6 * L,
        dA[0] - 0.35 * L,
        dA[1] - 0.42 * L + wag * L * 0.1,
      );
      ctx.quadraticCurveTo(
        dB[0] + 0.05 * L,
        dB[1] - 0.2 * L,
        dB[0],
        dB[1] + 0.06 * L,
      );
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bot[7][0], bot[7][1] - 0.05 * L);
      ctx.lineTo(bot[7][0] - 0.2 * L, bot[7][1] + 0.38 * L);
      ctx.lineTo(bot[9][0], bot[9][1] - 0.05 * L);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bot[11][0], bot[11][1] - 0.05 * L);
      ctx.lineTo(bot[12][0] - 0.12 * L, bot[12][1] + 0.36 * L + wag * L * 0.1);
      ctx.lineTo(bot[13][0], bot[13][1] - 0.05 * L);
      ctx.closePath();
      ctx.fill();

      // শরীর
      const body = () => {
        ctx.beginPath();
        ctx.moveTo(top[0][0], top[0][1]);
        for (let q = 1; q < top.length; q++) ctx.lineTo(top[q][0], top[q][1]);
        for (let q = bot.length - 1; q >= 0; q--)
          ctx.lineTo(bot[q][0], bot[q][1]);
        ctx.closePath();
      };
      // ধাপ ১: মাছের শরীরের গ্র্যাডিয়েন্ট শুধু রঙ ও আকার দিয়ে ঠিক হয় (প্রতি ফ্রেমে নতুন নয়)
      const bg = gradient(
        ctx,
        `fishBody|${f.col.body}|${f.col.belly}|${quant(L, 0.5)}`,
        () => {
          const g2 = ctx.createLinearGradient(0, -0.5 * L, 0, 0.5 * L);
          g2.addColorStop(0, f.col.body);
          g2.addColorStop(0.5, f.col.body);
          g2.addColorStop(0.85, f.col.belly);
          g2.addColorStop(1, f.col.belly);
          return g2;
        },
      );
      ctx.fillStyle = bg;
      body();
      ctx.fill();
      const sg = gradient(ctx, `fishSheen|${quant(L, 0.5)}`, () => {
        const g2 = ctx.createLinearGradient(0, -0.5 * L, 0, 0.5 * L);
        g2.addColorStop(0, "rgba(0,20,40,.3)");
        g2.addColorStop(0.45, "rgba(0,0,0,0)");
        g2.addColorStop(1, "rgba(255,255,255,.18)");
        return g2;
      });
      ctx.fillStyle = sg;
      body();
      ctx.fill();
      // আঁশের ছাপ
      ctx.strokeStyle = "rgba(255,255,255,.16)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let cu = 0.26; cu < 0.85; cu += 0.085)
        for (let ro = -1; ro <= 1; ro++) {
          const ry = ro * 0.16 * L;
          if (Math.abs(ry) > hAt(cu) * 0.8) continue;
          const px = xAt(cu),
            py = cAt(cu) + ry + (cu % 0.17 < 0.085 ? 0.07 * L : 0),
            r = 0.1 * L;
          ctx.moveTo(
            px + Math.cos(Math.PI - 1.1) * r,
            py + Math.sin(Math.PI - 1.1) * r,
          );
          ctx.arc(px, py, r, Math.PI - 1.1, Math.PI + 1.1);
        }
      ctx.stroke();
      // কান্কো ও পার্শ্বরেখা
      ctx.strokeStyle = "rgba(0,0,0,.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xAt(0.2), cAt(0.2) - hAt(0.2) * 0.8);
      ctx.quadraticCurveTo(
        xAt(0.2) - 0.12 * L,
        cAt(0.2),
        xAt(0.2),
        cAt(0.2) + hAt(0.2) * 0.8,
      );
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.beginPath();
      for (let q = 5; q < us.length - 1; q++) {
        const px = xAt(us[q]),
          py = cAt(us[q]) - 0.04 * L;
        q === 5 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
      // বুকের পাখনা (নড়ে)
      ctx.save();
      ctx.translate(xAt(0.24), cAt(0.24) + 0.14 * L);
      ctx.rotate(-0.45 + Math.sin(t * 5 + f.p) * 0.3);
      ctx.fillStyle = f.col.fin;
      ell(ctx, -0.18 * L, 0, 0.26 * L, 0.07 * L);
      ctx.fill();
      ctx.restore();
      // মুখ ও চোখ
      ctx.strokeStyle = "rgba(0,0,0,.4)";
      ctx.beginPath();
      ctx.moveTo(xAt(0.005), cAt(0) + 0.05 * L);
      ctx.lineTo(xAt(0.06), cAt(0.06) + 0.1 * L);
      ctx.stroke();
      const ex = xAt(0.1),
        ey = cAt(0.1) - 0.1 * L;
      ctx.fillStyle = "#f3ecd0";
      ell(ctx, ex, ey, 0.105 * L, 0.105 * L);
      ctx.fill();
      ctx.fillStyle = "#101826";
      ell(ctx, ex + 0.01 * L, ey, 0.065 * L, 0.065 * L);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ell(ctx, ex + 0.03 * L, ey - 0.025 * L, 0.02 * L, 0.02 * L);
      ctx.fill();
      ctx.restore();
    }

    // Translucent water sheen over the fish so they look submerged
    ctx.fillStyle = "rgba(130, 210, 245, 0.22)";
    ctx.fillRect(0, ry0 - 4, w, rH + 10);

    // Water lilies when river is enriched by Quran pages
    if (p > 0.35) {
      [
        [0.68, 0.35],
        [0.73, 0.65],
        [0.88, 0.45],
      ].forEach(([rx, ry], i) => {
        const lx = w * rx,
          ly = ry0 + rH * ry + Math.sin(t * 1.3 + i) * 1.2 * sc;
        ctx.fillStyle = "#3f9d58";
        ell(ctx, lx, ly, 7 * sc, 2.8 * sc);
        ctx.fill();
        if (i !== 1) {
          ctx.fillStyle = "#ffb3d1";
          ell(ctx, lx, ly - 1.8 * sc, 2.4 * sc, 2.2 * sc);
          ctx.fill();
        }
      });
    }
    ctx.restore();
    this.drawDucks(ry0, rH);
    // Riverbank kash flowers (কাশফুল) swaying in the wind
    [0.06, 0.31, 0.92].forEach((rx, gIdx) => {
      const baseX = w * rx,
        baseY = ry1 + 2 * sc;
      ctx.lineCap = "round";
      // long green leaf blades at the foot of the clump
      for (let i = 0; i < 9; i++) {
        const k = hash(gIdx * 10 + i, 5),
          dr = (i / 8 - 0.5) * 2,
          x = baseX + dr * 7 * sc,
          hh = (22 + k * 14) * sc,
          sw = Math.sin(t * 1.3 + gIdx + i * 0.6) * 2 * sc;
        ctx.strokeStyle = hsl(100 - this.wilt * 35, 38, 26 + k * 10);
        ctx.lineWidth = 1.3 * sc;
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.quadraticCurveTo(
          x + dr * 6 * sc,
          baseY - hh * 0.65,
          x + dr * (12 + k * 6) * sc + sw,
          baseY - hh,
        );
        ctx.stroke();
      }
      // tall stems, each with a long silky white plume
      const nS = 6;
      for (let i = 0; i < nS; i++) {
        const k = hash(gIdx * 10 + i, 7),
          H = (46 + k * 20 + (gIdx % 2) * 6) * sc,
          lean = (i / (nS - 1) - 0.5) * 16 * sc,
          sw =
            Math.sin(t * 1.2 + gIdx * 1.7 + i * 0.8) * 3.4 * sc +
            Math.sin(t * 2.3 + i + gIdx) * 0.9 * sc,
          bx = baseX + (i - 2.5) * 1.6 * sc,
          tx = bx + lean + sw,
          ty = baseY - H,
          cx = bx + lean * 0.4,
          cy = baseY - H * 0.55;
        // stem
        ctx.strokeStyle = hsl(68, 24, 44 - this.wilt * 8);
        ctx.lineWidth = 1.1 * sc;
        ctx.beginPath();
        ctx.moveTo(bx, baseY);
        ctx.quadraticCurveTo(cx, cy, tx, ty);
        ctx.stroke();
        // plume axis: starts on the stem, ends a little above it, bowing with the wind
        const u0 = 0.6,
          Ax = (1 - u0) * (1 - u0) * bx + 2 * (1 - u0) * u0 * cx + u0 * u0 * tx,
          Ay =
            (1 - u0) * (1 - u0) * baseY + 2 * (1 - u0) * u0 * cy + u0 * u0 * ty,
          PL = H * 0.42,
          Bx = tx + sw * 0.5,
          By = ty - PL * 0.28,
          Cx = (Ax + Bx) / 2 + sw * 0.7,
          Cy = (Ay + By) / 2;
        const pts = [];
        for (let m = 0; m <= 10; m++) {
          const u = m / 10,
            mu = 1 - u;
          pts.push({
            x: mu * mu * Ax + 2 * mu * u * Cx + u * u * Bx,
            y: mu * mu * Ay + 2 * mu * u * Cy + u * u * By,
          });
        }
        const Wmax = PL * 0.2,
          wd = (u) =>
            Wmax *
            Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.04)), 0.8),
          nrm = (m) => {
            const a = pts[Math.max(0, m - 1)],
              b = pts[Math.min(10, m + 1)],
              dx = b.x - a.x,
              dy = b.y - a.y,
              l = Math.hypot(dx, dy) || 1;
            return { x: -dy / l, y: dx / l, tx: dx / l, ty: dy / l };
          };
        const white = hsl(42, 14 - this.wilt * 6, 95 - this.wilt * 16);
        // soft fluffy body
        ctx.fillStyle = hsl(42, 14 - this.wilt * 6, 95 - this.wilt * 16, 0.78);
        ctx.beginPath();
        for (let m = 0; m <= 10; m++) {
          const n = nrm(m),
            q = wd(m / 10);
          if (m === 0) ctx.moveTo(pts[m].x + n.x * q, pts[m].y + n.y * q);
          else ctx.lineTo(pts[m].x + n.x * q, pts[m].y + n.y * q);
        }
        for (let m = 10; m >= 0; m--) {
          const n = nrm(m),
            q = wd(m / 10);
          ctx.lineTo(pts[m].x - n.x * q, pts[m].y - n.y * q);
        }
        ctx.closePath();
        ctx.fill();
        // silvery shade on one side
        ctx.fillStyle = "rgba(170,165,150,0.22)";
        ctx.beginPath();
        for (let m = 0; m <= 10; m++) {
          const n = nrm(m),
            q = wd(m / 10);
          if (m === 0) ctx.moveTo(pts[m].x, pts[m].y);
          else ctx.lineTo(pts[m].x - n.x * q, pts[m].y - n.y * q);
        }
        for (let m = 10; m >= 0; m--) ctx.lineTo(pts[m].x, pts[m].y);
        ctx.closePath();
        ctx.fill();
        // fine feathery strands
        ctx.strokeStyle = white;
        ctx.lineWidth = Math.max(0.6, 0.65 * sc);
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        for (let m = 0; m < 22; m++) {
          const u = 0.04 + (m / 21) * 0.94,
            mi = Math.min(10, Math.round(u * 10)),
            n = nrm(mi),
            side = m % 2 ? 1 : -1,
            q = wd(u) * (1.05 + 0.5 * hash(m + i * 31, gIdx + 3)),
            fl = PL * (0.1 + 0.08 * hash(m, i + 9)),
            ox = pts[mi].x,
            oy = pts[mi].y;
          ctx.moveTo(ox, oy);
          ctx.lineTo(
            ox + n.x * q * side + n.tx * fl + sw * 0.05,
            oy + n.y * q * side + n.ty * fl,
          );
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    });

    // Moored Village Boat (বাঁধা নৌকা) gently swaying in the wind & ripples
    const postX = w * 0.13;
    const postY = ry0 + rH * 0.34;
    this.pole = { x: postX, y: postY };
    const bobY = Math.sin(t * 1.45) * 2.1 * sc;
    const driftX = Math.cos(t * 0.95) * 3.8 * sc;
    const tilt = Math.sin(t * 1.25 + 0.4) * 0.045;
    const boatX = w * 0.19 + driftX;
    const boatY = ry0 + rH * 0.62 + bobY;

    // Gentle expanding ripples around the swaying boat
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 1;
    for (let k = 0; k < 2; k++) {
      const rp = (t * 0.32 + k * 0.5) % 1;
      ctx.globalAlpha = (1 - rp) * 0.5;
      ell(ctx, boatX, boatY + 4 * sc, (28 + rp * 22) * sc, (4 + rp * 4) * sc);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Wooden mooring post (বাঁশের খুঁটি)
    ctx.strokeStyle = "#5c4028";
    ctx.lineWidth = 3.2 * sc;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(postX, postY + 4 * sc);
    ctx.lineTo(postX, postY - 16 * sc);
    ctx.stroke();
    // water ring around post
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 1;
    ell(ctx, postX, postY + 3 * sc, 5 * sc, 1.8 * sc);
    ctx.stroke();

    // Boat bow tip world position for the mooring rope
    const bowX = boatX - Math.cos(tilt) * 36 * sc;
    const bowY = boatY - Math.sin(tilt) * 36 * sc - 8 * sc;

    // Slack rope tying boat to the post
    ctx.strokeStyle = "#d6c3a5";
    ctx.lineWidth = Math.max(1, 1.3 * sc);
    ctx.beginPath();
    ctx.moveTo(postX, postY - 11 * sc);
    ctx.quadraticCurveTo(
      (postX + bowX) * 0.5,
      Math.max(postY, bowY) + 5 * sc - bobY * 0.5,
      bowX,
      bowY,
    );
    ctx.stroke();

    // Draw the traditional Bangladeshi Nouka
    ctx.save();
    ctx.translate(boatX, boatY);
    ctx.rotate(tilt);

    // Water reflection under hull
    ctx.fillStyle = "rgba(20, 45, 70, 0.25)";
    ell(ctx, 0, 5 * sc, 31 * sc, 4 * sc);
    ctx.fill();

    // ---- গ্রামের ছইওয়ালা নৌকা: বাঁকানো গলুই, রঙিন পাড়, বাঁশের ছই, লগি ও বৈঠা ----
    const U = sc;
    const sheer = (x) => (-0.5 - 8.5 * Math.pow(Math.abs(x) / 37, 2.6)) * U;
    const keel = (x) =>
      (7.5 * (1 - Math.pow(Math.abs(x) / 37, 2.4)) -
        9 * Math.pow(Math.abs(x) / 37, 2.4)) *
      U;
    const hullPath = () => {
      ctx.beginPath();
      ctx.moveTo(-37 * U, sheer(-37));
      for (let x = -35; x <= 37; x += 2) ctx.lineTo(x * U, sheer(x));
      for (let x = 37; x >= -37; x -= 2) ctx.lineTo(x * U, keel(x));
      ctx.closePath();
    };
    // দূরের পাশের ভেতরের তক্তা
    ctx.fillStyle = "#6a4526";
    ctx.beginPath();
    for (let x = -37; x <= 37; x += 2)
      x === -37 ? ctx.moveTo(x * U, sheer(x)) : ctx.lineTo(x * U, sheer(x));
    for (let x = 37; x >= -37; x -= 2)
      ctx.lineTo(
        x * U,
        sheer(x) - 2.4 * U * (1 - Math.pow(Math.abs(x) / 37, 2)),
      );
    ctx.closePath();
    ctx.fill();
    // বাঁশের ছই
    const cx0 = -14,
      cx1 = 16;
    const cBase = (x) => sheer(x) + 0.2 * U;
    const cTop = (x) =>
      cBase(x) -
      (8.6 + 2.8 * Math.sin((Math.PI * (x - cx0)) / (cx1 - cx0))) * U;
    const canopy = () => {
      ctx.beginPath();
      ctx.moveTo(cx0 * U, cBase(cx0));
      for (let x = cx0; x <= cx1; x += 1.5) ctx.lineTo(x * U, cTop(x));
      ctx.lineTo(cx1 * U, cTop(cx1));
      ctx.lineTo(cx1 * U, cBase(cx1));
      ctx.closePath();
    };
    const cg = gradient(ctx, `cg|${quant(U, 0.5)}`, () => {
      const g2 = ctx.createLinearGradient(0, -12 * U, 0, 0);
      g2.addColorStop(0, "#dcb97f");
      g2.addColorStop(1, "#a97c46");
      return g2;
    });
    ctx.fillStyle = cg;
    canopy();
    ctx.fill();
    ctx.save();
    canopy();
    ctx.clip();
    ctx.strokeStyle = "rgba(106,69,32,.26)"; // বাঁশের বুনন
    ctx.lineWidth = Math.max(0.5, 0.7 * U);
    ctx.beginPath();
    for (let k = -4; k <= 12; k++) {
      ctx.moveTo((cx0 + k * 2.6) * U, -14 * U);
      ctx.lineTo((cx0 + k * 2.6 + 12) * U, 0);
      ctx.moveTo((cx0 + k * 2.6 + 12) * U, -14 * U);
      ctx.lineTo((cx0 + k * 2.6) * U, 0);
    }
    ctx.stroke();
    ctx.strokeStyle = "rgba(90,58,26,.4)"; // আড়াআড়ি বাঁশের বাতা
    ctx.beginPath();
    ctx.moveTo(cx0 * U, -4.2 * U);
    ctx.lineTo(cx1 * U, -4.2 * U);
    ctx.moveTo(cx0 * U, -7.6 * U);
    ctx.lineTo(cx1 * U, -7.6 * U);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "#7a5430";
    ctx.lineWidth = 1.2 * U;
    ctx.beginPath();
    for (let x = cx0; x <= cx1; x += 1.5) {
      x === cx0 ? ctx.moveTo(x * U, cTop(x)) : ctx.lineTo(x * U, cTop(x));
    }
    ctx.stroke();
    ctx.fillStyle = "#2c1b0e"; // সামনের খোলা মুখ
    ell(ctx, cx0 * U, cBase(cx0) - 4.3 * U, 1.3 * U, 4.2 * U);
    ctx.fill();
    ctx.strokeStyle = "#6f4a28";
    ctx.lineWidth = 1.3 * U;
    ctx.beginPath();
    ctx.moveTo(cx1 * U, cTop(cx1));
    ctx.lineTo(cx1 * U, cBase(cx1));
    ctx.stroke();
    // নৌকার খোল
    const hg = gradient(ctx, `hg|${quant(U, 0.5)}`, () => {
      const g2 = ctx.createLinearGradient(0, -9 * U, 0, 8 * U);
      g2.addColorStop(0, "#5a3a21");
      g2.addColorStop(1, "#2a180d");
      return g2;
    });
    ctx.fillStyle = hg;
    hullPath();
    ctx.fill();
    ctx.save();
    hullPath();
    ctx.clip();
    const along = (dy, col, lw) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let x = -37; x <= 37; x += 2)
        x === -37
          ? ctx.moveTo(x * U, sheer(x) + dy * U)
          : ctx.lineTo(x * U, sheer(x) + dy * U);
      ctx.stroke();
    };
    along(2.4, "#b8412e", 2.1 * U); // লাল পাড়
    along(4.1, "#e8d9b0", 0.8 * U); // সাদা রেখা
    along(6.2, "rgba(0,0,0,.28)", 0.8 * U); // তক্তার জোড়
    ctx.fillStyle = "rgba(96,160,190,.38)"; // জলরেখার নিচটা
    ctx.fillRect(-40 * U, 3.4 * U, 80 * U, 10 * U);
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -37; x <= 37; x += 2) {
      const yy = 3.4 * U + Math.sin(x * 0.5 + t * 3) * 0.45 * U;
      x === -37 ? ctx.moveTo(x * U, yy) : ctx.lineTo(x * U, yy);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "#a06c3e"; // কিনারার কাঠ
    ctx.lineWidth = 1.8 * U;
    ctx.beginPath();
    for (let x = -37; x <= 37; x += 2)
      x === -37 ? ctx.moveTo(x * U, sheer(x)) : ctx.lineTo(x * U, sheer(x));
    ctx.stroke();
    ctx.strokeStyle = "#d7a46c";
    ctx.lineWidth = 0.7 * U;
    ctx.beginPath();
    for (let x = -37; x <= 37; x += 2)
      x === -37
        ? ctx.moveTo(x * U, sheer(x) - 0.6 * U)
        : ctx.lineTo(x * U, sheer(x) - 0.6 * U);
    ctx.stroke();
    ctx.fillStyle = "#c0872f"; // গলুই-এর পিতলের গুঁড়ি
    ell(ctx, -37 * U, sheer(-37), 1.1 * U, 1.1 * U);
    ctx.fill();
    ell(ctx, 37 * U, sheer(37), 1.1 * U, 1.1 * U);
    ctx.fill();
    ctx.strokeStyle = "#d6c3a5"; // দড়ির কুণ্ডলী
    ctx.lineWidth = 0.9 * U;
    ell(ctx, -28 * U, sheer(-28) - 1.2 * U, 2.6 * U, 1.1 * U);
    ctx.stroke();
    ell(ctx, -28 * U, sheer(-28) - 1.8 * U, 2.1 * U, 0.9 * U);
    ctx.stroke();
    // বাঁশের লগি
    ctx.strokeStyle = "#8b8a3d";
    ctx.lineWidth = 1.3 * U;
    ctx.beginPath();
    ctx.moveTo(-41 * U, -15 * U);
    ctx.lineTo(24 * U, sheer(24) - 1.3 * U);
    ctx.stroke();
    ctx.strokeStyle = "rgba(60,60,20,.7)";
    ctx.lineWidth = 0.8 * U;
    ctx.beginPath();
    for (let q = 0; q < 7; q++) {
      const px = lerp(-41, 24, q / 6.5) * U,
        py = lerp(-15 * U, sheer(24) - 1.3 * U, q / 6.5);
      ctx.moveTo(px, py - 0.9 * U);
      ctx.lineTo(px, py + 0.9 * U);
    }
    ctx.stroke();
    // হাল-বৈঠা
    ctx.strokeStyle = "#9c6b3e";
    ctx.lineWidth = 1.2 * U;
    ctx.beginPath();
    ctx.moveTo(35 * U, sheer(35) - 6 * U);
    ctx.lineTo(41 * U, 5 * U);
    ctx.stroke();
    ctx.fillStyle = "#b78450";
    ell(ctx, 42 * U, 8 * U, 1.5 * U, 3.5 * U, 0.2);
    ctx.fill();
    // ঝোলানো হারিকেন (দিনেও দেখা যায়)
    const hxL = -16.5 * U,
      hyL = -6.5 * U;
    ctx.strokeStyle = "#3a2a1a";
    ctx.lineWidth = 0.8 * U;
    ctx.beginPath();
    ctx.moveTo(-14 * U, cTop(-14) + 0.3 * U);
    ctx.quadraticCurveTo(-16 * U, cTop(-14) - 0.3 * U, hxL, hyL - 1.9 * U);
    ctx.stroke();
    ctx.fillStyle = "#2b2b2b";
    ctx.fillRect(hxL - 1.2 * U, hyL - 1.9 * U, 2.4 * U, 0.7 * U);
    ctx.fillStyle = "rgba(255,226,150,.85)";
    ctx.fillRect(hxL - 0.95 * U, hyL - 1.2 * U, 1.9 * U, 2.6 * U);
    ctx.fillStyle = "#2b2b2b";
    ctx.fillRect(hxL - 1.2 * U, hyL + 1.4 * U, 2.4 * U, 0.6 * U);

    // Save world position of tiny hanging lantern at the front of the canopy for night glow
    const lxLocal = -16.5 * sc,
      lyLocal = -6.4 * sc;
    this.boatLantern = {
      x: boatX + lxLocal * Math.cos(tilt) - lyLocal * Math.sin(tilt),
      y: boatY + lxLocal * Math.sin(tilt) + lyLocal * Math.cos(tilt),
    };
    ctx.restore();
  }

  /* ---------- Ducks floating on the river (day only, fade out at night) ---------- */
  drawDucks(ry0, rH) {
    const { ctx, w, sc, t } = this;
    const vis = 1 - clamp(this.nightLv / 0.5);
    if (vis <= 0.02) return;
    ctx.save();
    ctx.globalAlpha = vis;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    this.ducks.forEach((d) => {
      const s = d.s * sc * 5.8;
      const x = d.x * w;
      const y = ry0 + rH * d.y + Math.sin(t * d.bobSpd + d.p) * 0.9 * sc;
      const drake = d.col.head !== d.col.body; // সবুজ-মাথা মল্লার্ড
      const hb = Math.sin(t * 2.4 + d.p) * 0.06 * s; // মাথা সামান্য দোলে
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 1.1 + d.p) * 0.03);
      ctx.scale(d.face, 1);

      // সাঁতারের ঢেউ (V আকৃতির টান)
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 1;
      ell(ctx, 0.1 * s, 0.5 * s, 2.5 * s, 0.38 * s);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.26)";
      ctx.beginPath();
      ctx.moveTo(1.9 * s, 0.5 * s);
      ctx.lineTo(-3.2 * s, 0.95 * s);
      ctx.moveTo(1.9 * s, 0.5 * s);
      ctx.lineTo(-3.2 * s, 0.05 * s);
      ctx.stroke();

      // শরীর
      const bp = new Path2D();
      bp.moveTo(-2.25 * s, -1.2 * s);
      bp.bezierCurveTo(
        -1.7 * s,
        -0.2 * s,
        -1.0 * s,
        0.55 * s,
        0.2 * s,
        0.55 * s,
      );
      bp.bezierCurveTo(
        1.35 * s,
        0.55 * s,
        2.05 * s,
        0.1 * s,
        1.9 * s,
        -0.7 * s,
      );
      bp.bezierCurveTo(
        1.75 * s,
        -1.25 * s,
        0.5 * s,
        -1.5 * s,
        -0.5 * s,
        -1.3 * s,
      );
      bp.bezierCurveTo(
        -1.2 * s,
        -1.15 * s,
        -1.75 * s,
        -1.2 * s,
        -2.25 * s,
        -1.2 * s,
      );
      bp.closePath();
      ctx.fillStyle = d.col.body;
      ctx.fill(bp);
      const sg = gradient(ctx, `duckSheen|${quant(s, 0.5)}`, () => {
        const g2 = ctx.createLinearGradient(0, -1.5 * s, 0, 0.55 * s);
        g2.addColorStop(0, "rgba(255,255,255,.12)");
        g2.addColorStop(1, "rgba(40,50,70,.28)");
        return g2;
      });
      ctx.fillStyle = sg;
      ctx.fill(bp);
      if (drake) {
        ctx.save();
        ctx.clip(bp);
        ctx.fillStyle = "#7a4a32"; // বুকের বাদামি রং
        ell(ctx, 1.65 * s, -0.35 * s, 0.75 * s, 0.85 * s);
        ctx.fill();
        ctx.fillStyle = "#1c1c1c"; // লেজের নিচের কালো
        ell(ctx, -2.0 * s, -0.95 * s, 0.4 * s, 0.35 * s);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = "#1c1c1c"; // লেজের কোঁকড়া পালক
        ctx.lineWidth = Math.max(1, 0.2 * s);
        ctx.beginPath();
        ctx.moveTo(-2.2 * s, -1.2 * s);
        ctx.quadraticCurveTo(-2.7 * s, -1.5 * s, -2.45 * s, -1.85 * s);
        ctx.stroke();
      }
      // ডানা, পালকের দাগ, নীল ডোরা
      ctx.fillStyle = d.col.wing;
      ctx.beginPath();
      ctx.moveTo(0.95 * s, -0.95 * s);
      ctx.bezierCurveTo(
        0.2 * s,
        -1.25 * s,
        -1.2 * s,
        -1.1 * s,
        -2.0 * s,
        -1.15 * s,
      );
      ctx.bezierCurveTo(
        -1.5 * s,
        -0.55 * s,
        -0.2 * s,
        -0.35 * s,
        0.9 * s,
        -0.55 * s,
      );
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.2)";
      ctx.lineWidth = Math.max(0.6, 0.07 * s);
      ctx.beginPath();
      for (let q = 0; q < 4; q++) {
        ctx.moveTo((0.7 - q * 0.2) * s, (-0.62 - q * 0.04) * s);
        ctx.lineTo((-1.9 + q * 0.12) * s, (-1.1 + q * 0.09) * s);
      }
      ctx.stroke();
      ctx.fillStyle = drake ? "#3a6fb0" : "rgba(80,100,130,.55)";
      ell(ctx, -0.55 * s, -0.72 * s, 0.45 * s, 0.13 * s, -0.08);
      ctx.fill();

      // গলা ও মাথা
      ctx.strokeStyle = d.col.head;
      ctx.lineWidth = 0.66 * s;
      ctx.beginPath();
      ctx.moveTo(1.2 * s, -0.85 * s);
      ctx.quadraticCurveTo(1.7 * s, -1.3 * s, 1.62 * s + hb, -1.95 * s);
      ctx.stroke();
      if (drake) {
        ctx.strokeStyle = "#f6f3ea"; // গলার সাদা বলয়
        ctx.lineWidth = 0.17 * s;
        ctx.beginPath();
        ctx.moveTo(1.3 * s, -1.2 * s);
        ctx.lineTo(1.85 * s, -1.08 * s);
        ctx.stroke();
      }
      ctx.fillStyle = d.col.head;
      ell(ctx, 1.72 * s + hb, -2.05 * s, 0.5 * s, 0.42 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ell(ctx, 1.68 * s + hb, -2.17 * s, 0.26 * s, 0.12 * s);
      ctx.fill();
      // চ্যাপ্টা ঠোঁট
      ctx.fillStyle = drake ? "#d9c43c" : "#f2a53a";
      ctx.beginPath();
      ctx.moveTo(2.08 * s + hb, -2.22 * s);
      ctx.quadraticCurveTo(2.7 * s + hb, -2.3 * s, 3.02 * s + hb, -2.02 * s);
      ctx.quadraticCurveTo(2.8 * s + hb, -1.8 * s, 2.1 * s + hb, -1.82 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(60,40,10,.55)";
      ell(ctx, 2.97 * s + hb, -2.03 * s, 0.1 * s, 0.07 * s);
      ctx.fill();
      ell(ctx, 2.35 * s + hb, -2.15 * s, 0.05 * s, 0.04 * s);
      ctx.fill();
      ctx.fillStyle = "#1e293b"; // চোখ
      ell(ctx, 1.82 * s + hb, -2.12 * s, 0.1 * s, 0.1 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ell(ctx, 1.85 * s + hb, -2.16 * s, 0.035 * s, 0.035 * s);
      ctx.fill();
      // জলের নিচে ডুবে থাকা অংশ
      ctx.fillStyle = "rgba(140,200,228,.5)";
      ell(ctx, 0, 0.5 * s, 2.0 * s, 0.4 * s);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }
  /* ---------- Goats in the meadow (day only) ---------- */
  drawGoats() {
    const { ctx, w, h, hz, sc, t } = this;
    const list = sortByY(this.goats, this._sortBufs.goats);
    list.forEach((c) => {
      const cx = c.x * w,
        cy = hz + (h - hz) * c.y,
        s = c.s * sc * 0.95;
      const moving =
        c.state === "walk" || c.state === "enter" || c.state === "leave";
      const hd = clamp(c.headDown); // 0 = head up, 1 = grazing
      const bob = moving ? Math.abs(Math.sin(c.walkP)) * 0.8 * s : 0;
      const tail = Math.sin(t * 5 + c.id) * 0.22;
      const GY = 13; // ground level in the raised body frame
      // 0 = standing/grazing (legs dead straight), 1 = walking (knees and hocks bend)
      const dtk = clamp(t - (c.kt ?? t), 0, 0.1);
      c.kt = t;
      c.kb =
        (c.kb ?? 0) +
        ((moving ? 1 : 0) - (c.kb ?? 0)) * (1 - Math.exp(-dtk * 10));

      ctx.save();
      ctx.translate(cx, cy - bob);
      ctx.scale(c.dir, 1);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ell(ctx, 0, 12 * s + bob, 15 * s, 3.2 * s);
      ctx.fill();
      ctx.translate(0, -1 * s);

      // ---- legs: knee / hock joints, same four-beat walk as the cows ----
      const legIK = (hx, hy, fx, fy, U, Lw, bend) => {
        const dx = fx - hx,
          dy = fy - hy,
          d = Math.hypot(dx, dy) || 0.001,
          dd = Math.min(d, U + Lw - 0.05),
          ux = dx / d,
          uy = dy / d,
          a = (U * U - Lw * Lw + dd * dd) / (2 * dd),
          hh = Math.sqrt(Math.max(0, U * U - a * a));
        let px = -uy,
          py = ux;
        if (px * bend < 0) {
          px = -px;
          py = -py;
        }
        return {
          kx: hx + ux * a + px * hh * c.kb,
          ky: hy + uy * a + py * hh * c.kb,
          fx: hx + ux * dd,
          fy: hy + uy * dd,
        };
      };
      const leg = (hx, hy, ph, hind, far) => {
        const sw = moving ? Math.sin(c.walkP + ph) : 0,
          lift = moving ? Math.max(0, Math.cos(c.walkP + ph)) : 0;
        const J = legIK(
          hx,
          hy,
          hx + sw * 3.2 + (hind ? -0.5 : 0),
          GY - lift * 3.2,
          hind ? 6.9 : 5.7,
          hind ? 6.2 : 5.4,
          hind ? -1 : 1,
        );
        const up = (hind ? 2.7 : 2.3) * s,
          lo = 1.45 * s;
        const draw = (col) => {
          ctx.strokeStyle = col;
          ctx.lineWidth = up;
          ctx.beginPath();
          ctx.moveTo(hx * s, hy * s);
          ctx.lineTo(J.kx * s, J.ky * s);
          ctx.stroke();
          ctx.lineWidth = lo;
          ctx.beginPath();
          ctx.moveTo(J.kx * s, J.ky * s);
          ctx.lineTo(J.fx * s, (J.fy - 0.6) * s);
          ctx.stroke();
        };
        draw(c.coat);
        if (far) draw("rgba(0,0,0,0.26)");
        ctx.fillStyle = "#2d241e";
        ell(ctx, (J.fx + 0.35) * s, (J.fy - 0.4) * s, 1.25 * s, 0.9 * s);
        ctx.fill();
      };
      leg(-7, 1.5, Math.PI, true, true); // far hind
      leg(6, 2, Math.PI * 1.5, false, true); // far front

      // short upright tail
      ctx.save();
      ctx.translate(-12 * s, -3.6 * s);
      ctx.rotate(-0.35 + tail);
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(0.4 * s, 1 * s);
      ctx.quadraticCurveTo(-1.6 * s, -3 * s, -0.6 * s, -6 * s);
      ctx.quadraticCurveTo(1.8 * s, -3 * s, 1.6 * s, 0.6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // ---- body: compact barrel, straight back, round belly ----
      const body = () => {
        ctx.beginPath();
        ctx.moveTo(-12.5 * s, -3.5 * s);
        ctx.bezierCurveTo(
          -12.5 * s,
          -6.6 * s,
          -6 * s,
          -7.2 * s,
          -1 * s,
          -6.3 * s,
        );
        ctx.bezierCurveTo(3 * s, -5.8 * s, 6 * s, -7.2 * s, 9 * s, -6.7 * s);
        ctx.bezierCurveTo(
          12.6 * s,
          -6.2 * s,
          13.2 * s,
          -1 * s,
          11.6 * s,
          2.6 * s,
        );
        ctx.bezierCurveTo(10 * s, 5.8 * s, 4 * s, 6.6 * s, -2 * s, 6.1 * s);
        ctx.bezierCurveTo(
          -8 * s,
          5.8 * s,
          -12.5 * s,
          3.6 * s,
          -12.5 * s,
          -3.5 * s,
        );
        ctx.closePath();
      };
      ctx.fillStyle = c.coat;
      body();
      ctx.fill();
      ctx.save();
      body();
      ctx.clip();
      ctx.fillStyle = c.mark; // coat patches
      ell(ctx, -3.5 * s, -2.2 * s, 5 * s, 3.2 * s, 0.2);
      ctx.fill();
      ell(ctx, 5.5 * s, 0.4 * s, 2.8 * s, 2.2 * s, -0.2);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.13)"; // belly shade
      ell(ctx, 0, 6 * s, 14 * s, 3.4 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.12)"; // back light
      ell(ctx, -1 * s, -6.2 * s, 11 * s, 1.8 * s);
      ctx.fill();
      ctx.restore();

      leg(-9.5, 1.5, 0, true, false); // near hind
      leg(8, 2, Math.PI * 0.5, false, false); // near front

      // ---- neck + head (head up when standing, down when grazing) ----
      const chew = c.state === "graze" ? Math.sin(t * 7 + c.id) * 0.04 * hd : 0;
      const neckRot = lerp(-0.55, 1.3, hd);
      const headRel = lerp(0.95, 0.42, hd) + chew;
      const NL = 9;
      ctx.save();
      ctx.translate(9 * s, -3 * s);
      ctx.rotate(neckRot);
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-3.5 * s, -3.6 * s);
      ctx.quadraticCurveTo(3 * s, -3.4 * s, NL * s, -1.8 * s);
      ctx.lineTo(NL * s, 1.8 * s);
      ctx.quadraticCurveTo(4 * s, 3.6 * s, -3.5 * s, 4.6 * s);
      ctx.closePath();
      ctx.fill();

      ctx.translate(NL * s, -0.1 * s);
      ctx.rotate(headRel);
      // horn swept back
      ctx.strokeStyle = "#cfc3a6";
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.moveTo(1.4 * s, -2.4 * s);
      ctx.quadraticCurveTo(-0.6 * s, -6.2 * s, -4.2 * s, -6.6 * s);
      ctx.stroke();
      ctx.strokeStyle = "#a99c80";
      ctx.lineWidth = 0.5 * s;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo((0.8 - i * 1.3) * s, (-3.9 - i * 0.7) * s);
        ctx.lineTo((0.2 - i * 1.3) * s, (-3.4 - i * 0.8) * s);
        ctx.stroke();
      }
      // head: wedge with a slightly dished face
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-1.6 * s, -2.1 * s);
      ctx.quadraticCurveTo(3 * s, -3.3 * s, 6.3 * s, -1.6 * s);
      ctx.lineTo(8.2 * s, 0.1 * s);
      ctx.quadraticCurveTo(8.7 * s, 1.8 * s, 6.6 * s, 2 * s);
      ctx.quadraticCurveTo(3 * s, 3 * s, -1.6 * s, 2.7 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#dcc7b2"; // muzzle
      ell(ctx, 7.3 * s, 0.5 * s, 1.5 * s, 1.35 * s, 0.35);
      ctx.fill();
      ctx.fillStyle = "#4a3428";
      ell(ctx, 8.1 * s, -0.2 * s, 0.45 * s, 0.32 * s, 0.4);
      ctx.fill();
      // beard
      ctx.fillStyle = c.mark;
      ctx.beginPath();
      ctx.moveTo(6.2 * s, 2 * s);
      ctx.quadraticCurveTo(6.5 * s, 4.4 * s, 5.4 * s, 5.2 * s);
      ctx.quadraticCurveTo(5.1 * s, 3.6 * s, 4.4 * s, 2.5 * s);
      ctx.closePath();
      ctx.fill();
      // eye with a goat's sideways pupil
      ctx.fillStyle = "#c9a227";
      ell(ctx, 3.3 * s, -1.1 * s, 0.85 * s, 0.7 * s);
      ctx.fill();
      ctx.fillStyle = "#1e1b18";
      ell(ctx, 3.3 * s, -1.1 * s, 0.6 * s, 0.22 * s);
      ctx.fill();
      // ear sticking out sideways
      ctx.save();
      ctx.translate(0.2 * s, -1.2 * s);
      ctx.rotate(0.4 + (Math.sin(t * 2 + c.id * 2) > 0.95 ? 0.25 : 0));
      ctx.fillStyle = c.mark;
      ell(ctx, -2.2 * s, 0, 2.9 * s, 1.05 * s);
      ctx.fill();
      ctx.restore();
      const ta = neckRot + headRel,
        mx = 9 + NL * Math.cos(neckRot) + 8 * Math.cos(ta),
        my = -3 + NL * Math.sin(neckRot) - 0.1 + 8 * Math.sin(ta);
      ctx.restore();

      // grass tuft at the mouth while grazing
      if (hd > 0.75) {
        const gx = mx,
          gy = Math.min(my + 0.5, GY + 0.4);
        ctx.strokeStyle = hsl(118 - this.wilt * 40, 50, 32);
        ctx.lineWidth = 1.2 * s;
        ctx.beginPath();
        ctx.moveTo((gx - 2) * s, gy * s);
        ctx.lineTo((gx - 3.5) * s, (gy - 3.8) * s);
        ctx.moveTo(gx * s, gy * s);
        ctx.lineTo((gx + 1) * s, (gy - 4.4) * s);
        ctx.moveTo((gx + 2) * s, gy * s);
        ctx.lineTo((gx + 3.5) * s, (gy - 3.4) * s);
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  /* ---------- Hens pecking in the meadow (day only) ---------- */
  drawHens() {
    const { ctx, w, h, hz, sc, t } = this;
    const list = sortByY(this.hens, this._sortBufs.hens);
    list.forEach((c) => {
      const cx = c.x * w,
        cy = hz + (h - hz) * c.y,
        s = c.s * sc;
      const moving =
        c.state === "walk" || c.state === "enter" || c.state === "leave";
      const step = moving ? Math.sin(c.walkP) * 0.5 : 0;
      const bob = moving ? Math.abs(Math.sin(c.walkP)) * 0.6 * s : 0;
      const peck = c.headDown * Math.abs(Math.sin(t * 5 + c.id * 2));
      const rot = peck * 1.65 + (moving ? Math.sin(c.walkP * 2) * 0.1 : 0);

      ctx.save();
      ctx.translate(cx, cy - bob);
      ctx.scale(c.dir, 1);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ell(ctx, 0, 6.3 * s + bob, 6.5 * s, 1.5 * s);
      ctx.fill();

      // পা: আঙুলসহ
      const leg = (lx, ang, far) => {
        ctx.save();
        ctx.translate(lx * s, 3.2 * s);
        ctx.rotate(ang);
        ctx.strokeStyle = far ? "#b9822a" : "#e3a73a";
        ctx.lineWidth = Math.max(1, 0.95 * s);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 2.9 * s);
        ctx.stroke();
        ctx.lineWidth = Math.max(0.8, 0.6 * s);
        ctx.beginPath();
        ctx.moveTo(0, 2.9 * s);
        ctx.lineTo(1.9 * s, 3.05 * s);
        ctx.moveTo(0, 2.9 * s);
        ctx.lineTo(1.0 * s, 3.4 * s);
        ctx.moveTo(0, 2.9 * s);
        ctx.lineTo(-0.8 * s, 3.15 * s);
        ctx.stroke();
        ctx.restore();
      };
      leg(-1.2, -step, true);
      leg(1.8, step, false);

      // লেজের পালক (পাখার মতো ছড়ানো)
      [
        [-2.55, 4.6, c.tail],
        [-2.2, 5.0, c.wing],
        [-1.9, 4.5, c.tail],
        [-2.9, 3.8, c.wing],
      ].forEach(([a, len, col]) => {
        ctx.fillStyle = col;
        ell(
          ctx,
          -5.4 * s + Math.cos(a) * len * 0.5 * s,
          -2.4 * s + Math.sin(a) * len * 0.5 * s,
          len * 0.5 * s,
          0.95 * s,
          a,
        );
        ctx.fill();
      });

      // শরীর: ফোলা বুক, ঢালু পিঠ
      ctx.fillStyle = c.body;
      ctx.beginPath();
      ctx.moveTo(-5.8 * s, -3.3 * s);
      ctx.bezierCurveTo(
        -3.5 * s,
        -4.8 * s,
        1.5 * s,
        -4.8 * s,
        4.6 * s,
        -2.6 * s,
      );
      ctx.bezierCurveTo(6.6 * s, -1.0 * s, 6.4 * s, 2.0 * s, 3.8 * s, 3.7 * s);
      ctx.bezierCurveTo(1.8 * s, 5.0 * s, -2.8 * s, 4.8 * s, -5.2 * s, 1.6 * s);
      ctx.bezierCurveTo(
        -6.4 * s,
        0.2 * s,
        -6.5 * s,
        -1.6 * s,
        -5.8 * s,
        -3.3 * s,
      );
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,.12)"; // পেটের ছায়া
      ell(ctx, 0.5 * s, 3.3 * s, 4 * s, 1.1 * s);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.14)"; // বুকের পালকের আঁচড়
      ctx.lineWidth = Math.max(0.5, 0.35 * s);
      ctx.beginPath();
      [
        [3.6, -0.4],
        [4.2, 1.2],
        [3.0, 2.2],
        [2.2, 0.8],
      ].forEach(([px, py]) => {
        ctx.moveTo((px - 0.6) * s, py * s);
        ctx.quadraticCurveTo(px * s, (py + 0.7) * s, (px + 0.6) * s, py * s);
      });
      ctx.stroke();
      // ভাঁজ করা ডানা
      ctx.fillStyle = c.wing;
      ctx.beginPath();
      ctx.moveTo(-4.3 * s, -1.6 * s);
      ctx.bezierCurveTo(
        -2.6 * s,
        -3.6 * s,
        1.6 * s,
        -3.2 * s,
        2.5 * s,
        -0.9 * s,
      );
      ctx.bezierCurveTo(2.0 * s, 1.3 * s, -1.8 * s, 2.6 * s, -4.9 * s, 1.5 * s);
      ctx.bezierCurveTo(
        -5.1 * s,
        0.5 * s,
        -4.9 * s,
        -0.7 * s,
        -4.3 * s,
        -1.6 * s,
      );
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.2)";
      ctx.lineWidth = Math.max(0.5, 0.45 * s);
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        ctx.moveTo(-4.5 * s, (-0.6 + k * 0.85) * s);
        ctx.quadraticCurveTo(
          -1.2 * s,
          (-1.6 + k * 1.0) * s,
          (1.9 - k * 0.8) * s,
          (-0.3 + k * 0.7) * s,
        );
      }
      ctx.stroke();
      ctx.fillStyle = c.body; // উরুর পালকের ফোলা অংশ
      ell(ctx, -0.6 * s, 3.0 * s, 2.0 * s, 1.5 * s);
      ctx.fill();

      // গলা ও মাথা (ঠোকরানোর সময় নামে)
      ctx.save();
      ctx.translate(4.0 * s, -1.4 * s);
      ctx.rotate(rot);
      ctx.strokeStyle = c.body; // গলা
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(0.4 * s, 0.6 * s);
      ctx.quadraticCurveTo(1.6 * s, -1.6 * s, 2.2 * s, -3.9 * s);
      ctx.stroke();
      ctx.strokeStyle = c.wing; // গলার ঝালর-পালক
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 3.2 * s;
      ctx.beginPath();
      ctx.moveTo(0.5 * s, 0.4 * s);
      ctx.lineTo(1.5 * s, -1.3 * s);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = c.body; // মাথা
      ell(ctx, 2.7 * s, -4.7 * s, 1.75 * s, 1.55 * s);
      ctx.fill();
      ctx.fillStyle = c.comb; // ঝুঁটি (কাটা কাটা)
      [
        [1.9, -6.0, 0.75],
        [2.6, -6.4, 0.9],
        [3.4, -6.2, 0.8],
        [4.0, -5.7, 0.6],
      ].forEach(([px, py, r]) => {
        ell(ctx, px * s, py * s, r * s, r * s);
        ctx.fill();
      });
      ctx.globalAlpha = 0.55; // লাল মুখ
      ell(ctx, 3.2 * s, -4.6 * s, 1.0 * s, 1.1 * s);
      ctx.fill();
      ctx.globalAlpha = 1;
      ell(ctx, 3.85 * s, -3.5 * s, 0.65 * s, 1.1 * s); // গলকম্বল
      ctx.fill();
      ctx.fillStyle = "#f2e6d4"; // কানের লতি
      ell(ctx, 2.5 * s, -4.4 * s, 0.5 * s, 0.4 * s);
      ctx.fill();
      ctx.fillStyle = "#e8a82f"; // বাঁকানো ঠোঁট
      ctx.beginPath();
      ctx.moveTo(4.2 * s, -5.0 * s);
      ctx.quadraticCurveTo(5.4 * s, -4.9 * s, 5.9 * s, -4.4 * s);
      ctx.quadraticCurveTo(5.0 * s, -4.4 * s, 4.2 * s, -4.2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#d98a1f"; // চোখ
      ell(ctx, 3.35 * s, -5.0 * s, 0.55 * s, 0.55 * s);
      ctx.fill();
      ctx.fillStyle = "#1e1b18";
      ell(ctx, 3.4 * s, -5.0 * s, 0.32 * s, 0.32 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.8)";
      ell(ctx, 3.5 * s, -5.12 * s, 0.1 * s, 0.1 * s);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    });
  }
  /* ---------- Grazing & Walking Cows in the Meadow ---------- */
  drawCows() {
    const { ctx, w, h, hz, sc, t } = this;
    // Sort by y so closer cows overlap farther ones naturally (গোয়ালে থাকা গরু আঁকা হয় না)
    const sorted = sortByY(this.cows, this._sortBufs.cows);

    sorted.forEach((c) => {
      const cx = c.x * w;
      const cy = hz + (h - hz) * c.y;
      const s = c.s * sc * 0.95;
      const moving =
        c.state === "walk" || c.state === "enter" || c.state === "leave";
      const hd = clamp(c.headDown); // 0 = head up, 1 = grazing
      const bodyBob = moving ? Math.abs(Math.sin(c.walkP)) * 0.9 * s : 0;
      const tailWag = Math.sin(t * 2.8 + c.id * 2.1) * 0.3;
      const GY = 18; // ground level in the raised body frame (the body sits 4 units above the shadow)

      ctx.save();
      ctx.translate(cx, cy - bodyBob);
      ctx.scale(c.dir, 1);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      // Soft ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.17)";
      ell(ctx, 1 * s, 14 * s + bodyBob, 21 * s, 3.8 * s);
      ctx.fill();
      ctx.translate(0, -4 * s); // legs get their full length below the belly

      // ---- legs: two joints each (knee / hock), a real four-beat walk ----
      const legIK = (hx, hy, fx, fy, U, Lw, bend) => {
        const dx = fx - hx,
          dy = fy - hy,
          d = Math.hypot(dx, dy) || 0.001,
          dd = Math.min(d, U + Lw - 0.05),
          ux = dx / d,
          uy = dy / d,
          a = (U * U - Lw * Lw + dd * dd) / (2 * dd),
          hh = Math.sqrt(Math.max(0, U * U - a * a));
        let px = -uy,
          py = ux;
        if (px * bend < 0) {
          px = -px;
          py = -py;
        }
        return {
          kx: hx + ux * a + px * hh,
          ky: hy + uy * a + py * hh,
          fx: hx + ux * dd,
          fy: hy + uy * dd,
        };
      };
      const legShade = c.isSpotted ? "#4a4038" : c.coat;
      const leg = (hx, hy, ph, hind, far) => {
        const sw = moving ? Math.sin(c.walkP + ph) : 0,
          lift = moving ? Math.max(0, Math.cos(c.walkP + ph)) : 0;
        const stag =
          !moving && c.state === "graze" && !hind ? (far ? -1.4 : 1.2) : 0;
        const J = legIK(
          hx,
          hy,
          hx + sw * 4.2 + stag + (hind ? -0.8 : 0),
          GY - lift * 4.2,
          hind ? 8.2 : 7.7,
          hind ? 7.4 : 7.4,
          hind ? -1 : 1,
        );
        ctx.strokeStyle = c.coat;
        ctx.lineWidth = (hind ? 3.5 : 2.9) * s;
        ctx.beginPath();
        ctx.moveTo(hx * s, hy * s);
        ctx.lineTo(J.kx * s, J.ky * s);
        ctx.stroke();
        ctx.lineWidth = 1.8 * s;
        ctx.beginPath();
        ctx.lineTo(J.kx * s, J.ky * s);
        ctx.lineTo(J.fx * s, (J.fy - 0.8) * s);
        ctx.stroke();
        if (far) {
          ctx.strokeStyle = "rgba(0,0,0,0.26)";
          ctx.lineWidth = (hind ? 3.5 : 2.9) * s;
          ctx.beginPath();
          ctx.moveTo(hx * s, hy * s);
          ctx.lineTo(J.kx * s, J.ky * s);
          ctx.stroke();
          ctx.lineWidth = 1.8 * s;
          ctx.beginPath();
          ctx.moveTo(J.kx * s, J.ky * s);
          ctx.lineTo(J.fx * s, (J.fy - 0.8) * s);
          ctx.stroke();
        }
        // hoof
        ctx.fillStyle = "#2b221c";
        ell(ctx, (J.fx + 0.5) * s, (J.fy - 0.5) * s, 1.7 * s, 1.15 * s);
        ctx.fill();
      };
      // far side first (darker), near side after the body
      leg(-9, 2.5, Math.PI, true, true); // far hind
      leg(8, 3, Math.PI * 1.5, false, true); // far front

      // ---- tail ----
      ctx.save();
      ctx.translate(-15.2 * s, -6.2 * s);
      ctx.rotate(tailWag * 0.7);
      ctx.strokeStyle = c.coat;
      ctx.lineWidth = 1.7 * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-3.6 * s, 4 * s, -2.4 * s, 13 * s);
      ctx.stroke();
      ctx.fillStyle = "#33291f";
      ell(ctx, -2.4 * s, 14.2 * s, 1.5 * s, 2.9 * s, 0.05);
      ctx.fill();
      ctx.restore();

      // ---- body: barrel with the desi shoulder hump (কুঁজ), hip bones and a sagging belly ----
      const body = () => {
        ctx.beginPath();
        ctx.moveTo(-16 * s, -4.5 * s);
        ctx.bezierCurveTo(-16 * s, -9 * s, -9 * s, -9.6 * s, -2 * s, -8.6 * s);
        ctx.bezierCurveTo(2 * s, -8.2 * s, 5 * s, -10.8 * s, 9 * s, -11.2 * s);
        ctx.bezierCurveTo(
          12.5 * s,
          -11.6 * s,
          15.5 * s,
          -7 * s,
          15.8 * s,
          -3 * s,
        );
        ctx.bezierCurveTo(16.2 * s, 1 * s, 14.5 * s, 6 * s, 10 * s, 8 * s);
        ctx.bezierCurveTo(4 * s, 9.8 * s, -6 * s, 9.2 * s, -11 * s, 7 * s);
        ctx.bezierCurveTo(-15 * s, 5 * s, -17 * s, 0 * s, -16 * s, -4.5 * s);
        ctx.closePath();
      };
      ctx.fillStyle = c.coat;
      body();
      ctx.fill();
      ctx.save();
      body();
      ctx.clip();
      // soft shading: darker belly, lighter back
      ctx.fillStyle = "rgba(0,0,0,0.13)";
      ell(ctx, 0, 8 * s, 19 * s, 5 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.10)";
      ell(ctx, -2 * s, -9 * s, 15 * s, 3.2 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.12)"; // hip bone
      ell(ctx, -11.5 * s, -6.2 * s, 2.4 * s, 1.6 * s, 0.2);
      ctx.fill();
      // patches of a spotted cow stay inside the body
      if (c.isSpotted) {
        ctx.fillStyle = c.spot;
        ell(ctx, -5 * s, -3 * s, 6 * s, 4.4 * s, 0.35);
        ctx.fill();
        ell(ctx, 6 * s, 1.8 * s, 4.2 * s, 3.2 * s, -0.25);
        ctx.fill();
        ell(ctx, -12.5 * s, 1.5 * s, 3 * s, 3.8 * s, 0.1);
        ctx.fill();
        ell(ctx, 10 * s, -8 * s, 3.2 * s, 2.4 * s, 0.2);
        ctx.fill();
      }
      ctx.restore();

      // near legs
      leg(-12, 2.5, 0, true, false); // near hind
      leg(11, 3, Math.PI * 0.5, false, false); // near front

      // ---- neck (with dewlap) + head: lowers smoothly to graze ----
      const chew =
        c.state === "graze" ? Math.sin(t * 7 + c.id) * 0.035 * hd : 0;
      const neckRot =
        lerp(0.02, 1.0, hd) +
        (c.state === "graze" ? Math.sin(t * 1.3 + c.id) * 0.02 : 0);
      const headRel = lerp(0.72, 0.5, hd) + chew;
      const NL = 10.5; // neck length
      ctx.save();
      ctx.translate(12 * s, -4 * s);
      ctx.rotate(neckRot);
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-4 * s, -4.6 * s);
      ctx.quadraticCurveTo(2 * s, -5 * s, NL * s, -3.2 * s);
      ctx.lineTo((NL + 0.5) * s, 3.2 * s);
      ctx.quadraticCurveTo(5 * s, 8.6 * s, -3.5 * s, 11 * s); // dewlap (গলকম্বল)
      ctx.lineTo(-6 * s, 4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.10)";
      ctx.beginPath();
      ctx.moveTo(NL * s * 0.2, 4.6 * s);
      ctx.quadraticCurveTo(5 * s, 8.4 * s, -3.5 * s, 11 * s);
      ctx.lineTo(-1 * s, 5 * s);
      ctx.closePath();
      ctx.fill();

      // head
      ctx.translate(NL * s, -0.2 * s);
      ctx.rotate(headRel);
      ctx.scale(0.78, 0.98); // shorter, deeper face
      // horn (curved, behind the ear)
      ctx.strokeStyle = "#e9e1cb";
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(1.6 * s, -3.4 * s);
      ctx.quadraticCurveTo(0.2 * s, -7.6 * s, 3.4 * s, -9.2 * s);
      ctx.stroke();
      ctx.strokeStyle = "#b9ae93";
      ctx.lineWidth = 0.6 * s;
      ctx.beginPath();
      ctx.moveTo(2.4 * s, -8.2 * s);
      ctx.lineTo(3.4 * s, -9.2 * s);
      ctx.stroke();
      // skull + long face
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-2 * s, -3.4 * s);
      ctx.quadraticCurveTo(4 * s, -4.4 * s, 9 * s, -2.6 * s);
      ctx.lineTo(12.4 * s, -1.4 * s);
      ctx.quadraticCurveTo(14 * s, 0.4 * s, 12.8 * s, 2.5 * s);
      ctx.quadraticCurveTo(7 * s, 3.8 * s, 2 * s, 3.9 * s);
      ctx.quadraticCurveTo(-2.5 * s, 3.6 * s, -2 * s, -3.4 * s);
      ctx.closePath();
      ctx.fill();
      if (c.isSpotted) {
        ctx.fillStyle = c.spot;
        ell(ctx, 3.2 * s, -1.2 * s, 3.4 * s, 2.3 * s, 0.2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(0,0,0,0.08)"; // jaw shade
      ell(ctx, 4 * s, 3 * s, 5.2 * s, 1 * s, 0.05);
      ctx.fill();
      // pale muzzle, nostril, mouth
      ctx.fillStyle = "#efd2c2";
      ell(ctx, 11.8 * s, 0.7 * s, 2.7 * s, 2.5 * s, 0.35);
      ctx.fill();
      ctx.fillStyle = "#6b4a3d";
      ell(ctx, 12.9 * s, -0.4 * s, 0.7 * s, 0.5 * s, 0.4);
      ctx.fill();
      ctx.strokeStyle = "rgba(60,36,28,0.6)";
      ctx.lineWidth = 0.6 * s;
      ctx.beginPath();
      ctx.moveTo(9.4 * s, 2.3 * s);
      ctx.lineTo(12.6 * s, 2 * s);
      ctx.stroke();
      // eye
      ctx.fillStyle = "#1c1816";
      ell(ctx, 4.2 * s, -1 * s, 1 * s, 0.85 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ell(ctx, 4.5 * s, -1.3 * s, 0.3 * s, 0.3 * s);
      ctx.fill();
      // drooping ear that flicks now and then
      const flick =
        Math.sin(t * 2.2 + c.id * 3) > 0.93 ? Math.sin(t * 40) * 0.18 : 0;
      ctx.save();
      ctx.translate(-0.4 * s, -2.8 * s);
      ctx.rotate(-0.25 + flick);
      ctx.fillStyle = c.coat;
      ell(ctx, -2.6 * s, 0, 3.4 * s, 1.5 * s);
      ctx.fill();
      ctx.fillStyle = "#e3b7a4";
      ell(ctx, -2.4 * s, 0.1 * s, 2.2 * s, 0.7 * s);
      ctx.fill();
      ctx.restore();
      // the muzzle position in body coordinates (for the grass in its mouth)
      const ta = neckRot + headRel,
        mx = 12 + NL * Math.cos(neckRot) + 10 * Math.cos(ta),
        my = -4 + NL * Math.sin(neckRot) - 0.2 + 10 * Math.sin(ta);
      ctx.restore();

      // Little tuft of grass in the mouth while grazing
      if (hd > 0.75) {
        const gx = mx,
          gy = Math.min(my + 0.6, GY + 0.4);
        ctx.strokeStyle = hsl(118 - this.wilt * 40, 50, 32);
        ctx.lineWidth = 1.2 * s;
        ctx.beginPath();
        ctx.moveTo((gx - 2) * s, gy * s);
        ctx.lineTo((gx - 3.6) * s, (gy - 3.6) * s);
        ctx.moveTo(gx * s, gy * s);
        ctx.lineTo((gx + 0.8) * s, (gy - 4.4) * s);
        ctx.moveTo((gx + 2) * s, gy * s);
        ctx.lineTo((gx + 3.6) * s, (gy - 3.2) * s);
        ctx.stroke();
      }

      ctx.restore();
    });
  }

  /* ---------- রাতের মাঠে শেয়াল (fox) ও গন্ধগোকুল (civet) ---------- */
  drawNightAnimals() {
    const { ctx, w, h, hz, sc } = this;
    const list = sortByY(this.nocturnals, this._sortBufs.night);
    list.forEach((a) => {
      const cx = a.x * w,
        cy = hz + (h - hz) * a.y,
        s = a.s * sc * 0.95;
      const moving =
        a.state === "walk" || a.state === "enter" || a.state === "leave";
      const swing = moving
        ? Math.sin(a.walkP) * (a.kind === "fox" ? 0.5 : 0.42)
        : 0;
      const bob = moving ? Math.abs(Math.sin(a.walkP)) * 1.1 * s : 0;
      ctx.save();
      ctx.translate(cx, cy - bob);
      ctx.scale(a.face, 1);
      const eye =
        a.kind === "fox"
          ? this.drawFox(a, s, swing, bob, moving)
          : this.drawCivet(a, s, swing, bob, moving);
      ctx.restore();
      // চোখের জ্বলজ্বলে আভা পরে drawGlow-তে আঁকা হবে
      this.eyeGlows.push({
        x: cx + a.face * eye[0],
        y: cy - bob + eye[1],
        r: s,
        a: Math.abs(a.face),
        c: a.kind === "fox" ? "255,214,110" : "190,255,170",
      });
    });
  }
  /** শেয়াল। ডানমুখী অবস্থায় আঁকা; চোখের অবস্থান (শরীরের স্থানাঙ্কে) ফেরত দেয়। */
  drawFox(a, s, swing, bob, moving) {
    const { ctx, t } = this,
      c = a.coat;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ell(ctx, 0, 12.2 * s + bob, 14 * s, 3.2 * s);
    ctx.fill();
    // পা: উরু থেকে সরু হয়ে নামে, নিচে কালো "মোজা" ও থাবা
    const leg = (lx, ang, far) => {
      ctx.save();
      ctx.translate(lx * s, 2.6 * s);
      ctx.rotate(ang);
      const poly = (y0, y1, w0, w1) => {
        ctx.beginPath();
        ctx.moveTo(-w0 * s, y0 * s);
        ctx.lineTo(w0 * s, y0 * s);
        ctx.lineTo(w1 * s, y1 * s);
        ctx.lineTo(-w1 * s, y1 * s);
        ctx.closePath();
      };
      ctx.fillStyle = c;
      poly(0, 8.4, 1.5, 0.75);
      ctx.fill();
      ctx.fillStyle = "#1c120c";
      poly(5.8, 8.8, 0.85, 0.75);
      ctx.fill();
      ell(ctx, 0.4 * s, 9.0 * s, 1.5 * s, 0.8 * s);
      ctx.fill();
      if (far) {
        ctx.fillStyle = "rgba(0,0,0,.3)";
        poly(0, 8.4, 1.5, 0.75);
        ctx.fill();
      }
      ctx.restore();
    };
    leg(-8, -swing, true);
    leg(8.5, swing, true);
    // ঝাঁকড়া লেজ, ডগা সাদা
    const wag =
      Math.sin(t * 2.3 + a.id * 1.7) * 0.1 +
      (moving ? Math.sin(a.walkP * 0.5) * 0.07 : 0);
    ctx.save();
    ctx.translate(-10.2 * s, -1.0 * s);
    ctx.rotate(-0.25 + wag);
    const tail = () => {
      ctx.beginPath();
      ctx.moveTo(1 * s, -2.2 * s);
      ctx.bezierCurveTo(-5 * s, -6.2 * s, -14 * s, -5.6 * s, -19 * s, -1.2 * s);
      ctx.bezierCurveTo(-14 * s, 4.6 * s, -5 * s, 4.4 * s, 1 * s, 2.4 * s);
      ctx.closePath();
    };
    ctx.fillStyle = c;
    tail();
    ctx.fill();
    ctx.save();
    tail();
    ctx.clip();
    ctx.fillStyle = "rgba(60,25,8,.22)"; // নিচের দিক গাঢ়
    ell(ctx, -8 * s, 3.2 * s, 12 * s, 2.6 * s);
    ctx.fill();
    ctx.fillStyle = a.tip; // সাদা ডগা
    ell(ctx, -19.4 * s, -1.2 * s, 4.6 * s, 5 * s);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(255,225,190,.16)"; // লোমের টান
    ctx.lineWidth = Math.max(0.6, 0.5 * s);
    ctx.beginPath();
    ctx.moveTo(-1 * s, -0.4 * s);
    ctx.quadraticCurveTo(-9 * s, -2.4 * s, -16 * s, -1 * s);
    ctx.moveTo(-1 * s, 1 * s);
    ctx.quadraticCurveTo(-9 * s, 1.4 * s, -15 * s, 0.4 * s);
    ctx.stroke();
    ctx.restore();
    // শরীর: গভীর বুক, ওঠানো পেট, ঢালু পিঠ
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(-11.5 * s, -0.5 * s);
    ctx.bezierCurveTo(-10 * s, -5.2 * s, -2 * s, -5.6 * s, 4 * s, -5.0 * s);
    ctx.bezierCurveTo(8.5 * s, -4.8 * s, 11.2 * s, -2.5 * s, 11 * s, 0.8 * s);
    ctx.bezierCurveTo(10.5 * s, 3.8 * s, 7 * s, 5.2 * s, 3 * s, 4.4 * s);
    ctx.bezierCurveTo(-1 * s, 3.0 * s, -5.5 * s, 2.8 * s, -8.5 * s, 4.2 * s);
    ctx.bezierCurveTo(-11.5 * s, 5 * s, -12.6 * s, 2 * s, -11.5 * s, -0.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(60,25,8,.12)"; // উরুর গোল
    ell(ctx, -7.5 * s, 1.2 * s, 4.3 * s, 3.6 * s);
    ctx.fill();
    ctx.fillStyle = a.belly; // বুকের সাদা অংশ
    ell(ctx, 8.2 * s, 2.4 * s, 3.2 * s, 2.2 * s);
    ctx.fill();
    ell(ctx, 2 * s, 3.9 * s, 7 * s, 1.1 * s);
    ctx.fill();
    ctx.strokeStyle = "rgba(60,25,8,.35)"; // পিঠের গাঢ় রেখা
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(-9 * s, -3.8 * s);
    ctx.quadraticCurveTo(-2 * s, -5.2 * s, 5 * s, -4.6 * s);
    ctx.stroke();
    leg(-9.5, swing, false);
    leg(7.5, -swing, false);
    // মাথা (তোলে/নামায়)
    ctx.save();
    ctx.translate(10 * s, (-2.5 + a.drop) * s);
    ctx.rotate(a.head);
    const tw =
      Math.sin(t * 3.1 + a.id * 2.2) * 0.05 * (a.state === "look" ? 2.6 : 1); // কান নড়ে
    const ear = (ox, oy, rot, col) => {
      ctx.save();
      ctx.translate(ox * s, oy * s);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-0.7 * s, -5 * s, 0.2 * s, -8.4 * s);
      ctx.quadraticCurveTo(2.8 * s, -6 * s, 4.4 * s, 0.4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#e8cfae";
      ctx.beginPath();
      ctx.moveTo(0.9 * s, -0.4 * s);
      ctx.quadraticCurveTo(0.5 * s, -4 * s, 0.9 * s, -6.2 * s);
      ctx.quadraticCurveTo(2.4 * s, -4.4 * s, 3.2 * s, -0.4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    ear(3.6, -4.2, -tw, "#7d3a17"); // দূরের কান
    ctx.fillStyle = c;
    ell(ctx, -1 * s, 1.2 * s, 6 * s, 4.4 * s, -0.4); // গলা
    ctx.fill();
    ctx.beginPath(); // খুলি ও লম্বা মুখ
    ctx.moveTo(-2 * s, -3.2 * s);
    ctx.bezierCurveTo(2 * s, -6.3 * s, 7 * s, -4.4 * s, 8.2 * s, -2.6 * s);
    ctx.bezierCurveTo(
      10.5 * s,
      -2.3 * s,
      12.5 * s,
      -1.6 * s,
      13.8 * s,
      -1.0 * s,
    );
    ctx.bezierCurveTo(13.8 * s, 0.2 * s, 12 * s, 1.3 * s, 9.5 * s, 1.7 * s);
    ctx.bezierCurveTo(6 * s, 3.0 * s, 1.5 * s, 4.6 * s, -2.6 * s, 3.4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = a.belly; // সাদা চোয়াল ও গাল
    ctx.beginPath();
    ctx.moveTo(3 * s, 1.5 * s);
    ctx.quadraticCurveTo(5 * s, -0.6 * s, 9 * s, -0.5 * s);
    ctx.quadraticCurveTo(12.6 * s, -0.4 * s, 13.3 * s, 0.3 * s);
    ctx.quadraticCurveTo(11.5 * s, 1.6 * s, 9 * s, 1.8 * s);
    ctx.quadraticCurveTo(5.5 * s, 3.6 * s, 2.2 * s, 3.9 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(25,12,6,.5)"; // চোখ থেকে নাক পর্যন্ত কালচে টান
    ctx.lineWidth = 0.8 * s;
    ctx.beginPath();
    ctx.moveTo(6.8 * s, -2.2 * s);
    ctx.quadraticCurveTo(10 * s, -1.1 * s, 12.8 * s, -1.1 * s);
    ctx.stroke();
    ctx.strokeStyle = "rgba(25,12,6,.6)"; // মুখের রেখা
    ctx.lineWidth = 0.6 * s;
    ctx.beginPath();
    ctx.moveTo(13 * s, 0.1 * s);
    ctx.lineTo(9.8 * s, 0.9 * s);
    ctx.stroke();
    ctx.fillStyle = "#17100c";
    ell(ctx, 13.7 * s, -1.0 * s, 1.15 * s, 0.95 * s); // নাক
    ctx.fill();
    ctx.fillStyle = "rgba(20,10,5,.6)"; // গোঁফের ফোঁটা
    [
      [11.4, -0.4],
      [10.6, 0.2],
      [11.9, 0.3],
    ].forEach(([px, py]) => {
      ell(ctx, px * s, py * s, 0.18 * s, 0.18 * s);
      ctx.fill();
    });
    ear(0.4, -4.4, tw, c); // কাছের কান
    ctx.fillStyle = "#120c08";
    ell(ctx, 6.1 * s, -2.6 * s, 1.05 * s, 0.7 * s, 0.3); // চোখ
    ctx.fill();
    ctx.fillStyle = "rgba(255,230,160,.8)";
    ell(ctx, 6.4 * s, -2.8 * s, 0.22 * s, 0.2 * s);
    ctx.fill();
    ctx.restore();
    const th = a.head,
      ex = 6.1,
      ey = -2.6;
    return [
      (10 + ex * Math.cos(th) - ey * Math.sin(th)) * s,
      (-2.5 + a.drop + ex * Math.sin(th) + ey * Math.cos(th)) * s,
    ];
  }
  /** গন্ধগোকুল: লম্বাটে নিচু শরীর, পিঠে কালো কেশর, ফোঁটা, গলায় ডোরা, সাদা-কালো বলয়ের লেজ, মুখে কালো মাস্ক। */
  drawCivet(a, s, swing, bob, moving) {
    const { ctx, t } = this,
      c = a.coat;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ell(ctx, 0, 9.4 * s + bob, 15 * s, 2.8 * s);
    ctx.fill();
    const leg = (lx, ang, far) => {
      ctx.save();
      ctx.translate(lx * s, 2.4 * s);
      ctx.rotate(ang);
      ctx.fillStyle = far ? "#14110e" : "#1f1a17";
      ctx.beginPath();
      ctx.moveTo(-1.3 * s, 0);
      ctx.lineTo(1.3 * s, 0);
      ctx.lineTo(0.95 * s, 6 * s);
      ctx.lineTo(-0.95 * s, 6 * s);
      ctx.closePath();
      ctx.fill();
      ell(ctx, 0.3 * s, 6.2 * s, 1.5 * s, 0.75 * s);
      ctx.fill();
      ctx.restore();
    };
    leg(-9, -swing, true);
    leg(9, swing, true);
    // সাদা-কালো বলয় আঁকা লম্বা লেজ
    const sway =
      Math.sin(t * 1.8 + a.id * 2) * 2.2 * s +
      (moving ? Math.sin(a.walkP * 0.5) * 1.2 * s : 0);
    const tailPt = (u) => [
      2 * (1 - u) * u * (-10 * s) + u * u * (-23 * s),
      2 * (1 - u) * u * (-4 * s + sway) + u * u * (1.5 * s + sway * 0.7),
    ];
    ctx.save();
    ctx.translate(-12 * s, -1 * s);
    const NT = 14;
    ctx.lineCap = "butt";
    for (let i = 0; i < NT; i++) {
      const p0 = tailPt(i / NT),
        p1 = tailPt((i + 1) / NT);
      ctx.strokeStyle = i % 2 === 0 && i < NT - 3 ? "#d9d2c1" : "#2d2723";
      ctx.lineWidth = lerp(4.4, 2.6, i / NT) * s;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
    }
    const pe = tailPt(1);
    ctx.fillStyle = "#2d2723";
    ell(ctx, pe[0], pe[1], 1.4 * s, 1.4 * s);
    ctx.fill();
    ctx.restore();
    ctx.lineCap = "round";
    // শরীর
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(-12.5 * s, 0.2 * s);
    ctx.bezierCurveTo(-12 * s, -4.2 * s, -5 * s, -5 * s, 1 * s, -4.9 * s);
    ctx.bezierCurveTo(6 * s, -4.8 * s, 11 * s, -3.6 * s, 12.6 * s, -0.8 * s);
    ctx.bezierCurveTo(12.8 * s, 2.6 * s, 8 * s, 4.4 * s, 2 * s, 4.5 * s);
    ctx.bezierCurveTo(-5 * s, 4.6 * s, -11.8 * s, 4.2 * s, -12.5 * s, 0.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(230,222,205,.28)"; // হালকা পেট
    ell(ctx, 0.5 * s, 3.5 * s, 9 * s, 1.0 * s);
    ctx.fill();
    ctx.strokeStyle = "rgba(48,40,34,.85)"; // পিঠের গাঢ় ডোরা
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(-11 * s, -3.0 * s);
    ctx.quadraticCurveTo(0, -5.2 * s, 11 * s, -3.0 * s);
    ctx.stroke();
    ctx.fillStyle = "#2b251f"; // খাড়া কালো কেশর
    for (let i = 0; i < 11; i++) {
      const px = -10 + i * 2,
        py = -4.7 + 0.014 * px * px;
      ctx.beginPath();
      ctx.moveTo((px - 0.9) * s, py * s);
      ctx.lineTo((px + 0.2) * s, (py - 1.7) * s);
      ctx.lineTo((px + 1.1) * s, py * s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#463e35"; // ফোঁটা
    [
      [-9, -1.2],
      [-6.5, 0.2],
      [-4, -1.6],
      [-1.5, 0.4],
      [1, -1.5],
      [3.5, 0.6],
      [6, -1.2],
      [8.5, 0.2],
      [-8, 2],
      [-3, 2.4],
      [2, 2.5],
      [7, 2],
    ].forEach(([x, y], i) => {
      ell(ctx, x * s, y * s, (0.95 + (i % 3) * 0.1) * s, 0.9 * s);
      ctx.fill();
    });
    ctx.strokeStyle = "rgba(34,28,24,.8)"; // গলার কালো ডোরা
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(8 * s, -3.6 * s);
    ctx.quadraticCurveTo(9.2 * s, -1.4 * s, 8.6 * s, 1.2 * s);
    ctx.moveTo(10.2 * s, -3.2 * s);
    ctx.quadraticCurveTo(11.2 * s, -1.2 * s, 10.8 * s, 0.6 * s);
    ctx.stroke();
    leg(-10.5, swing, false);
    leg(10, -swing, false);
    // মাথা
    ctx.save();
    ctx.translate(11.5 * s, (-1.2 + a.drop) * s);
    ctx.rotate(a.head);
    ctx.fillStyle = c;
    ell(ctx, -1 * s, 0.8 * s, 5.5 * s, 3.6 * s, -0.3); // গলা
    ctx.fill();
    ctx.strokeStyle = "rgba(34,28,24,.8)";
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    ctx.moveTo(-3.2 * s, -2.2 * s);
    ctx.quadraticCurveTo(-2.4 * s, 0.4 * s, -3.0 * s, 2.8 * s);
    ctx.moveTo(-0.6 * s, -2.6 * s);
    ctx.quadraticCurveTo(0.2 * s, 0.2 * s, -0.4 * s, 2.9 * s);
    ctx.stroke();
    ctx.fillStyle = c;
    ell(ctx, 3 * s, -0.8 * s, 4.8 * s, 3.4 * s); // খুলি
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(5 * s, -2.9 * s);
    ctx.lineTo(12 * s, -0.3 * s);
    ctx.lineTo(5.5 * s, 1.8 * s);
    ctx.closePath();
    ctx.fill(); // সরু মুখ
    ctx.fillStyle = "#d9d1c0"; // ফ্যাকাশে নাক-মুখ
    ell(ctx, 8.8 * s, 0.4 * s, 3.2 * s, 1.3 * s, 0.14);
    ctx.fill();
    ctx.fillStyle = "#2a2420";
    ell(ctx, 5.2 * s, -1.2 * s, 3.4 * s, 1.7 * s, 0.12); // কালো মাস্ক
    ctx.fill();
    ctx.fillStyle = "#eee8da";
    ell(ctx, 3.1 * s, -3.0 * s, 1.8 * s, 0.8 * s, 0.1); // কপালের সাদা দাগ
    ctx.fill();
    ell(ctx, 4.4 * s, 1.0 * s, 2.2 * s, 0.8 * s, 0.1); // গালের সাদা দাগ
    ctx.fill();
    ell(ctx, 5.4 * s, -2.7 * s, 1.1 * s, 0.7 * s, 0.3); // ভুরু
    ctx.fill();
    ctx.fillStyle = "#17120f";
    ell(ctx, 11.9 * s, -0.4 * s, 1 * s, 0.9 * s); // নাক
    ctx.fill();
    ctx.strokeStyle = "rgba(235,230,215,.55)"; // গোঁফ
    ctx.lineWidth = Math.max(0.5, 0.35 * s);
    ctx.beginPath();
    [
      [12.4, -1.6],
      [12.9, 0.2],
      [12.3, 2.0],
    ].forEach(([px, py]) => {
      ctx.moveTo(10 * s, 0.1 * s);
      ctx.lineTo(px * s, py * s);
    });
    ctx.stroke();
    ctx.fillStyle = "#4a4238"; // গোল কান
    ell(ctx, 1.3 * s, -3.6 * s, 1.5 * s, 1.9 * s, -0.2);
    ctx.fill();
    ell(ctx, 3.4 * s, -3.9 * s, 1.4 * s, 1.8 * s, 0.1);
    ctx.fill();
    ctx.fillStyle = "#cbbfa8";
    ell(ctx, 3.4 * s, -3.7 * s, 0.7 * s, 1.0 * s, 0.1);
    ctx.fill();
    ctx.fillStyle = "#f2efcf"; // চোখ
    ell(ctx, 5.7 * s, -1.4 * s, 0.75 * s, 0.6 * s);
    ctx.fill();
    ctx.fillStyle = "#1a1512";
    ell(ctx, 5.85 * s, -1.4 * s, 0.3 * s, 0.5 * s);
    ctx.fill();
    ctx.restore();
    const th = a.head,
      ex = 5.7,
      ey = -1.4;
    return [
      (11.5 + ex * Math.cos(th) - ey * Math.sin(th)) * s,
      (-1.2 + a.drop + ex * Math.sin(th) + ey * Math.cos(th)) * s,
    ];
  }

  /* ---------- Knowledge Tree ---------- */
  drawTree() {
    const { ctx, w, h, sc } = this,
      g = this.g;
    const bx = w * 0.5,
      by = this.hz + (h - this.hz) * 0.33;
    // ধাপ ১-ঘ: অবজেক্ট পুনর্ব্যবহার — প্রতি ফ্রেমে নতুন {x,y} বা {x0,…} বানানো হয় না
    this.base.x = bx;
    this.base.y = by;
    this.tips.length = 0;
    this.fruitPts.length = 0;
    // ফ্রেমের মূল ট্রান্সফরম একবার ধরা — পাতায় save/restore না করে সরাসরি সেট করা হবে
    const tm = ctx.getTransform();
    const T = this.baseT;
    T.a = tm.a;
    T.b = tm.b;
    T.c = tm.c;
    T.d = tm.d;
    T.e = tm.e;
    T.f = tm.f;
    this._c.x0 = 1e9;
    this._c.x1 = -1e9;
    this._c.y0 = 1e9;
    this._c.y1 = -1e9;
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ell(ctx, bx, by + 2, (30 + g * 60) * sc, (8 + g * 10) * sc);
    ctx.fill();
    for (let d = 0; d < this.branchSegs.length; d++)
      this.branchSegs[d].length = 0;
    this.branch(bx, by, h * 0.5 * 0.31, (hash(1) - 0.5) * 0.08, 0, 0);
    // ধাপ ১.৬: ডাল এখন গভীরতা অনুযায়ী একসাথে — আগে d=0 (গাঢ়) তারপর গাঢ়→হালকা,
    // ঠিক আগের পেইন্ট-ক্রম, তাই দৃশ্য হুবহু একই; শুধু stroke() কল কমে।
    ctx.lineCap = "round";
    for (let d = 0; d < this.branchSegs.length; d++) {
      const seg = this.branchSegs[d];
      if (!seg.length) continue;
      ctx.strokeStyle = hsl(28, 35 - this.wilt * 10, 24 + d * 2);
      ctx.lineWidth = Math.max(
        1,
        11 * sc * (0.45 + this.g * 0.75) * Math.pow(0.66, d),
      );
      ctx.beginPath();
      for (let i = 0; i < seg.length; i += 4) {
        ctx.moveTo(seg[i], seg[i + 1]);
        ctx.lineTo(seg[i + 2], seg[i + 3]);
      }
      ctx.stroke();
    }
    // fruits (good deeds): each one hangs from a twig on its own stalk
    const nF = Math.min(Math.round(this.fruitN), 70),
      fsz = SCENE.fruitSize;
    for (let i = 0; i < nF && this.tips.length; i++) {
      const tip = this.tips[(i * 5 + 3) % this.tips.length],
        u = 0.45 + 0.5 * hash(i, 74),
        px = lerp(tip.x0, tip.x, u),
        py = lerp(tip.y0, tip.y, u),
        th = Math.sin(this.t * 1.2 + i) * 0.07,
        r = (4.4 + hash(i, 73) * 1.5) * sc * fsz * clamp(g * 1.6, 0.55, 1),
        ls = r * (0.5 + 0.3 * hash(i, 75)),
        kind = i % 3,
        dist = ls + r * (kind === 1 ? 1.15 : 0.95),
        fx = px + Math.sin(th) * dist,
        fy = py + Math.cos(th) * dist;
      // stalk
      ctx.strokeStyle = "#5b4426";
      ctx.lineWidth = Math.max(1, 0.9 * sc);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(
        px + Math.sin(th) * ls * 0.4 + r * 0.15,
        py + ls * 0.55,
        fx - Math.sin(th) * r * 0.9,
        fy - Math.cos(th) * r * 0.95,
      );
      ctx.stroke();
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(th);
      // ধাপ ১.৬: ফলের গোটা শরীর (গ্র্যাডিয়েন্ট, ডিম্পল, ছোঁয়া, ক্যালার, হাইলাইট)
      // একবার আঁকে স্প্রাইট — প্রতি ফ্রেমে ~৭০টি পাথ আঁকা বন্ধ। রঙ/আকার/বিবরণ হুবহু আগেরমতো।
      // দোল ও ঘোর অক্ষত, কারণ স্প্রাইটটি এখানে translate+rotate করেই টানা হয়।
      const spr = this.fruitSprite(kind, i, r);
      ctx.drawImage(spr.canvas, -spr.w / 2, -spr.h / 2, spr.w, spr.h);
      ctx.restore();
      // a small leaf at the stalk
      ctx.save();
      ctx.translate(px + Math.sin(th) * ls * 0.5, py + ls * 0.45);
      ctx.rotate(0.9);
      ctx.fillStyle = hsl(112, 50, 32);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(r * 0.3, -r * 0.35, r * 0.8, -r * 0.25, r * 0.95, 0);
      ctx.bezierCurveTo(r * 0.8, r * 0.25, r * 0.3, r * 0.35, 0, 0);
      ctx.fill();
      ctx.restore();
      const fp =
        this._fruitPool[this.fruitPts.length] ||
        (this._fruitPool[this.fruitPts.length] = {});
      fp.x = fx;
      fp.y = fy;
      fp.r = r;
      this.fruitPts.push(fp);
    }
    const c = this._c;
    // ধাপ ১-ঘ: নতুন অবজেক্ট না বানিয়ে আগেরটাতেই লেখা (আগের আচরণ হুবহু — শর্ত না হলে আগের মান থাকে)
    if (c.x0 < 1e8) {
      const cr = this.crown;
      cr.x0 = c.x0;
      cr.x1 = c.x1;
      cr.y0 = c.y0;
      cr.y1 = c.y1;
      cr.ok = true;
    }
  }
  /** ধাপ ১.৬: ফলের শরীর একবার আঁকে স্প্রাইট হিসেবে সংরক্ষণ।
   *  কোডটি আগের drawTree-এর হুবহু অংশ — শুধু ক্যানভাসটি স্প্রাইট, কেন্দ্রে অবস্থান। */
  fruitSprite(kind, i, r) {
    const dpr = this.dpr || 1;
    // কেন্দ্র থেকে ১.৫r চারদিকে জায়গা (সব ধরনের ফল + ক্যালার + হাইলাইট ঢাকা);
    // পিক্সেল-নিখুঁত করা হয়েছে যাতে drawImage-এ কোনো স্কেলিং ত্রুটি না আসে।
    const box = Math.ceil(r * 3 * dpr) / dpr;
    const key = `fruit|${kind}|${i}|${quant(r, 0.5)}`;
    return cachedCanvas(
      key,
      box,
      box,
      dpr,
      (c) => {
        c.translate(box / 2, box / 2);
        const ctx = c;
        let gr;
        if (kind === 0) {
          // apple-like red fruit with a dimple and a highlight
          const rq = quant(r, 0.5);
          gr = gradient(ctx, `fruit0|${rq}`, () => {
            const gg = ctx.createRadialGradient(
              -rq * 0.3,
              -rq * 0.35,
              rq * 0.1,
              0,
              0,
              rq * 1.1,
            );
            gg.addColorStop(0, hsl(6, 82, 62));
            gg.addColorStop(1, hsl(358, 70, 36));
            return gg;
          });
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.8);
          ctx.bezierCurveTo(
            r * 0.55,
            -r * 1.12,
            r * 1.15,
            -r * 0.5,
            r * 1,
            r * 0.2,
          );
          ctx.bezierCurveTo(r * 0.85, r * 0.95, r * 0.3, r * 1.05, 0, r * 0.92);
          ctx.bezierCurveTo(
            -r * 0.3,
            r * 1.05,
            -r * 0.85,
            r * 0.95,
            -r * 1,
            r * 0.2,
          );
          ctx.bezierCurveTo(
            -r * 1.15,
            -r * 0.5,
            -r * 0.55,
            -r * 1.12,
            0,
            -r * 0.8,
          );
          ctx.fill();
          ctx.fillStyle = "rgba(60,15,10,.45)";
          ell(ctx, 0, -r * 0.8, r * 0.22, r * 0.12);
          ctx.fill();
        } else if (kind === 1) {
          // mango-like: long teardrop, green shoulder fading to gold
          const rq1 = quant(r, 0.5);
          gr = gradient(ctx, `fruit1|${rq1}`, () => {
            const gg = ctx.createLinearGradient(0, -rq1 * 1.2, 0, rq1 * 1.3);
            gg.addColorStop(0, hsl(92, 52, 42));
            gg.addColorStop(0.35, hsl(48, 92, 56));
            gg.addColorStop(1, hsl(26, 90, 52));
            return gg;
          });
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.1);
          ctx.bezierCurveTo(
            r * 0.95,
            -r * 1.2,
            r * 1,
            r * 0.5,
            r * 0.2,
            r * 1.25,
          );
          ctx.bezierCurveTo(
            -r * 0.5,
            r * 1.35,
            -r * 1.05,
            r * 0.3,
            -r * 0.7,
            -r * 0.6,
          );
          ctx.bezierCurveTo(
            -r * 0.55,
            -r * 1,
            -r * 0.2,
            -r * 1.15,
            0,
            -r * 1.1,
          );
          ctx.fill();
        } else {
          // orange-like citrus with pores and a green calyx
          const rq2 = quant(r, 0.5);
          gr = gradient(ctx, `fruit2|${rq2}`, () => {
            const gg = ctx.createRadialGradient(
              -rq2 * 0.3,
              -rq2 * 0.3,
              rq2 * 0.1,
              0,
              0,
              rq2 * 1.1,
            );
            gg.addColorStop(0, hsl(34, 96, 64));
            gg.addColorStop(1, hsl(22, 90, 42));
            return gg;
          });
          ctx.fillStyle = gr;
          ell(ctx, 0, 0, r, r * 0.96);
          ctx.fill();
          ctx.fillStyle = "rgba(150,70,10,.35)";
          for (let m = 0; m < 6; m++) {
            ell(
              ctx,
              (hash(i, 80 + m) - 0.5) * r * 1.2,
              (hash(i, 90 + m) - 0.3) * r * 1.1,
              r * 0.06,
              r * 0.06,
            );
            ctx.fill();
          }
          ctx.fillStyle = hsl(110, 50, 32);
          for (let m = 0; m < 4; m++) {
            ctx.save();
            ctx.translate(0, -r * 0.92);
            ctx.rotate(-0.9 + m * 0.6);
            ell(ctx, 0, -r * 0.18, r * 0.09, r * 0.24);
            ctx.fill();
            ctx.restore();
          }
        }
        // glossy highlight
        ctx.fillStyle = "rgba(255,255,255,.42)";
        ell(ctx, -r * 0.38, -r * 0.35, r * 0.2, r * 0.3, 0.6);
        ctx.fill();
      },
      this.fruitCache,
    );
  }
  branch(x, y, len, ang, d, id) {
    const lg = clamp(this.g * 8 - d * 1.1, 0, 1);
    if (lg <= 0.001) return false;
    const { ctx, sc } = this;
    const a =
        ang +
        Math.sin(this.t * 0.9 + d * 0.6 + id * 0.37) * 0.011 * (d + 1) * 0.6,
      l = len * lg;
    const x2 = x + Math.sin(a) * l,
      y2 = y - Math.cos(a) * l;
    // ধাপ ১.৬: এখানে আঁকা হয় না — শুধু জ্যামিতি জমা হয় (কোনো স্টাইল বদলানো হয় না),
    // শেষে drawTree গভীরতা অনুযায়ী একসাথে আঁকে। দোল (a) এখনও প্রতি ফ্রেমে হিসাব হয়।
    const seg = this.branchSegs[d];
    seg.push(x, y, x2, y2);
    let kids = false;
    if (d < 6) {
      const nl = len * 0.74 * (0.9 + hash(id, 3) * 0.2),
        sp = 0.38 + hash(id, 4) * 0.3;
      if (
        d === 0 &&
        this.branch(
          x2,
          y2,
          nl * 1.1,
          a + (hash(id, 6) - 0.5) * 0.2,
          1,
          1000 + id,
        )
      )
        kids = true;
      if (this.branch(x2, y2, nl, a - sp, d + 1, id * 2 + 1)) kids = true;
      if (
        this.branch(
          x2,
          y2,
          nl,
          a + sp * (0.8 + hash(id, 5) * 0.4),
          d + 1,
          id * 2 + 2,
        )
      )
        kids = true;
    }
    if (!kids) this.leafCluster(x2, y2, id, lg, x, y, a);
    return true;
  }
  /** ধাপ ১-গ: একটি পাতার পুরো অঙ্কন একবার করে স্প্রাইট হিসেবে সংরক্ষণ।
   *  মেমরি সীমা ৬০০টি পাতা (≈১.৫ MB) — সীমা পূর্ণ হলে পুরনোগুলো ফেলে দেওয়া হয়।
   *  রঙ হুবহু মূল মান (hue/sat/lit) ব্যবহার হয়; শুধু দৈর্ঘ্য ০.৫ px ধাপে কাটা —
   *  সর্বোচ্চ পার্থক্য ০.২৫ px, চোখে অদৃশ্য। স্ক্রিন সাইজ/ডিপিআর বদলালে কী বদলায়। */
  leafSprite(hue, sat, lit, L, wilted, sc) {
    const dpr = this.dpr || 1;
    const Lq = quant(L, 0.5);
    const Wd = Lq * 0.3;
    const pad = 1.2; // স্ট্রোক-পুরুত্ব ও অ্যান্টি-অ্যালিয়াসের জায়গা (CSS px)
    const wDev = Math.max(4, Math.ceil((Lq + pad * 2) * dpr));
    const hDev = Math.max(4, Math.ceil((Wd * 2.3 + pad * 2) * dpr));
    const w = wDev / dpr,
      h = hDev / dpr; // ঠিক এত হলে drawImage-এ কোনো স্কেলিং ত্রুটি নয়
    const key = `${hue}|${sat}|${lit}|${Lq}|${wilted ? 1 : 0}|${quant(sc, 0.01)}`;
    const hit = this.leafCache.get(key);
    if (hit) return hit;
    const spr = cachedCanvas(
      key,
      w,
      h,
      dpr,
      (c) => {
        c.translate(pad, h / 2); // পাতার উৎস (০,০) স্প্রাইটের এখানে
        // বোঁটা
        c.strokeStyle = hsl(70, 30, 28);
        c.lineWidth = Math.max(0.8, 0.9 * sc);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Lq * 0.14, 0);
        c.stroke();
        // পাতার পাতা
        c.fillStyle = hsl(hue, sat, lit);
        c.beginPath();
        c.moveTo(Lq * 0.1, 0);
        c.bezierCurveTo(Lq * 0.22, -Wd * 1.15, Lq * 0.68, -Wd * 0.95, Lq, 0);
        c.bezierCurveTo(
          Lq * 0.68,
          Wd * 0.95,
          Lq * 0.22,
          Wd * 1.15,
          Lq * 0.1,
          0,
        );
        c.fill();
        // হালকা শিরা
        c.strokeStyle = hsl(hue, sat - 10, lit + 14, 0.55);
        c.lineWidth = Math.max(0.6, 0.6 * sc);
        c.beginPath();
        c.moveTo(Lq * 0.1, 0);
        c.lineTo(Lq * 0.9, 0);
        c.stroke();
      },
      this.leafCache,
      600,
    );
    spr.ox = pad;
    spr.oy = h / 2;
    return spr;
  }
  leafCluster(x, y, id, lg, x0 = x, y0 = y, ba = 0) {
    const { ctx, sc, t } = this,
      n = Math.max(1, Math.round(this.dens * SCENE.leafDensity)),
      big = SCENE.leafSize;
    const tp =
      this._tipPool[this.tips.length] || (this._tipPool[this.tips.length] = {});
    tp.x = x;
    tp.y = y;
    tp.id = id;
    tp.x0 = x0;
    tp.y0 = y0;
    this.tips.push(tp);
    const c = this._c,
      ext = 20 * sc * big;
    c.x0 = Math.min(c.x0, x - ext);
    c.x1 = Math.max(c.x1, x + ext);
    c.y0 = Math.min(c.y0, y - ext);
    c.y1 = Math.max(c.y1, y);
    const grow = ba - Math.PI / 2; // direction in which this twig grows
    for (let j = 0; j < n; j++) {
      const r = hash(id, 20 + j),
        r2 = hash(id, 40 + j),
        r3 = hash(id, 80 + j),
        wilted = hash(id, 60 + j) < this.wilt * 1.15;
      // every leaf is fixed to the twig: near the tip or a little way back along it
      const u = j === 0 ? 1 : 0.4 + 0.6 * r3,
        px = lerp(x0, x, u),
        py = lerp(y0, y, u);
      let ang = grow + (j === 0 ? (r - 0.5) * 0.7 : (r - 0.5) * 2.6);
      if (wilted) ang = lerp(ang, Math.PI / 2 + (r - 0.5) * 0.9, 0.65); // droops
      ang += Math.sin(t * 1.6 + id + j) * 0.1;
      const L = 12 * sc * big * (0.8 + r2 * 0.5) * lg * (wilted ? 0.85 : 1),
        Wd = L * 0.3;
      const hue = wilted ? 28 + r * 22 : 95 + r * 45,
        sat = wilted ? 55 : 45 + r2 * 15,
        lit = wilted ? 34 + r2 * 10 : 30 + r * 16;
      // ধাপ ১-গ: পাতার গোটা অঙ্কন (বোঁটা + পাতা + শিরা) একবার করে স্প্রাইট।
      // আগে প্রতি পাতায় save/translate/rotate + ৩টি পাথ-রেস্টার + restore = ৭ কল;
      // এখন ট্রান্সফরম সেট + একটি drawImage + ট্রান্সফরম ফেরত = ৩ কল (কোনো save/restore নেই)।
      // রঙ, শিরা, আকার, পাতার দোল (ang-এর ভেতরে) হুবহু আগেরমতো।
      const spr = this.leafSprite(hue, sat, lit, L, wilted, sc);
      const ca = Math.cos(ang),
        sa = Math.sin(ang),
        T = this.baseT;
      ctx.setTransform(
        T.a * ca + T.c * sa,
        T.b * ca + T.d * sa,
        T.a * -sa + T.c * ca,
        T.b * -sa + T.d * ca,
        T.e + px * T.a + py * T.c,
        T.f + px * T.b + py * T.d,
      );
      ctx.drawImage(spr.canvas, -spr.ox, -spr.oy, spr.w, spr.h);
      ctx.setTransform(T.a, T.b, T.c, T.d, T.e, T.f);
    }
  }

  /* ---------- water drops (Quran), falling leaves (wilt) ---------- */
  drawFx(dt) {
    const { ctx, sc } = this,
      s = this.state,
      c = this.crown,
      b = this.base;
    const rate =
      (s.todayQuran > 0 ? 4 + Math.min(25, s.todayQuran) * 0.9 : 0) +
      Math.min(3, s.quran / 25);
    this.dropAcc += rate * dt;
    while (this.dropAcc > 1) {
      this.dropAcc--;
      if (this.drops.length > 160) break;
      const x0 = c.ok ? c.x0 : b.x - 40 * sc,
        x1 = c.ok ? c.x1 : b.x + 40 * sc,
        y0 = c.ok ? c.y0 : b.y - 60 * sc;
      this.drops.push({
        x: lerp(x0, x1, Math.random()),
        y: y0 - 30 * sc + Math.random() * 20,
        vy: (140 + Math.random() * 120) * sc,
        vx: (14 + Math.random() * 6) * sc,
        gy: b.y + Math.random() * 36 * sc,
      });
    }
    this.drops = this.drops.filter((d) => {
      d.y += d.vy * dt;
      d.x += d.vx * dt;
      if (d.y >= d.gy) {
        this.ripples.push({ x: d.x, y: d.gy, r: 0 });
        this.splashes = this.splashes || [];
        if (this.splashes.length < 300)
          for (let k = 0; k < 4; k++)
            this.splashes.push({
              x: d.x,
              y: d.gy,
              vx: (Math.random() - 0.5) * 50 * sc,
              vy: -(30 + Math.random() * 45) * sc,
              life: 1,
            });
        return false;
      }
      // বৃষ্টির ফোঁটা: হালকা লম্বা টান + উজ্জ্বল মাথা, হাওয়ায় সামান্য হেলানো
      const sl = d.vx / d.vy,
        len = Math.min(26 * sc, 9 * sc + d.vy * 0.045);
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(170,215,255,.22)";
      ctx.lineWidth = 1.1 * sc;
      ctx.beginPath();
      ctx.moveTo(d.x - sl * len, d.y - len);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
      ctx.strokeStyle = "rgba(225,242,255,.8)";
      ctx.lineWidth = 1.5 * sc;
      ctx.beginPath();
      ctx.moveTo(d.x - sl * len * 0.38, d.y - len * 0.38);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ell(ctx, d.x, d.y, 1.1 * sc, 1.5 * sc);
      ctx.fill();
      ctx.restore();
      return true;
    });
    this.ripples = this.ripples.filter((r) => {
      r.r += dt * 22 * sc;
      const k = r.r / (16 * sc);
      if (k >= 1) return false;
      ctx.strokeStyle = `rgba(200,235,255,${0.7 * (1 - k)})`;
      ctx.lineWidth = 1;
      ell(ctx, r.x, r.y, r.r, r.r * 0.35);
      ctx.stroke();
      return true;
    });
    // মাটিতে/জলে পড়ার সময় ছিটকে ওঠা ছোট ছোট জলকণা
    this.splashes = (this.splashes || []).filter((p) => {
      p.vy += 260 * sc * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 2.6;
      if (p.life <= 0) return false;
      ctx.fillStyle = `rgba(215,238,255,${0.8 * p.life})`;
      ell(ctx, p.x, p.y, 0.9 * sc, 0.9 * sc);
      ctx.fill();
      return true;
    });
    this.leafAcc += this.wilt * 2.5 * dt;
    while (this.leafAcc > 1) {
      this.leafAcc--;
      if (this.falling.length > 60 || !c.ok || !this.tips.length) break;
      // a leaf lets go of a real twig (never from empty air above the tree)
      const tp = this.tips[Math.floor(Math.random() * this.tips.length)];
      this.falling.push({
        x: tp.x + (Math.random() - 0.5) * 8 * sc,
        y: tp.y + (Math.random() - 0.5) * 5 * sc,
        ph: Math.random() * 6,
        a0: Math.random() * 6.28,
        hue: 22 + Math.random() * 26,
        sz: 0.85 + Math.random() * 0.35,
        gy: b.y + Math.random() * 40 * sc,
        life: 1,
      });
    }
    this.falling = this.falling.filter((f) => {
      const air = f.y < f.gy;
      if (air) {
        f.y += 38 * sc * dt;
        f.x += Math.sin(this.t * 2 + f.ph) * 22 * dt;
      } else f.life -= dt * 0.4;
      if (f.life <= 0) return false;
      const L = 12 * sc * SCENE.leafSize * 0.95 * f.sz,
        Wd = L * 0.3;
      ctx.globalAlpha = clamp(f.life);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a0 + (air ? Math.sin(this.t * 2.2 + f.ph) * 0.9 : 0));
      // tumbles (flips) while falling, lies flat once landed
      ctx.scale(
        1,
        air ? 0.35 + 0.65 * Math.abs(Math.cos(this.t * 2.6 + f.ph)) : 0.45,
      );
      ctx.translate(-L * 0.5, 0);
      ctx.fillStyle = hsl(f.hue, 58, 38);
      ctx.beginPath();
      ctx.moveTo(L * 0.1, 0);
      ctx.bezierCurveTo(L * 0.22, -Wd * 1.15, L * 0.68, -Wd * 0.95, L, 0);
      ctx.bezierCurveTo(L * 0.68, Wd * 0.95, L * 0.22, Wd * 1.15, L * 0.1, 0);
      ctx.fill();
      ctx.strokeStyle = hsl(f.hue, 45, 52, 0.6);
      ctx.lineWidth = Math.max(0.6, 0.6 * sc);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(L * 0.9, 0);
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
      return true;
    });
  }

  /* ---------- flower beds (one patch per day) ---------- */
  drawRows() {
    const { w, h, sc } = this,
      days = this.state.list,
      n = days.length;
    if (!n) return;
    const perRow = w < 520 ? 4 : 7,
      R = Math.ceil(n / perRow),
      mx = w * 0.04,
      pw = (w - mx * 2) / perRow;
    const yFront = R === 1 ? h * 0.86 : h * 0.91,
      yBack = h * 0.72;

    // The previous implementation reversed, sliced and reversed the day list
    // again on every animation frame. Iterate the original chronological list
    // directly; the resulting row order and positions are identical.
    for (let r = R - 1; r >= 0; r--) {
      const start = n - Math.min(n, (r + 1) * perRow),
        rowLength = Math.min(perRow, n - r * perRow),
        d = R === 1 ? 0 : r / (R - 1);
      const y = lerp(yFront, yBack, d),
        s = sc * lerp(1, 0.55, d) * (R === 1 ? 1.1 : 1),
        off = ((perRow - rowLength) * pw) / 2;
      for (let i = 0; i < rowLength; i++) {
        this.drawPatch(
          days[start + i],
          mx + off + (i + 0.5) * pw,
          y,
          pw,
          s,
          r === 0,
        );
      }
    }
  }
  drawPatch(day, cx, y, pw, s, front) {
    const { ctx } = this,
      ds = parseInt(day.date.slice(5).replace("-", ""), 10),
      isToday = day.date === this.today;
    // ধাপ ১-ঘ: হিট-বক্স পুল থেকে — প্রতি ফ্রেমে নতুন অবজেক্ট নয় (একই ফ্রেমেই পড়া হয়)
    const hp =
      this._hitPool[this.hits.length] ||
      (this._hitPool[this.hits.length] = { day: null });
    hp.x0 = cx - pw / 2;
    hp.x1 = cx + pw / 2;
    hp.y0 = y - 72 * s;
    hp.y1 = y + 22 * s;
    hp.day = day;
    this.hits.push(hp);
    if (isToday || this.hover === day.date) {
      ctx.fillStyle = `rgba(255,255,255,${this.hover === day.date ? 0.22 : 0.13})`;
      ell(ctx, cx, y + 4 * s, pw * 0.48, 11 * s);
      ctx.fill();
    }
    const wiltD = day.logged ? clamp((day.screen - 4.5) / 4) : 0;
    const wc =
      day.screen > CONFIG.screenOk
        ? Math.min(8, 1 + Math.floor((day.screen - CONFIG.screenOk) * 1.3))
        : 0;
    for (let i = 0; i < wc; i++)
      this.drawWeed(
        cx + (hash(ds, i) - 0.5) * pw * 0.95,
        y + (hash(ds, i + 30) - 0.2) * 10 * s,
        s * (0.8 + hash(ds, i + 50) * 0.6),
        ds * 10 + i,
      );
    for (let k = 0; k < PRAYERS.length; k++) {
      const p = PRAYERS[k],
        fx = cx + (k - 2) * pw * 0.19 + (hash(ds, k) - 0.5) * pw * 0.03,
        fy = y + ((k % 2) * 5 + hash(ds, k + 9) * 4) * s;
      const key = day.date + p.id;
      let a = this.anim.get(key) ?? 0;
      a +=
        ((day.rest ? 0 : day.prayers[p.id] ? 1 : 0) - a) * (this.ease || 0.03);
      this.anim.set(key, a);
      if (a < 0.985) {
        ctx.fillStyle = day.rest
          ? `rgba(236,150,190,${(1 - a) * 0.6})`
          : `rgba(110,76,48,${(1 - a) * 0.8})`;
        ell(ctx, fx, fy, 5 * s, 2.5 * s);
        ctx.fill();
      }
      if (a > 0.02) this.drawFlower(p.id, fx, fy, s, a, wiltD, ds * 7 + k);
    }
    if (front) {
      const shortLabel = this.w < 520,
        cacheKey = `${day.date}:${shortLabel ? 1 : 0}`;
      let label = this.dayLabelCache.get(cacheKey);
      if (label == null) {
        const dt = new Date(day.date + "T12:00");
        label = shortLabel
          ? String(dt.getDate())
          : dt.toLocaleDateString("en-GB", { weekday: "short" }) +
            " " +
            dt.getDate();
        this.dayLabelCache.set(cacheKey, label);
      }
      // ধাপ ১.২: লেবেল একবার আঁকে স্প্রাইট — প্রতি ফ্রেমে shadowBlur + fillText বন্ধ।
      // (shadowBlur সবচেয়ে ধীর 2D অপারেশনগুলোর একটি; এখানে প্রতি ফ্রেমে ৩০টি পর্যন্ত লেবেল হত।)
      const fontSize = Math.round(10 + 2 * Math.max(s, 0.8));
      const spr = this.labelSprite(
        label,
        fontSize,
        isToday ? 800 : 600,
        isToday,
      );
      ctx.drawImage(
        spr.canvas,
        cx - spr.w / 2,
        y + 18 * s + 6 - spr.baseline,
        spr.w,
        spr.h,
      );
    }
  }
  /** ধাপ ১.২: দিনের লেবেল একবার আঁকে রাখা হয় (shadowBlur সহ), তারপর প্রতি ফ্রেমে ছবি টানা হয়। */
  labelSprite(text, fontSize, weight, isToday) {
    const key = `${text}|${fontSize}|${weight}|${isToday ? 1 : 0}`;
    const found = this.labelSprites.get(key);
    if (found) return found;
    const dpr = this.dpr || 1,
      pad = 4; // shadowBlur ছড়ানোর জন্য জায়গা (CSS px)
    const probe = document.createElement("canvas").getContext("2d");
    probe.font = `${weight} ${fontSize}px Nunito, sans-serif`;
    const metrics = probe.measureText(text);
    const tw = metrics.width,
      asc = metrics.actualBoundingBoxAscent || fontSize * 0.8,
      desc = metrics.actualBoundingBoxDescent || fontSize * 0.25;
    const w = Math.ceil(tw + pad * 2),
      h = Math.ceil(asc + desc + pad * 2);
    const spr = cachedCanvas(
      key,
      w,
      h,
      dpr,
      (ctx) => {
        ctx.font = `${weight} ${fontSize}px Nunito, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.shadowColor = "rgba(0,0,0,.45)";
        ctx.shadowBlur = 3;
        ctx.fillStyle = isToday ? "#fff" : "rgba(255,255,255,.7)";
        ctx.fillText(text, pad, pad + asc);
      },
      this.labelSprites,
    );
    spr.baseline = pad + asc; // স্প্রাইটের উপর থেকে বেসলাইন পর্যন্ত দূরত্ব
    return spr;
  }
  drawFlower(type, x, y, s, a, wilt, seed) {
    const { ctx } = this,
      def = FLOWERS[type],
      e = 1 - Math.pow(1 - a, 3),
      stemH = def.h * s * e;
    const side = hash(seed, 1) > 0.5 ? 1 : -1,
      sway = Math.sin(this.t * 1.3 + seed * 6.3) * 2.2 * s * e;
    const hx = x + sway + wilt * side * def.h * s * 0.42 * e,
      hy = y - stemH * (1 - wilt * 0.38),
      k = 1 - wilt * 0.65;
    ctx.strokeStyle = hsl(122 - wilt * 45, 48 * k + 10, 30 + wilt * 6);
    ctx.lineWidth = Math.max(1, 1.8 * s);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + sway * 0.3 + wilt * side * 8 * s,
      y - stemH * 0.65,
      hx,
      hy,
    );
    ctx.stroke();
    ctx.fillStyle = hsl(118 - wilt * 50, 45 * k + 8, 38 + wilt * 4);
    const ly = y - stemH * 0.32,
      lx = x + (hx - x) * 0.22,
      rx = Math.max(0.01, 4.5 * s * e),
      ry = Math.max(0.01, 1.9 * s * e),
      a1 = -0.5 + wilt * 0.6,
      a2 = 0.5 - wilt * 0.6;
    // ধাপ ১-ঘ: দুই পাতা হুবহু একই রঙ — এক পাথে জমিয়ে একবার fill (২ fill → ১)।
    ctx.beginPath();
    ctx.moveTo(lx - 4 * s * e + rx * Math.cos(a1), ly + rx * Math.sin(a1));
    ctx.ellipse(lx - 4 * s * e, ly, rx, ry, a1, 0, Math.PI * 2);
    ctx.moveTo(
      lx + 4 * s * e + rx * Math.cos(a2),
      ly - 3 * s * e + rx * Math.sin(a2),
    );
    ctx.ellipse(lx + 4 * s * e, ly - 3 * s * e, rx, ry, a2, 0, Math.PI * 2);
    ctx.fill();
    const hs = clamp((a - 0.3) / 0.7);
    if (hs <= 0.01) return;
    // ধাপ ১-গ/ঘ: base ∘ translate ∘ rotate ∘ scale সবসময় মূল ট্রান্সফরম থেকে গণনা —
    // তাই save/restore লাগে না এবং কোনো ভেজাল জমা হয় না। ফুলের দোল অক্ষত।
    const head = this.getFlowerHead(type, wilt, def);
    const rr = sway * 0.03 + wilt * side * 0.9,
      kk = s * hs,
      c2 = Math.cos(rr),
      s2 = Math.sin(rr),
      T = this.baseT;
    ctx.setTransform(
      (T.a * c2 + T.c * s2) * kk,
      (T.b * c2 + T.d * s2) * kk,
      (T.a * -s2 + T.c * c2) * kk,
      (T.b * -s2 + T.d * c2) * kk,
      T.e + hx * T.a + hy * T.c,
      T.f + hx * T.b + hy * T.d,
    );
    ctx.drawImage(head, -16, -16, 32, 32);
    ctx.setTransform(T.a, T.b, T.c, T.d, T.e, T.f);
    if (type === "isha" && hs > 0.5)
      this.glowPts.push({ x: hx, y: hy, r: 16 * s, a: hs * (1 - wilt) });
  }
  getFlowerHead(type, wilt, def) {
    // Wilt changes slowly and is visually continuous; quantizing it to 5%
    // keeps the cache small without a perceptible change in the flower art.
    const wiltLevel = Math.round(clamp(wilt) * 20),
      key = `${type}:${wiltLevel}`;
    let sprite = this.flowerHeadCache.get(key);
    if (sprite) return sprite;

    const size = 128;
    sprite = document.createElement("canvas");
    sprite.width = size;
    sprite.height = size;
    const spriteCtx = sprite.getContext("2d");
    spriteCtx.scale(4, 4);
    spriteCtx.translate(16, 16);
    const cachedWilt = wiltLevel / 20,
      saturation = 1 - cachedWilt * 0.65;
    def.head(spriteCtx, saturation, cachedWilt);
    this.flowerHeadCache.set(key, sprite);
    return sprite;
  }

  drawWeed(x, y, s, seed) {
    const { ctx } = this;
    ctx.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      const an = (i - 2) * 0.38 + Math.sin(this.t * 1.1 + seed + i) * 0.06,
        L = (13 + hash(seed, i) * 13) * s;
      const bx = x + (i - 2) * s,
        tx = x + Math.sin(an) * L,
        ty = y - Math.cos(an) * L;
      // ধাপ ১-ঘ: আগাছার রঙ শুধু seed/i দিয়ে ঠিক হয় (স্থির) — একবার বানিয়ে মনে রাখা হয়,
      // প্রতি ফ্রেমে ~৭৮০টি hsl() স্ট্রিং তৈরি হয় না। রঙ হুবহু একই থাকে।
      let wc = this._weedColors.get(seed);
      if (!wc) {
        wc = [];
        for (let m = 0; m < 5; m++)
          wc.push(hsl(62 + hash(seed, m + 5) * 25, 38, 24 + hash(seed, m) * 8));
        if (this._weedColors.size > 1200) this._weedColors.clear(); // মেমরি সীমা
        this._weedColors.set(seed, wc);
      }
      ctx.strokeStyle = wc[i];
      ctx.lineWidth = Math.max(1, 2.1 * s);
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.quadraticCurveTo(bx + Math.sin(an) * L * 0.2, y - L * 0.6, tx, ty);
      ctx.stroke();
      if (i === 1 || i === 3) {
        ctx.fillStyle = hsl(285, 35, 42);
        ell(ctx, tx, ty, 2.2 * s, 2.2 * s);
        ctx.fill();
      }
    }
  }

  /* ---------- glow / critters (drawn after lighting tint) ---------- */
  /** A butterfly seen from above: forewings + hindwings, veins, margin spots, body with antennae. */
  drawButterfly(x, y, u, hue, flap, ang, kind) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.scale(u, u);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const dark = hsl(hue, 35, 14),
      main = kind === 0 ? hsl(hue, 30, 20) : hsl(hue, 82, kind === 1 ? 55 : 60),
      accent = kind === 0 ? hsl(hue, 85, 62) : hsl(hue + 14, 90, 74);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side * flap, 1);
      const fore = () => {
        ctx.beginPath();
        ctx.moveTo(0.4, -1.2);
        ctx.bezierCurveTo(3, -9.5, 9.5, -12, 12.5, -8.5);
        ctx.bezierCurveTo(13.5, -6, 11, -2.5, 6, -0.6);
        ctx.lineTo(0.4, 0.4);
        ctx.closePath();
      };
      const hind = () => {
        ctx.beginPath();
        ctx.moveTo(0.4, 0.2);
        ctx.bezierCurveTo(6, -0.8, 11, 2.5, 9.5, 7);
        ctx.bezierCurveTo(8.8, 9.6, 6.6, 11, 4.8, 10.2);
        if (kind === 0) ctx.lineTo(4.2, 13.4); // swallow-tail
        ctx.bezierCurveTo(2.2, 8.2, 0.7, 4.4, 0.4, 1.2);
        ctx.closePath();
      };
      [fore, hind].forEach((shape, wi) => {
        shape();
        ctx.fillStyle = main;
        ctx.fill();
        // lighter inner glow of the wing
        ctx.save();
        shape();
        ctx.clip();
        ctx.fillStyle = kind === 0 ? accent : hsl(hue, 90, 72, 0.55);
        ctx.beginPath();
        ctx.ellipse(
          wi ? 6 : 6.2,
          wi ? 4.6 : -4.6,
          kind === 0 ? 3.2 : 4.8,
          2.6,
          wi ? 0.6 : -0.5,
          0,
          6.3,
        );
        ctx.fill();
        // dark outer margin
        shape();
        ctx.strokeStyle = dark;
        ctx.lineWidth = kind === 2 ? 2.6 : 2;
        ctx.stroke();
        ctx.restore();
        shape();
        ctx.strokeStyle = dark;
        ctx.lineWidth = 0.7;
        ctx.stroke();
      });
      // veins
      ctx.strokeStyle = hsl(hue, 40, 16, 0.5);
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      [
        [11.5, -8.3],
        [12.3, -6],
        [10.8, -3.6],
        [8, -1.8],
      ].forEach(([vx, vy]) => {
        ctx.moveTo(0.6, -0.5);
        ctx.quadraticCurveTo(vx * 0.5, vy * 0.6, vx, vy);
      });
      [
        [9, 3],
        [8, 6.6],
        [5.2, 9],
      ].forEach(([vx, vy]) => {
        ctx.moveTo(0.6, 0.6);
        ctx.quadraticCurveTo(vx * 0.5, vy * 0.45, vx, vy);
      });
      ctx.stroke();
      // pale spots along the margin
      ctx.fillStyle = "rgba(255,255,255,.85)";
      [
        [11.6, -7.2, 0.6],
        [12.2, -5, 0.55],
        [10.4, -3.1, 0.5],
        [8.8, 3.7, 0.5],
        [7.9, 6.8, 0.5],
        [5.6, 9, 0.45],
      ].forEach(([sx, sy, r]) => {
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, 6.3);
        ctx.fill();
      });
      ctx.restore();
    }
    // body, head, antennae
    ctx.fillStyle = "#2b2321";
    ctx.beginPath();
    ctx.ellipse(0, 0.2, 0.95, 2.4, 0, 0, 6.3);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 4, 0.7, 3.4, 0, 0, 6.3);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -2.6, 0.95, 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.18)";
    ctx.lineWidth = 0.3;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(-0.6, 2.4 + k * 1.6);
      ctx.lineTo(0.6, 2.4 + k * 1.6);
      ctx.stroke();
    }
    ctx.strokeStyle = "#2b2321";
    ctx.lineWidth = 0.35;
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sd * 0.4, -3.3);
      ctx.quadraticCurveTo(sd * 1.4, -6.6, sd * 3.2, -8);
      ctx.stroke();
      ctx.fillStyle = "#2b2321";
      ctx.beginPath();
      ctx.arc(sd * 3.2, -8, 0.5, 0, 6.3);
      ctx.fill();
    }
    ctx.restore();
  }

  drawGlow(sky) {
    const { ctx, w, h, sc, t } = this,
      night = clamp((0.72 - sky.amb) / 0.4),
      day = clamp((sky.amb - 0.6) / 0.3);
    // butterflies (clean digital life)
    const nB = clamp(
      Math.round(this.lush * SCENE.butterflyMax),
      SCENE.butterflyMin,
      SCENE.butterflyMax,
    );
    if (day > 0.05)
      for (let i = 0; i < nB; i++) {
        const b = this.butterflies[i],
          wx = Math.sin(t * 0.5 + b.p) * w * 0.1 + Math.sin(t * 1.3 + b.p) * 18,
          wy = Math.cos(t * 0.8 + b.p) * 18 + Math.sin(t * 2.2 + b.p) * 5,
          x = b.cx * w + wx,
          y = b.cy * h + wy,
          // heading follows the direction of travel
          vx =
            Math.cos(t * 0.5 + b.p) * 0.5 * w * 0.1 +
            Math.cos(t * 1.3 + b.p) * 1.3 * 18,
          vy =
            -Math.sin(t * 0.8 + b.p) * 0.8 * 18 +
            Math.cos(t * 2.2 + b.p) * 2.2 * 5,
          ang = Math.atan2(vx, -vy),
          flap = 0.2 + 0.8 * Math.abs(Math.sin(t * 9 + b.p));
        ctx.globalAlpha = day;
        this.drawButterfly(x, y, sc * 0.85, b.hue, flap, ang, i % 3);
        ctx.globalAlpha = 1;
      }
    if (night < 0.05) return;
    ctx.globalCompositeOperation = "lighter";
    // Warm village boat lantern at night (নৌকার হারিকেন)
    if (this.boatLantern) {
      const { x, y } = this.boatLantern;
      const flicker = 0.85 + 0.15 * Math.sin(t * 7);
      const gr = ctx.createRadialGradient(x, y, 0, x, y, 28 * sc);
      gr.addColorStop(0, `rgba(255, 210, 110, ${0.75 * night * flicker})`);
      gr.addColorStop(1, "rgba(255, 180, 60, 0)");
      ctx.fillStyle = gr;
      ctx.fillRect(x - 30 * sc, y - 30 * sc, 60 * sc, 60 * sc);
      ctx.fillStyle = `rgba(255, 240, 180, ${night})`;
      ell(ctx, x, y, 2.2 * sc, 2.6 * sc);
      ctx.fill();
    }
    // ঘরের জানালা/দরজায় রাতের আলো
    (this.windowGlows || []).forEach((g) => {
      const gr = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
      gr.addColorStop(0, `rgba(255,214,120,${0.8 * night})`);
      gr.addColorStop(1, "rgba(255,170,60,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
    });
    // শেয়াল ও গন্ধগোকুলের জ্বলজ্বলে চোখ
    this.eyeGlows.forEach((e) => {
      const a = night * e.a,
        R = 5 * e.r;
      const gr = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, R);
      gr.addColorStop(0, `rgba(${e.c},${0.75 * a})`);
      gr.addColorStop(1, `rgba(${e.c},0)`);
      ctx.fillStyle = gr;
      ctx.fillRect(e.x - R, e.y - R, R * 2, R * 2);
      ctx.fillStyle = `rgba(${e.c},${a})`;
      ell(ctx, e.x, e.y, 1.1 * e.r, 0.9 * e.r);
      ctx.fill();
    });
    // জোনাকি: ছোট্ট কালচে শরীর, স্বচ্ছ ডানা, লেজের দিকের জ্বলজ্বলে অংশ ও নরম আভা
    this.fireflies.forEach((f) => {
      const ph1 = t * 0.4 * f.s + f.p,
        ph2 = t * 0.5 * f.s + f.p;
      const x = f.x * w + Math.sin(ph1) * 40,
        y =
          h * (0.5 + f.y * 0.42) +
          Math.cos(ph2) * 20 +
          Math.sin(t * 3.1 + f.p * 2) * 1.2 * sc;
      const ang = Math.atan2(
        -Math.sin(ph2) * 0.5 * f.s * 20,
        Math.cos(ph1) * 0.4 * f.s * 40,
      );
      const a =
        (0.35 + 0.65 * Math.pow(Math.sin(t * 2 * f.s + f.p), 2)) * night;
      const k = sc * (0.85 + 0.35 * f.s);
      const gx = x - Math.cos(ang) * 1.9 * k,
        gy = y - Math.sin(ang) * 1.9 * k;
      // আভা
      const gr = ctx.createRadialGradient(gx, gy, 0, gx, gy, 9 * sc);
      gr.addColorStop(0, `rgba(235,255,140,${a * 0.55})`);
      gr.addColorStop(0.35, `rgba(210,255,120,${a * 0.22})`);
      gr.addColorStop(1, "rgba(200,255,120,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(gx - 9 * sc, gy - 9 * sc, 18 * sc, 18 * sc);
      // শরীর (আলোর মোড বন্ধ করে সাধারণ রঙে)
      ctx.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      if (Math.abs(ang) > Math.PI / 2) ctx.scale(1, -1); // বাঁয়ে গেলেও ডানা উপরে থাকে
      const fl = Math.sin(t * 42 + f.p);
      ctx.fillStyle = `rgba(210,225,245,${0.28 * night})`;
      ctx.save();
      ctx.translate(0.3 * k, -0.5 * k);
      ctx.rotate(-0.7 - 0.55 * fl);
      ell(ctx, -1.6 * k, 0, 1.9 * k, 0.55 * k);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(0.3 * k, -0.4 * k);
      ctx.rotate(-0.4 + 0.35 * fl);
      ell(ctx, -1.5 * k, 0, 1.7 * k, 0.45 * k);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = `rgba(30,24,18,${0.8 * night})`;
      ctx.lineWidth = Math.max(0.4, 0.22 * k);
      ctx.lineCap = "round";
      ctx.beginPath();
      [
        [0.9, 0.3, 0.6, 1.2],
        [0.3, 0.4, 0.1, 1.3],
        [-0.4, 0.4, -0.8, 1.2],
      ].forEach(([x0, y0, x1, y1]) => {
        ctx.moveTo(x0 * k, y0 * k);
        ctx.lineTo(x1 * k, y1 * k);
      });
      ctx.moveTo(1.9 * k, -0.1 * k);
      ctx.lineTo(2.8 * k, -0.8 * k);
      ctx.moveTo(1.9 * k, 0.05 * k);
      ctx.lineTo(2.9 * k, -0.2 * k);
      ctx.stroke();
      ctx.fillStyle = `rgba(34,27,20,${0.9 * night})`; // পাখার খোল
      ell(ctx, -0.5 * k, 0, 1.6 * k, 0.62 * k);
      ctx.fill();
      ctx.fillStyle = `rgba(190,90,46,${0.85 * night})`; // বুকের ঢাল
      ell(ctx, 1.05 * k, 0, 0.85 * k, 0.6 * k);
      ctx.fill();
      ctx.fillStyle = `rgba(20,16,12,${0.9 * night})`; // মাথা
      ell(ctx, 1.75 * k, 0, 0.45 * k, 0.4 * k);
      ctx.fill();
      ctx.fillStyle = `rgba(120,110,60,${0.8 * night})`; // নিভে থাকা পেট
      ell(ctx, -2.0 * k, 0.05 * k, 0.95 * k, 0.6 * k);
      ctx.fill();
      ctx.restore();
      // জ্বলজ্বলে পেট
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(245,255,170,${a})`;
      ell(ctx, gx, gy, 1.0 * k, 0.62 * k, ang);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,220,${a})`;
      ell(ctx, gx, gy, 0.45 * k, 0.3 * k, ang);
      ctx.fill();
    });
    this.fruitPts.forEach((f) => {
      ctx.fillStyle = `rgba(255,205,100,${0.22 * night})`;
      ell(ctx, f.x, f.y, f.r * 2.4, f.r * 2.4);
      ctx.fill();
    });
    this.glowPts.forEach((g) => {
      const gr = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r * 1.8);
      gr.addColorStop(0, `rgba(170,190,255,${0.55 * night * g.a})`);
      gr.addColorStop(1, "rgba(170,190,255,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(g.x - g.r * 2, g.y - g.r * 2, g.r * 4, g.r * 4);
    });
    ctx.globalCompositeOperation = "source-over";
  }
}

/* ==========================================================================
   6. UI
   ========================================================================== */
/* ==========================================================================
   BIRD VISITS — timing & chances (decoration only, no effect on score/data)
   Change only the numbers below.
   ========================================================================== */
const BIRD_EVENT = {
  firstDelay: [1, 2], // seconds after the page opens before the first bird
  gap: [2, 4], // seconds between one bird leaving and the next one coming
  kingfisher: {
    pCatch: 0.7, // dives and catches a fish
    pEmpty: 0.15, // dives but comes up empty (the rest = just sits, then leaves)
    pBack: 0.5, // chance to fly away the way it came (otherwise it flies on to the other side)
    sit: [3.5, 5.5], // seconds sitting on the pole
    aim: [1.0, 1.8], // seconds staring down at the water just before the dive
    under: [0.6, 1.0], // seconds under water
    pRight: 0.3, // chance to dive on the right side of the pole (boat side); otherwise the left
    gapL: 26, // how far left of the pole it dives
    gapR: 16, // how far right of the pole it dives (smaller: the boat is there)
    tilt: -0.8, // body angle while perched (0 = flat, -1.5 = fully upright)
    speed: 260, // flying speed (pixels per second at normal size)
    size: 1, // 1 = normal, 1.2 = 20% bigger
  },
  pEgret: 0.45, // chance that a visitor is the egret (otherwise the kingfisher)
  egret: {
    pCross: 0.2, // just flies across the sky, does not land
    pHunt: 0.8, // after landing: hunts (the rest walks a little and flies off)
    pCatch: 0.65, // a hunt ends with a fish (otherwise empty)
    pBack: 0.5, // chance to fly away the way it came
    settle: [0.8, 1.4], // seconds standing still right after landing
    stalk: [2.4, 4.2], // seconds waiting at the water with the neck lowered
    under: [0.6, 1.0], // seconds the head stays under the water (hidden) after the strike
    after: [1.4, 2.2], // seconds after the strike (or after walking) before taking off
    walk: 36, // walking speed (pixels per second at normal size)
    speed: 150, // flying speed (pixels per second at normal size)
    size: 0.85, // 1 = normal, 1.2 = 20% bigger
  },
};
// head/neck/body poses of the egret.
//   x, y = head position (feet = 0,0)   L = neck length   sa = which way the lower neck bulges (S-curve)
//   b = beak angle   by/bx = body height / forward shift   ba = body angle
const EG_POSE = {
  fly: { x: 14.5, y: -24.5, L: 14, sa: 1.9, b: 0.3, by: -22, bx: 0, ba: -0.04 },
  land: { x: 13.5, y: -27, L: 15, sa: 1.9, b: 0.35, by: -22, bx: 0, ba: -0.5 },
  stand: { x: 11, y: -44, L: 25, sa: 0, b: 0.1, by: -22, bx: 0, ba: -0.32 },
  walk: { x: 13, y: -42, L: 24.5, sa: 0, b: 0.22, by: -22, bx: 0, ba: -0.3 },
  stalk: { x: 22, y: -27, L: 21, sa: -2.4, b: 1.15, by: -19, bx: 2, ba: -0.1 },
  strike: { x: 27.5, y: 5, L: 24, sa: -2.4, b: 1.3, by: -16.5, bx: 5, ba: 0.3 },
  lift: { x: 16, y: -31, L: 24, sa: -1.2, b: 0.9, by: -20, bx: 1.5, ba: -0.18 },
  up: { x: 11.5, y: -42, L: 25, sa: 0, b: 0.4, by: -22, bx: 0, ba: -0.32 },
  toss: { x: 10, y: -43, L: 25, sa: 0, b: -0.7, by: -22, bx: 0, ba: -0.32 },
};
// A neck keeps its length: a bezier whose bulge is solved so that the curve is L long
// (so a short chord = a deep S, a long chord = nearly straight). Returns points shoulder -> head.
function egNeck(S, H, L, sa) {
  let dx = H.x - S.x,
    dy = H.y - S.y,
    c = Math.hypot(dx, dy) || 0.001;
  const maxC = L * 1.03;
  if (c > maxC) {
    dx *= maxC / c;
    dy *= maxC / c;
    c = maxC; // a neck cannot stretch: the head stays within reach
  }
  const hx = S.x + dx,
    hy = S.y + dy,
    ux = dx / c,
    uy = dy / c;
  let gx = Math.cos(sa),
    gy = Math.sin(sa);
  const d = gx * ux + gy * uy;
  gx -= d * ux;
  gy -= d * uy;
  const gl = Math.hypot(gx, gy);
  if (gl < 0.05) {
    gx = -uy;
    gy = ux;
  } else {
    gx /= gl;
    gy /= gl;
  }
  const build = (a) => [
    S.x,
    S.y,
    S.x + ux * c * 0.33 + gx * a,
    S.y + uy * c * 0.33 + gy * a,
    hx - ux * c * 0.33 - gx * a * 0.8,
    hy - uy * c * 0.33 - gy * a * 0.8,
    hx,
    hy,
  ];
  const sample = (B, n) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        m = 1 - u,
        k0 = m * m * m,
        k1 = 3 * m * m * u,
        k2 = 3 * m * u * u,
        k3 = u * u * u;
      out.push({
        x: k0 * B[0] + k1 * B[2] + k2 * B[4] + k3 * B[6],
        y: k0 * B[1] + k1 * B[3] + k2 * B[5] + k3 * B[7],
      });
    }
    return out;
  };
  const len = (pts) => {
    let s = 0;
    for (let i = 1; i < pts.length; i++)
      s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return s;
  };
  let a = 0;
  if (L > c * 1.01) {
    let lo = 0,
      hi = L;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (len(sample(build(mid), 16)) < L) lo = mid;
      else hi = mid;
    }
    a = (lo + hi) / 2;
  }
  return sample(build(a), 18);
}
const birdRand = ([a, b]) => a + Math.random() * (b - a);

const app = {
  adapter: null,
  days: {},
  range: +localStorage.getItem("plg-range") || 14,
  draft: null,
  route: "public",
  dirty: false,
  saveT: 0,
};
let garden;

$("#themeBtn").onclick = () => {
  const dark = document.documentElement.classList.toggle("dark");
  localStorage.setItem("plg-theme", dark ? "dark" : "light");
};

function currentMap() {
  if (app.route === "public" && !Object.keys(app.days).length)
    return demoData();
  return app.draft ? { ...app.days, [app.draft.date]: app.draft } : app.days;
}

function refresh() {
  const map = currentMap(),
    st = deriveState(map, app.range);
  garden.setState(st);
  const ws = weekStats(map);
  $("#garden").setAttribute(
    "aria-label",
    `Village garden: ${ws.today.rest ? "rest day, no prayers due" : `${prayerCount(ws.today)} of 5 prayers today`},${st.fruits} good deeds, ${st.totalStudy.toFixed(0)} study hours in total.`,
  );
  $$("#rangeChips .rchip").forEach((b) =>
    b.classList.toggle("active", +b.dataset.range === app.range),
  );
  show(
    $("#demoBanner"),
    app.route === "public" && !Object.keys(app.days).length,
  );
  if (app.route === "public") renderPublic(map, ws, st);
}

function renderPublic(map, ws, st) {
  const card = (
    icon,
    label,
    value,
    sub,
  ) => `<div class="card"><div class="text-2xl">${icon}</div>
    <div class="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-1">${label}</div>
    <div class="text-2xl font-extrabold">${value}</div><div class="text-xs text-slate-500 dark:text-slate-400">${sub}</div></div>`;
  const C = 2 * Math.PI * 34,
    level =
      st.g < 0.25
        ? "Seedling"
        : st.g < 0.5
          ? "Sapling"
          : st.g < 0.75
            ? "Young tree"
            : "Mighty tree";
  $("#stats").innerHTML = `
    <div class="card flex items-center gap-4 col-span-2 lg:col-span-1">
      <div class="relative w-20 h-20 shrink-0">
        <svg viewBox="0 0 80 80" class="w-20 h-20 -rotate-90"><circle cx="40" cy="40" r="34" fill="none" stroke-width="8" class="stroke-slate-200 dark:stroke-slate-700"/>
        <circle cx="40" cy="40" r="34" fill="none" stroke-width="8" stroke-linecap="round" class="stroke-emerald-500" style="transition:stroke-dasharray .8s" stroke-dasharray="${(C * ws.health) / 100} ${C}"/></svg>
        <span class="absolute inset-0 grid place-items-center text-xl font-extrabold">${ws.health}</span>
      </div>
           <div><div class="text-[11px] font-bold uppercase tracking-wide text-slate-500">Garden health</div><div class="text-xs text-slate-500 dark:text-slate-400">7‑day average of salah, study, Quran, deeds &amp; screen time</div></div>
    </div>
    ${ws.today.rest ? card("🕌", "Prayers today", "Rest day", "excused from prayer") : card("🕌", "Prayers today", `${prayerCount(ws.today)}<span class="text-base text-slate-400">/5</span>`, ws.today.logged ? "logged today" : "not logged yet")}
    ${card("🔥", "Full‑salah streak", `${ws.streak} <span class="text-base text-slate-400">day${ws.streak === 1 ? "" : "s"}</span>`, "all five prayers")}
    ${card("📚", "Study this week", hoursToText(ws.study), `${hoursToText(st.totalStudy)} all‑time`)}
    ${card("📵", "Avg screen time", ws.avgScreen ? `${hoursToText(ws.avgScreen)} <span class="text-base text-slate-400">/day</span>` : "—", ws.avgScreen > CONFIG.screenOk ? "weeds are growing" : "meadow is clean")}
    ${card("🍎", "Good deeds (7d)", ws.deeds, "fruits on the tree")}
    ${card("📖", "Quran pages (7d)", ws.quran, "water & fish in the river")}
    ${card("🌳", "Knowledge Tree", level, `${Math.round(st.g * 100)}% grown`)}`;

  const keys = lastKeys(14),
    days = keys.map((k) => normalize(map[k], k));
  $("#heat").innerHTML =
    `<div class="grid gap-1.5 items-center" style="grid-template-columns:64px repeat(14,minmax(0,1fr))">
    ${PRAYERS.map(
      (p) =>
        `<div class="text-xs font-bold text-slate-500">${p.name}</div>` +
        days
          .map((d) =>
            d.rest
              ? `<div title="${d.date} · Rest day" class="aspect-square rounded-md" style="background:rgba(244,114,182,.3)"></div>`
              : `<div title="${d.date} · ${p.name}" class="aspect-square rounded-md ${d.prayers[p.id] ? "" : "bg-slate-200/80 dark:bg-slate-700/50"}" ${d.prayers[p.id] ? `style="background:${p.color}"` : ""}></div>`,
          )
          .join(""),
    ).join("")}
    <div></div>${days.map((d) => `<div class="text-[10px] text-center text-slate-400">${+d.date.slice(8)}</div>`).join("")}
  </div>`;

  const notes = Object.values(map)
    .filter((d) => d.note && d.deeds > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
  $("#notes").innerHTML = notes.length
    ? notes
        .map(
          (n) =>
            `<li class="flex gap-2"><span>🍎</span><span><span class="text-xs text-slate-400">${esc(new Date(n.date + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }))}</span><br>${esc(n.note)}</span></li>`,
        )
        .join("")
    : '<li class="text-slate-500">No deeds noted yet.</li>';
}

/* ----- garden overlay controls ----- */
const gardenFullscreenBtn = $("#gardenFullscreenBtn");
let gardenFallbackFullscreen = false;
function syncGardenFullscreenUI() {
  const active = !!document.fullscreenElement || gardenFallbackFullscreen;
  gardenFullscreenBtn?.setAttribute("aria-pressed", String(active));
  gardenFullscreenBtn?.setAttribute(
    "aria-label",
    active ? "Exit garden fullscreen" : "Enter garden fullscreen",
  );
  $("#gardenFullscreenIcon").textContent = active ? "⤢" : "⛶";
  $("#gardenFullscreenLabel").textContent = active ? "Exit" : "Fullscreen";
  garden?.resize();
}
async function enterGardenFullscreen() {
  const wrap = $("#gardenWrap");
  try {
    if (wrap.requestFullscreen) {
      await wrap.requestFullscreen();
    } else {
      gardenFallbackFullscreen = true;
      wrap.classList.add("garden-fullscreen-fallback");
      document.body.classList.add("garden-fullscreen-fallback");
    }
    // Orientation locking is supported only by some browsers/devices and usually
    // requires an active fullscreen session. Failure is intentionally non-fatal.
    if (matchMedia("(pointer: coarse)").matches && screen.orientation?.lock) {
      try {
        await screen.orientation.lock("landscape");
      } catch (_) {
        /* browser/device does not allow it */
      }
    }
  } catch (error) {
    // Some mobile browsers do not support element fullscreen. Use an in-page
    // fullscreen fallback while preserving all controls inside #gardenWrap.
    gardenFallbackFullscreen = true;
    wrap.classList.add("garden-fullscreen-fallback");
    document.body.classList.add("garden-fullscreen-fallback");
  }
  syncGardenFullscreenUI();
  requestAnimationFrame(() => garden?.resize());
}
async function exitGardenFullscreen() {
  if (gardenFallbackFullscreen) {
    gardenFallbackFullscreen = false;
    $("#gardenWrap").classList.remove("garden-fullscreen-fallback");
    document.body.classList.remove("garden-fullscreen-fallback");
  }
  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen();
    } catch (_) {
      /* already exited */
    }
  }
  try {
    screen.orientation?.unlock?.();
  } catch (_) {
    /* optional API */
  }
  syncGardenFullscreenUI();
  requestAnimationFrame(() => garden?.resize());
}
gardenFullscreenBtn?.addEventListener("click", () => {
  if (document.fullscreenElement || gardenFallbackFullscreen)
    exitGardenFullscreen();
  else enterGardenFullscreen();
});
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && !gardenFallbackFullscreen) {
    try {
      screen.orientation?.unlock?.();
    } catch (_) {
      /* optional API */
    }
  }
  syncGardenFullscreenUI();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && gardenFallbackFullscreen) exitGardenFullscreen();
});

$("#rangeChips").onclick = (e) => {
  const b = e.target.closest("[data-range]");
  if (!b) return;
  app.range = +b.dataset.range;
  localStorage.setItem("plg-range", app.range);
  refresh();
};
const timeRange = $("#timeRange"),
  liveBtn = $("#liveBtn");
timeRange.oninput = () => {
  garden.manualHour = +timeRange.value;
  liveBtn.classList.remove("active");
  tickClock();
};
liveBtn.onclick = () => {
  garden.manualHour = null;
  liveBtn.classList.add("active");
  tickClock();
};
function tickClock() {
  const h = garden.hour(),
    [ic, label] = phaseOf(h),
    hh = Math.floor(h) % 24,
    mm = Math.floor((h - Math.floor(h)) * 60),
    ap = hh < 12 ? "AM" : "PM",
    h12 = hh % 12 || 12;
  $("#phaseChip").textContent =
    `${ic} ${label} · ${String(h12).padStart(2, "0")}:${String(mm).padStart(2, "0")} ${ap}`;
  if (garden.manualHour == null) timeRange.value = h;
  renderGreeting();
}

/* ----- tooltip ----- */
function showTip(day, cx, cy) {
  const tip = $("#tip");
  if (!day) return show(tip, false);
  const wr = $("#gardenWrap").getBoundingClientRect(),
    dt = new Date(day.date + "T12:00");
  tip.innerHTML = `<b>${dt.toLocaleDateString("en-GB", { weekday: "long", month: "short", day: "numeric" })}</b><br>
  ${day.logged ? `${day.rest ? "🌸 Rest day" : `🕌 ${prayerCount(day)}/5 prayers`}<br>📚 ${hoursToText(day.study)} study · 📵 ${hoursToText(day.screen)} screen<br>🍎 ${day.deeds} deeds · 📖 ${day.quran} pages` : day.rest ? "🌸 Rest day" : "Nothing logged"}`;
  show(tip, true);
  tip.style.left =
    Math.min(wr.width - tip.offsetWidth - 8, Math.max(8, cx - wr.left + 14)) +
    "px";
  tip.style.top = Math.max(8, cy - wr.top - tip.offsetHeight - 10) + "px";
}

/* ----- admin form ----- */
const sliders = [
  {
    id: "study",
    icon: "📚",
    label: "Study / reading",
    min: 0,
    max: 12,
    step: 0.25,
    unit: "h",
  },
  {
    id: "screen",
    icon: "📵",
    label: "Screen time",
    min: 0,
    max: 14,
    step: 0.25,
    unit: "h",
  },
  {
    id: "quran",
    icon: "📖",
    label: "Quran recitation",
    min: 0,
    max: 40,
    step: 1,
    unit: "pages",
  },
];
$("#sliders").innerHTML = sliders
  .map(
    (
      s,
    ) => `<label class="block"><div class="flex justify-between text-xs font-bold uppercase tracking-wide text-slate-500">
  <span>${s.icon} ${s.label}</span><output id="out-${s.id}" class="text-slate-800 dark:text-slate-100 normal-case"></output></div>
  <input id="${s.id}" type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="0" class="w-full accent-emerald-500 mt-1">
  <div id="hint-${s.id}" class="text-xs text-slate-500 min-h-[1rem]"></div></label>`,
  )
  .join("");
$("#prayerChips").innerHTML = PRAYERS.map(
  (
    p,
  ) => `<label class="cursor-pointer"><input type="checkbox" class="peer sr-only" data-prayer="${p.id}">
  <div class="flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-bold ring-1 ring-slate-300 dark:ring-slate-700 bg-white/60 dark:bg-slate-800/60 peer-checked:bg-emerald-500 peer-checked:text-white peer-checked:ring-emerald-500 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-400 transition select-none">
  <span class="text-xl">${p.icon}</span>${p.name}</div></label>`,
).join("");

const restWrap = document.createElement("div");
restWrap.id = "restWrap";
restWrap.className = "hidden";
restWrap.innerHTML = `<label class="rd-row"><input type="checkbox" id="restDay" class="sr-only"><span class="rd-sw" aria-hidden="true"></span><span><b>🌸 Rest day</b><small>Excused from prayer</small></span></label>`;
$("#prayerChips").after(restWrap);
function syncRest() {
  const d = app.draft;
  const g = (getProfile() || {}).gender;
  const can = g === "female" || g === "other" || !!(d && d.rest);
  show(restWrap, can);
  const on = !!(d && d.rest);
  $("#restDay").checked = on;
  $("#prayerChips").classList.toggle("rd-off", on);
  $$("[data-prayer]").forEach((c) => (c.disabled = on));
}
function blankDraft(date) {
  return {
    date,
    prayers: Object.fromEntries(PRAYERS.map((p) => [p.id, false])),
    rest: false,
    study: 0,
    screen: 0,
    deeds: 0,
    quran: 0,
    note: "",
  };
}
function loadDraft(date) {
  const n = normalize(app.days[date], date);
  app.draft = {
    ...blankDraft(date),
    prayers: n.prayers,
    study: n.study,
    screen: n.screen,
    deeds: n.deeds,
    quran: n.quran,
    note: n.note,
    rest: n.rest,
  };
  $("#date").value = date;
  $("#date").max = todayKey();
  syncForm();
  refresh();
}
function syncForm() {
  const d = app.draft;
  if (!d) return;
  $$("[data-prayer]").forEach((c) => (c.checked = d.prayers[c.dataset.prayer]));
  sliders.forEach((s) => {
    $("#" + s.id).value = d[s.id];
  });
  $("#deedVal").textContent = d.deeds;
  $("#note").value = d.note;
  syncRest();
  labels();
}
function hoursToText(h) {
  const total = Math.round((Number(h) || 0) * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  if (total === 0) return "0 m";
  if (hh === 0) return `${mm} m`;
  if (mm === 0) return `${hh} h`;
  return `${hh} h ${mm} m`;
}
function labels() {
  const d = app.draft;
  sliders.forEach(
    (s) =>
      ($("#out-" + s.id).textContent =
        s.id === "study" || s.id === "screen"
          ? hoursToText(d[s.id])
          : `${d[s.id]} ${s.unit}`),
  );
  const sc = d.screen;
  $("#hint-screen").textContent =
    sc <= 2
      ? "Lush and clean 🦋"
      : sc <= 3
        ? "Still tidy 🌿"
        : sc <= 5
          ? "Weeds are sprouting 🌾"
          : "Flowers are wilting 🥀";
  $("#hint-study").textContent =
    d.study >= 3
      ? "The Knowledge Tree is thriving 🌳"
      : d.study > 0
        ? "New leaves are growing 🍃"
        : "";
  $("#hint-quran").textContent =
    d.quran > 0 ? "Blessed rain falls & enriches the river 💧" : "";
}
$("#checkin").addEventListener("input", (e) => {
  const d = app.draft;
  if (!d || e.target.id === "date") return;
  if (e.target.dataset.prayer)
    d.prayers[e.target.dataset.prayer] = e.target.checked;
  else if (sliders.some((s) => s.id === e.target.id))
    d[e.target.id] = +e.target.value;
  else if (e.target.id === "note") d.note = e.target.value;
  else if (e.target.id === "restDay") {
    d.rest = e.target.checked;
    syncRest();
  }
  changed();
});
$("#deedPlus").onclick = () => {
  app.draft.deeds = Math.min(30, app.draft.deeds + 1);
  $("#deedVal").textContent = app.draft.deeds;
  changed();
};
$("#deedMinus").onclick = () => {
  app.draft.deeds = Math.max(0, app.draft.deeds - 1);
  $("#deedVal").textContent = app.draft.deeds;
  changed();
};
$("#date").onchange = async (e) => {
  if (!e.target.value) return;
  await saveNow();
  loadDraft(e.target.value);
};

function changed() {
  labels();
  refresh();
  app.dirty = true;
  $("#saveStatus").textContent = "Saving…";
  clearTimeout(app.saveT);
  app.saveT = setTimeout(saveNow, 600);
}
async function saveNow() {
  clearTimeout(app.saveT);
  if (!app.dirty || !app.draft) return;
  app.dirty = false;
  try {
    await app.adapter.saveDay({ ...app.draft });
    $("#saveStatus").textContent =
      "Saved ✓ " +
      new Date().toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
      });
  } catch (err) {
    app.dirty = true;
    $("#saveStatus").textContent = "Save failed: " + err.message;
  }
}

$("#resetBtn").onclick = async () => {
  if (confirm("Delete ALL garden data on this phone? This cannot be undone.")) {
    await app.adapter.clearAll();
    loadDraft(todayKey());
    toast("Garden cleared");
  }
};

/* ----- profile (first run + edit) ----- */
const profileModal = $("#profileModal");
let profileEditing = false;
function openProfile(editing) {
  const p = getProfile() || {};
  profileEditing = !!editing;
  $("#pName").value = p.name || "";
  $("#pDob").value = p.dob || "";
  $("#pDob").max = todayKey();
  $$('[name="gender"]').forEach((r) => (r.checked = r.value === p.gender));
  $("#profileErr").textContent = "";
  $("#profileTitle").textContent = editing
    ? "Edit your profile"
    : "Welcome to your garden";
  $("#profileSub").textContent = editing
    ? "Update your details any time."
    : "Tell us a little about you. This stays on your phone only.";
  show($("#profileCancel"), editing);
  profileModal.classList.remove("hidden");
  profileModal.classList.add("grid");
  document.body.style.overflow = "hidden";
  setTimeout(() => $("#pName").focus(), 60);
}
function closeProfile() {
  profileModal.classList.add("hidden");
  profileModal.classList.remove("grid");
  document.body.style.overflow = "";
}
$("#profileBtn").onclick = () => openProfile(true);
$("#profileCancel").onclick = closeProfile;
addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    profileEditing &&
    !profileModal.classList.contains("hidden")
  )
    closeProfile();
});
$("#profileForm").onsubmit = (e) => {
  e.preventDefault();
  const name = $("#pName").value.trim(),
    dob = $("#pDob").value,
    gender = ($('[name="gender"]:checked') || {}).value;
  const err = (m) => {
    $("#profileErr").textContent = m;
  };
  if (!name) return err("Please enter your name.");
  if (!dob) return err("Please choose your date of birth.");
  if (dob > todayKey() || dob < "1900-01-01")
    return err("Please enter a valid date of birth.");
  if (!gender) return err("Please select your gender.");
  try {
    saveProfile({ name, dob, gender });
  } catch {
    return err("Could not save on this phone. Is storage full?");
  }
  closeProfile();
  lastGreet = "";
  renderGreeting();
  syncRest();
  toast(profileEditing ? "Profile updated ✓" : `Welcome, ${name} 🌱`);
};

/* ----- greeting (updates itself as the time changes) ----- */
let lastGreet = "";
function renderGreeting() {
  const p = getProfile(),
    now = new Date(),
    g = greetingFor(now.getHours());
  const bday = !!p && p.dob.slice(5) === fmtKey(now).slice(5);
  const text = p ? `${g.text}, ${p.name}` : g.text;
  const sig = text + g.icon + bday;
  if (sig === lastGreet) return;
  lastGreet = sig;
  $("#greeting").textContent = text;
  $("#greetIcon").textContent = g.icon;
  const b = $("#birthday");
  show(b, bday);
  if (bday) b.textContent = `🎂 Happy Birthday, ${p.name}!`;
}

/* ----- routing ----- */
function route() {
  saveNow();
  app.route = location.hash.startsWith("#/admin") ? "admin" : "public";
  show($("#view-public"), app.route === "public");
  show($("#view-admin"), app.route === "admin");
  $("#slot-" + (app.route === "public" ? "public" : "admin")).appendChild(
    $("#gardenWrap"),
  );
  $$("[data-nav]").forEach((a) =>
    a.classList.toggle("active", a.dataset.nav === app.route),
  );
  if (app.route === "admin" && !app.draft) loadDraft(todayKey());
  garden?.resize();
  if (garden) refresh();
  scrollTo(0, 0);
}

/* ==========================================================================
   7. BOOT
   ========================================================================== */
(function boot() {
  app.adapter = new LocalAdapter();
  garden = new Garden($("#garden"), { onHover: showTip });
  app.adapter.subscribe((map) => {
    app.days = map;
    refresh();
  });
  addEventListener("hashchange", route);
  route();
  tickClock();
  setInterval(tickClock, 1000);
  let lastDay = todayKey();
  setInterval(() => {
    if (todayKey() !== lastDay) {
      lastDay = todayKey();
      refresh();
    }
  }, 60000);

  if (!getProfile()) openProfile(false); // প্রথমবার: নাম, জন্মতারিখ, লিঙ্গ
  navigator.storage?.persist?.().catch(() => {}); // ফোনকে বলা: ডেটা যেন নিজে থেকে মুছে না ফেলে
  if ("serviceWorker" in navigator)
    // অফলাইনে চালানোর জন্য
    addEventListener("load", () =>
      navigator.serviceWorker.register("service-worker.js").catch(console.warn),
    );
})();

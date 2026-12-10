import { CONFIG } from "./config.js";
import { weekHealth, SCORE_TEXT } from "./score.js";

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
    this.frameInterval = matchMedia("(pointer: coarse)").matches ? 1000 / 50 : 0;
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
    this.butterflies = Array.from({ length: 7 }, (_, i) => ({
      cx: 0.1 + hash(i, 13) * 0.8,
      cy: 0.62 + hash(i, 14) * 0.28,
      p: hash(i, 15) * 6,
      hue: [330, 45, 200, 280, 20, 160, 60][i],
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
    this.visibilityObserver = new IntersectionObserver((entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      this.isInView = visible;
      if (visible && !this.frameRequest && !document.hidden) {
        this.last = 0;
        this.frameRequest = requestAnimationFrame((ts) => this.frame(ts));
      } else if (!visible && this.frameRequest) {
        cancelAnimationFrame(this.frameRequest);
        this.frameRequest = 0;
      }
    }, { threshold: 0 });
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
    const mobileDpr = matchMedia("(pointer: coarse)").matches ? 1.5 : 2;
    const dpr = Math.min(mobileDpr, devicePixelRatio || 1);
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.sc = clamp(Math.min(this.w / 900, this.h / 520), 0.5, 1.25);
    this.hz = this.h * 0.47;
  }
  pointer(e) {
    const r = this.canvas.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    const hit = [...this.hits]
      .reverse()
      .find((a) => x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1);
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
  }

  frame(ts) {
    this.frameRequest = requestAnimationFrame((t) => this.frame(t));
    if (!this.w || !this.isInView || document.hidden) return;
    // Avoid spending a full render on every display refresh on phones; simulation
    // time is still measured from the previous rendered frame for smooth motion.
    if (this.frameInterval && ts - this.last < this.frameInterval) return;
    const dt = Math.min(0.05, (ts - this.last) / 1000 || 0.016);
    this.last = ts;
    this.t += dt;
    const { ctx, w, h } = this;
    const hour = this.hour(),
      sky = skyAt(hour);
    this.update(dt, sky);
    this.today = todayKey();
    this.glowPts.length = 0;
    this.hits.length = 0;
    this.boatLantern = null;
    this.eyeGlows.length = 0;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    this.drawHills();
    this.drawGround();
    this.drawRiverAndBoat();
    this.drawCows();
    this.drawGoats();
    this.drawHens();
    this.drawNightAnimals();
    this.drawTree();
    this.drawFx(dt);
    this.drawRows();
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
  drawBat(x, y, f, sc) {
    const { ctx, t } = this,
      s = f.s * sc * 3.6;
    const flap = Math.sin(t * f.flap + f.p);
    const wy = -s * (0.95 + 0.85 * flap),
      ty = -s * (0.1 + 1.25 * flap);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(f.dir * 0.08 + Math.sin(t * 2.3 + f.p) * 0.06);
    ctx.fillStyle = "#080a14";
    ctx.strokeStyle = "rgba(165,180,230,.4)";
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    // ১) কান + মাথা (সবচেয়ে সামনে)
    [-1, 1].forEach((sd) => {
      ctx.beginPath();
      ctx.moveTo(sd * 0.15 * s, -2 * s);
      ctx.lineTo(sd * 0.75 * s, -3.1 * s);
      ctx.lineTo(sd * 0.95 * s, -1.8 * s);
      ctx.closePath();
      ctx.fill();
    });
    ell(ctx, 0, -1.3 * s, 0.85 * s, 0.8 * s);
    ctx.fill();
    ctx.stroke();
    // ২) শরীর
    ell(ctx, 0, 0.6 * s, 0.95 * s, 1.7 * s);
    ctx.fill();
    ctx.stroke();
    // ৩) ডানা (সবার পেছনে)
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
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "rgba(230,225,200,.25)";
    // ১) চোখ ও ঠোঁট (সবচেয়ে সামনে)
    ctx.fillStyle = "#14110d";
    [-1, 1].forEach((sd) => {
      ell(ctx, sd * 0.8 * s, -1.9 * s, 0.5 * s, 0.55 * s);
      ctx.fill();
    });
    ctx.fillStyle = "#d8b04c";
    ctx.beginPath();
    ctx.moveTo(-0.28 * s, -1.3 * s);
    ctx.lineTo(0.28 * s, -1.3 * s);
    ctx.lineTo(0, -0.6 * s);
    ctx.closePath();
    ctx.fill();
    // ২) মুখের গোল ডিস্ক
    ctx.fillStyle = "#f7f2e6";
    [-1, 1].forEach((sd) => {
      ell(ctx, sd * 0.8 * s, -1.85 * s, 1.05 * s, 1.2 * s);
      ctx.fill();
    });
    // ৩) মাথা
    ctx.fillStyle = "#e4dcc7";
    ell(ctx, 0, -1.9 * s, 1.9 * s, 1.7 * s);
    ctx.fill();
    // ৪) শরীর ও লেজ
    ell(ctx, 0, 1.2 * s, 1.7 * s, 2.5 * s);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-1.1 * s, 3.1 * s);
    ctx.lineTo(-0.9 * s, 5.2 * s);
    ctx.lineTo(0.9 * s, 5.2 * s);
    ctx.lineTo(1.1 * s, 3.1 * s);
    ctx.closePath();
    ctx.fill();
    // ৫) ডানা (সবার পেছনে)
    ctx.fillStyle = "#bfa982";
    [-1, 1].forEach((sd) => this.flyWing(sd, s, wy, ty, 6.4, 0.7));
    ctx.restore();
  }

  drawSky(sky, hour) {
    const { ctx, w, h, hz, sc, t } = this,
      night = clamp((0.72 - sky.amb) / 0.4);
    // clouds
    const cc = mix([70, 80, 120], [255, 255, 255], sky.amb),
      gray = mix(cc, [140, 146, 158], this.wilt * 0.7);
    const nC = 3 + Math.round(this.wilt * 3);
    for (let i = 0; i < nC; i++) {
      const c = this.clouds[i],
        x = (((c.x + t * c.v) % 1.3) - 0.15) * w,
        y = c.y * h,
        s = c.s * sc * 38;
      ctx.fillStyle = rgb(gray, 0.85);
      [
        [0, 0, 1],
        [0.9, 0.15, 0.8],
        [-0.9, 0.2, 0.7],
        [0.3, -0.35, 0.8],
      ].forEach(([dx, dy, k]) => {
        ell(ctx, x + dx * s, y + dy * s, s * k * 1.1, s * k * 0.7);
        ctx.fill();
      });
    }
    // sun
    const sp = (hour - 5.8) / 13;
    if (sp >= 0 && sp <= 1) {
      const x = w * (0.08 + 0.84 * sp),
        y = hz * 0.95 - Math.sin(Math.PI * sp) * hz * 0.8,
        hi = Math.sin(Math.PI * sp);
      const col = mix([255, 140, 70], [255, 238, 160], hi),
        g = ctx.createRadialGradient(x, y, 0, x, y, 130 * sc);
      g.addColorStop(0, rgb(col, 0.55 * clamp(hi * 3)));
      g.addColorStop(1, rgb(col, 0));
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
      const g = ctx.createRadialGradient(x, y, 0, x, y, 90 * sc);
      g.addColorStop(0, `rgba(190,205,255,${0.4 * a})`);
      g.addColorStop(1, "rgba(190,205,255,0)");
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
    const g = ctx.createLinearGradient(0, 0, 0, hz + 10);
    g.addColorStop(0, rgb(sky.top));
    g.addColorStop(1, rgb(sky.bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, hz + 12);
  }

  drawHills() {
    const { ctx, w, hz, sc } = this,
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

    // Distant village tree-clumps & tiny thatched huts on the far river bank
    const hutCol = hsl(32, 32, 42),
      roofCol = hsl(28, 38, 30),
      treeCol = hsl(136 - wl * 35, 36, 40);
    [0.14, 0.78, 0.85].forEach((rx, i) => {
      const hx = w * rx,
        hy = hz - 2 * sc;
      // tree bush behind hut
      ctx.fillStyle = treeCol;
      ell(ctx, hx - 12 * sc, hy - 5 * sc, 12 * sc, 8 * sc);
      ctx.fill();
      ell(ctx, hx + 13 * sc, hy - 4 * sc, 10 * sc, 7 * sc);
      ctx.fill();
      // hut wall
      ctx.fillStyle = hutCol;
      ctx.fillRect(hx - 8 * sc, hy - 6 * sc, 16 * sc, 7 * sc);
      // pitched village roof (চালা)
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(hx - 11 * sc, hy - 6 * sc);
      ctx.lineTo(hx, hy - 12 * sc);
      ctx.lineTo(hx + 11 * sc, hy - 6 * sc);
      ctx.closePath();
      ctx.fill();
    });
  }

  drawGround() {
    const { ctx, w, h, hz, sc, t } = this,
      wl = this.wilt;
    const g = ctx.createLinearGradient(0, hz, 0, h);
    g.addColorStop(0, hsl(128 - wl * 38, 42 - wl * 12, 52));
    g.addColorStop(1, hsl(138 - wl * 42, 44 - wl * 14, 32));
    ctx.fillStyle = g;
    ctx.fillRect(0, hz, w, h - hz + 1);
    const n = 75 + Math.round(this.lush * 95);
    ctx.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const yn = hash(i, 32);
      if (yn < 0.24) continue; // keep grass blades out of the river band
      const x = hash(i, 31) * w,
        y = hz + (h - hz) * yn,
        s = sc * (0.45 + 0.7 * yn);
      const sw = Math.sin(t * 1.5 + i) * 2 * s;
      ctx.strokeStyle = hsl(122 - wl * 40, 46 - wl * 12, 26 + yn * 12);
      ctx.lineWidth = Math.max(1, 1.3 * s);
      ctx.beginPath();
      for (let k = -1; k <= 1; k++) {
        ctx.moveTo(x + k * 2 * s, y);
        ctx.quadraticCurveTo(
          x + k * 2 * s,
          y - 6 * s,
          x + k * 3 * s + sw,
          y - (9 + hash(i, 40 + k) * 5) * s,
        );
      }
      ctx.stroke();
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

    const wg = ctx.createLinearGradient(0, ry0, 0, ry1);
    wg.addColorStop(0, p > 0.35 ? "#89d4f5" : "#9acde3");
    wg.addColorStop(0.55, p > 0.35 ? "#48a9db" : "#65a8c9");
    wg.addColorStop(1, "#2f82b5");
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

      // Tail fin
      ctx.fillStyle = f.col.fin;
      ctx.beginPath();
      ctx.moveTo(-fs * 0.85, 0);
      ctx.lineTo(-fs * 1.55, -fs * 0.55 + wag * fs);
      ctx.lineTo(-fs * 1.4, wag * fs * 0.5);
      ctx.lineTo(-fs * 1.55, fs * 0.55 + wag * fs);
      ctx.closePath();
      ctx.fill();

      // Dorsal fin
      ctx.beginPath();
      ctx.moveTo(-fs * 0.2, -fs * 0.42);
      ctx.lineTo(fs * 0.1, -fs * 0.78);
      ctx.lineTo(fs * 0.35, -fs * 0.38);
      ctx.closePath();
      ctx.fill();

      // Fish body
      ctx.fillStyle = f.col.body;
      ell(ctx, 0, 0, fs, fs * 0.46);
      ctx.fill();

      // Lighter belly highlight
      ctx.fillStyle = f.col.belly;
      ell(ctx, fs * 0.08, fs * 0.14, fs * 0.72, fs * 0.22);
      ctx.fill();

      // Eye
      ctx.fillStyle = "#1e293b";
      ell(ctx, fs * 0.58, -fs * 0.1, fs * 0.11, fs * 0.11);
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
    // Riverbank reeds (কাশবন / নলখাগড়া) swaying gently
    ctx.strokeStyle = hsl(112 - this.wilt * 40, 44, 30);
    ctx.lineWidth = 1.5 * sc;
    ctx.lineCap = "round";
    [0.06, 0.31, 0.92].forEach((rx, gIdx) => {
      const baseX = w * rx,
        baseY = ry1 + 2 * sc;
      for (let i = 0; i < 5; i++) {
        const x = baseX + (i - 2) * 3.5 * sc;
        const sw = Math.sin(t * 1.5 + gIdx + i * 0.7) * 2.5 * sc;
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.quadraticCurveTo(
          x,
          baseY - 9 * sc,
          x + sw,
          baseY - (16 + (i % 3) * 3) * sc,
        );
        ctx.stroke();
      }
    });

    // Moored Village Boat (বাঁধা নৌকা) gently swaying in the wind & ripples
    const postX = w * 0.13;
    const postY = ry0 + rH * 0.34;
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
    const bowX = boatX - Math.cos(tilt) * 33 * sc;
    const bowY = boatY - Math.sin(tilt) * 33 * sc - 5 * sc;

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

    // Arched bamboo canopy (নৌকার ছই)
    ctx.fillStyle = "#c89d66";
    ctx.beginPath();
    ctx.moveTo(-12 * sc, -2 * sc);
    ctx.quadraticCurveTo(0, -18 * sc, 13 * sc, -2 * sc);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#8c6239";
    ctx.lineWidth = 1.2 * sc;
    ctx.stroke();
    // Canopy ribs
    ctx.beginPath();
    ctx.moveTo(-4 * sc, -2 * sc);
    ctx.quadraticCurveTo(-2 * sc, -13 * sc, -3 * sc, -9.5 * sc);
    ctx.moveTo(5 * sc, -2 * sc);
    ctx.quadraticCurveTo(4 * sc, -13 * sc, 4.5 * sc, -9.2 * sc);
    ctx.stroke();

    // Boat wooden hull (গলুই সহ নৌকার খোল)
    ctx.fillStyle = "#4a2e1b";
    ctx.beginPath();
    ctx.moveTo(-34 * sc, -6 * sc); // pointed bow
    ctx.quadraticCurveTo(-18 * sc, 7 * sc, 0, 7 * sc);
    ctx.quadraticCurveTo(18 * sc, 7 * sc, 34 * sc, -6 * sc); // pointed stern
    ctx.quadraticCurveTo(16 * sc, -1 * sc, 0, -1 * sc);
    ctx.quadraticCurveTo(-16 * sc, -1 * sc, -34 * sc, -6 * sc);
    ctx.closePath();
    ctx.fill();

    // Gunwale trim highlight
    ctx.strokeStyle = "#7a4e2d";
    ctx.lineWidth = 1.3 * sc;
    ctx.beginPath();
    ctx.moveTo(-33 * sc, -5.5 * sc);
    ctx.quadraticCurveTo(0, 0, 33 * sc, -5.5 * sc);
    ctx.stroke();

    // Resting oar (বৈঠা)
    ctx.strokeStyle = "#9c6b3e";
    ctx.lineWidth = 1.5 * sc;
    ctx.beginPath();
    ctx.moveTo(10 * sc, -2 * sc);
    ctx.lineTo(25 * sc, 5 * sc);
    ctx.stroke();

    // Save world position of tiny hanging lantern at the front of the canopy for night glow
    const lxLocal = -11 * sc,
      lyLocal = -7 * sc;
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
    this.ducks.forEach((d) => {
      const s = d.s * sc * 5.8;
      const x = d.x * w;
      const y = ry0 + rH * d.y + Math.sin(t * d.bobSpd + d.p) * 0.9 * sc;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 1.1 + d.p) * 0.03);
      ctx.scale(d.face, 1);

      // ripple ring at the waterline
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 1;
      ell(ctx, 0.1 * s, 0.4 * s, 2.2 * s, 0.32 * s);
      ctx.stroke();

      // tail
      ctx.fillStyle = d.col.body;
      ctx.beginPath();
      ctx.moveTo(-1.2 * s, -0.7 * s);
      ctx.lineTo(-2.1 * s, -1.15 * s);
      ctx.lineTo(-1.5 * s, -0.1 * s);
      ctx.closePath();
      ctx.fill();

      // body
      ell(ctx, 0, -0.3 * s, 1.6 * s, 0.78 * s);
      ctx.fill();

      // wing
      ctx.fillStyle = d.col.wing;
      ell(ctx, -0.25 * s, -0.42 * s, 0.95 * s, 0.42 * s, -0.12);
      ctx.fill();

      // neck & head
      const hb = Math.sin(t * 2.4 + d.p) * 0.06 * s; // tiny head bob
      ctx.fillStyle = d.col.head;
      ell(ctx, 1.1 * s, -1.0 * s, 0.38 * s, 0.72 * s, 0.3);
      ctx.fill();
      ell(ctx, 1.4 * s + hb, -1.75 * s, 0.5 * s, 0.43 * s);
      ctx.fill();

      // beak
      ctx.fillStyle = "#f2a53a";
      ctx.beginPath();
      ctx.moveTo(1.8 * s + hb, -1.88 * s);
      ctx.lineTo(2.45 * s + hb, -1.65 * s);
      ctx.lineTo(1.8 * s + hb, -1.5 * s);
      ctx.closePath();
      ctx.fill();

      // eye
      ctx.fillStyle = "#1e293b";
      ell(ctx, 1.6 * s + hb, -1.85 * s, 0.1 * s, 0.1 * s);
      ctx.fill();

      ctx.restore();
    });
    ctx.restore();
  }
  /* ---------- Goats in the meadow (day only) ---------- */
  drawGoats() {
    const { ctx, w, h, hz, sc, t } = this;
    const list = this.goats.filter((c) => !c.gone).sort((a, b) => a.y - b.y);
    list.forEach((c) => {
      const cx = c.x * w,
        cy = hz + (h - hz) * c.y,
        s = c.s * sc * 0.95;
      const moving =
        c.state === "walk" || c.state === "enter" || c.state === "leave";
      const swing = moving ? Math.sin(c.walkP) * 0.42 : 0;
      const bob = moving ? Math.abs(Math.sin(c.walkP)) * 1.2 * s : 0;
      const tail = Math.sin(t * 5 + c.id) * 0.2;

      ctx.save();
      ctx.translate(cx, cy - bob);
      ctx.scale(c.dir, 1);
      ctx.lineCap = "round";

      // ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ell(ctx, 0, 12 * s + bob, 15 * s, 3.4 * s);
      ctx.fill();

      const leg = (lx, ang, far) => {
        ctx.save();
        ctx.translate(lx * s, 3 * s);
        ctx.rotate(ang);
        ctx.lineWidth = 2.2 * s;
        ctx.strokeStyle = c.coat;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 8.5 * s);
        ctx.stroke();
        if (far) {
          ctx.strokeStyle = "rgba(0,0,0,0.25)";
          ctx.stroke();
        }
        ctx.fillStyle = "#2d241e";
        ctx.fillRect(-1.2 * s, 7.4 * s, 2.4 * s, 1.6 * s); // hoof
        ctx.restore();
      };
      leg(-8, -swing, true);
      leg(8, swing, true);

      // short upturned tail
      ctx.save();
      ctx.translate(-11 * s, -3 * s);
      ctx.rotate(-0.6 + tail);
      ctx.strokeStyle = c.coat;
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -5 * s);
      ctx.stroke();
      ctx.restore();

      // body + patch
      ctx.fillStyle = c.coat;
      ell(ctx, 0, 0, 12 * s, 6 * s);
      ctx.fill();
      ctx.fillStyle = c.mark;
      ell(ctx, -3 * s, -1.5 * s, 4.5 * s, 2.8 * s, 0.2);
      ctx.fill();

      leg(-9, swing, false);
      leg(8.5, -swing, false);

      // neck & head (lowers when grazing)
      const rot =
        c.headDown * 1.3 +
        (c.state === "graze" ? Math.sin(t * 7 + c.id) * 0.04 : 0);
      ctx.save();
      ctx.translate(9 * s, -2 * s);
      ctx.rotate(rot);
      // neck
      ctx.strokeStyle = c.coat;
      ctx.lineWidth = 4.4 * s;
      ctx.beginPath();
      ctx.moveTo(0, 1 * s);
      ctx.lineTo(7 * s, -8 * s);
      ctx.stroke();
      // horn (swept back)
      ctx.strokeStyle = "#d8cdb2";
      ctx.lineWidth = 1.3 * s;
      ctx.beginPath();
      ctx.moveTo(7.3 * s, -11.3 * s);
      ctx.quadraticCurveTo(6 * s, -15.5 * s, 1.8 * s, -15.8 * s);
      ctx.stroke();
      // head
      ctx.fillStyle = c.coat;
      ell(ctx, 8.5 * s, -9.5 * s, 4.2 * s, 2.7 * s, 0.45);
      ctx.fill();
      // ear
      ctx.fillStyle = c.mark;
      ell(ctx, 5.4 * s, -10.6 * s, 2.6 * s, 1 * s, -0.45);
      ctx.fill();
      // muzzle
      ctx.fillStyle = "#dcc7b2";
      ell(ctx, 12 * s, -8.3 * s, 1.9 * s, 1.6 * s, 0.45);
      ctx.fill();
      // beard
      ctx.fillStyle = c.mark;
      ctx.beginPath();
      ctx.moveTo(9.6 * s, -7.4 * s);
      ctx.lineTo(8.8 * s, -4.4 * s);
      ctx.lineTo(11 * s, -6.6 * s);
      ctx.closePath();
      ctx.fill();
      // eye
      ctx.fillStyle = "#1e1b18";
      ell(ctx, 8.6 * s, -10.3 * s, 0.7 * s, 0.7 * s);
      ctx.fill();
      ctx.restore();

      // grass tuft at the mouth while grazing
      if (c.headDown > 0.75) {
        const gx = 20 * s,
          gy = 11.5 * s;
        ctx.strokeStyle = hsl(118 - this.wilt * 40, 50, 32);
        ctx.lineWidth = 1.2 * s;
        ctx.beginPath();
        ctx.moveTo(gx - 2 * s, gy);
        ctx.lineTo(gx - 3.5 * s, gy - 4 * s);
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + 1 * s, gy - 4.5 * s);
        ctx.moveTo(gx + 2 * s, gy);
        ctx.lineTo(gx + 3.5 * s, gy - 3.5 * s);
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  /* ---------- Hens pecking in the meadow (day only) ---------- */
  drawHens() {
    const { ctx, w, h, hz, sc, t } = this;
    const list = this.hens.filter((c) => !c.gone).sort((a, b) => a.y - b.y);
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

      // ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ell(ctx, 0, 6.3 * s + bob, 6.5 * s, 1.5 * s);
      ctx.fill();

      // legs
      const leg = (lx, ang) => {
        ctx.save();
        ctx.translate(lx * s, 2.4 * s);
        ctx.rotate(ang);
        ctx.strokeStyle = "#e0a030";
        ctx.lineWidth = Math.max(1, 1 * s);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 3.7 * s);
        ctx.lineTo(1.5 * s, 3.7 * s);
        ctx.stroke();
        ctx.restore();
      };
      leg(-1.2, -step);
      leg(1.8, step);

      // tail feathers
      ctx.fillStyle = c.tail;
      ell(ctx, -6 * s, -2.6 * s, 3.3 * s, 2 * s, -0.8);
      ctx.fill();
      ell(ctx, -6.4 * s, -1.2 * s, 3 * s, 1.6 * s, -0.4);
      ctx.fill();

      // body + wing
      ctx.fillStyle = c.body;
      ell(ctx, 0, 0, 6.2 * s, 4.4 * s);
      ctx.fill();
      ctx.fillStyle = c.wing;
      ell(ctx, -0.8 * s, 0.5 * s, 3.7 * s, 2.4 * s, 0.15);
      ctx.fill();

      // neck & head (dips when pecking)
      ctx.save();
      ctx.translate(4 * s, -0.8 * s);
      ctx.rotate(rot);
      ctx.fillStyle = c.body;
      ell(ctx, 1.2 * s, -2.6 * s, 1.8 * s, 3.2 * s, -0.2);
      ctx.fill();
      ell(ctx, 2.5 * s, -5.5 * s, 2 * s, 1.8 * s);
      ctx.fill();
      // comb
      ctx.fillStyle = c.comb;
      ell(ctx, 1.4 * s, -7 * s, 0.8 * s, 0.8 * s);
      ctx.fill();
      ell(ctx, 2.2 * s, -7.3 * s, 0.95 * s, 0.95 * s);
      ctx.fill();
      ell(ctx, 3.1 * s, -7.1 * s, 0.85 * s, 0.85 * s);
      ctx.fill();
      // wattle
      ell(ctx, 4 * s, -3.9 * s, 0.7 * s, 1.1 * s);
      ctx.fill();
      // beak
      ctx.fillStyle = "#f0a935";
      ctx.beginPath();
      ctx.moveTo(4.1 * s, -5.6 * s);
      ctx.lineTo(6 * s, -4.9 * s);
      ctx.lineTo(4.1 * s, -4.3 * s);
      ctx.closePath();
      ctx.fill();
      // eye
      ctx.fillStyle = "#1e1b18";
      ell(ctx, 3.3 * s, -5.9 * s, 0.45 * s, 0.45 * s);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    });
  }
  /* ---------- Grazing & Walking Cows in the Meadow ---------- */
  drawCows() {
    const { ctx, w, h, hz, sc, t } = this;
    // Sort by y so closer cows overlap farther ones naturally (গোয়ালে থাকা গরু আঁকা হয় না)
    const sorted = this.cows.filter((c) => !c.gone).sort((a, b) => a.y - b.y);

    sorted.forEach((c) => {
      const cx = c.x * w;
      const cy = hz + (h - hz) * c.y;
      const s = c.s * sc * 0.95;
      const moving =
        c.state === "walk" || c.state === "enter" || c.state === "leave";
      const walkSwing = moving ? Math.sin(c.walkP) * 0.38 : 0;
      const bodyBob = moving ? Math.abs(Math.sin(c.walkP)) * 1.4 * s : 0;
      const tailWag = Math.sin(t * 2.8 + c.id * 2.1) * 0.28;

      ctx.save();
      ctx.translate(cx, cy - bodyBob);
      ctx.scale(c.dir, 1);

      // Soft ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
      ell(ctx, 0, 14 * s + bodyBob, 19 * s, 4 * s);
      ctx.fill();

      // Back legs (far side)
      ctx.strokeStyle = c.coat;
      ctx.lineWidth = 2.8 * s;
      ctx.lineCap = "round";
      const legDraw = (lx, ang, darker) => {
        ctx.save();
        ctx.translate(lx, 4 * s);
        ctx.rotate(ang);
        ctx.strokeStyle = darker ? "rgba(0,0,0,0.22)" : c.coat;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 10 * s);
        ctx.stroke();
        if (!darker) {
          ctx.fillStyle = "#2d241e";
          ctx.fillRect(-1.4 * s, 8.8 * s, 2.8 * s, 1.8 * s); // hoof
        }
        ctx.restore();
      };
      // Far legs
      legDraw(-10 * s, -walkSwing, false);
      legDraw(10 * s, walkSwing, false);
      legDraw(-10 * s, -walkSwing, true);
      legDraw(10 * s, walkSwing, true);

      // Swishing tail
      ctx.save();
      ctx.translate(-15 * s, -3 * s);
      ctx.rotate(tailWag);
      ctx.strokeStyle = c.coat;
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-3 * s, 6 * s, -1.5 * s, 11 * s);
      ctx.stroke();
      ctx.fillStyle = "#3b2f26";
      ell(ctx, -1.5 * s, 11.5 * s, 1.5 * s, 2.5 * s);
      ctx.fill();
      ctx.restore();

      // Main torso
      ctx.fillStyle = c.coat;
      ell(ctx, 0, 0, 16.5 * s, 8.5 * s);
      ctx.fill();

      // Desi shoulder hump (কুঁজ)
      ell(ctx, 9 * s, -6.5 * s, 5.5 * s, 3.8 * s, -0.2);
      ctx.fill();

      // Natural patches if spotted cow
      if (c.isSpotted) {
        ctx.fillStyle = c.spot;
        ell(ctx, -4 * s, -1.5 * s, 5.5 * s, 4 * s, 0.3);
        ctx.fill();
        ell(ctx, 5 * s, 1.5 * s, 4 * s, 3 * s, -0.2);
        ctx.fill();
      }

      // Near legs
      legDraw(-12 * s, walkSwing, false);
      legDraw(11 * s, -walkSwing, false);

      // Neck & Head (rotates down smoothly when grazing)
      const headRot =
        c.headDown * 0.72 +
        (c.state === "graze" ? Math.sin(t * 7 + c.id) * 0.04 : 0);
      ctx.save();
      ctx.translate(12 * s, -2 * s);
      ctx.rotate(headRot);

      // Neck
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-2 * s, 4 * s);
      ctx.lineTo(8 * s, -3 * s);
      ctx.lineTo(9 * s, -9 * s);
      ctx.lineTo(-3 * s, -4 * s);
      ctx.closePath();
      ctx.fill();

      // Head
      ell(ctx, 11 * s, -6.5 * s, 5.8 * s, 4.2 * s, 0.25);
      ctx.fill();

      // Pale muzzle
      ctx.fillStyle = "#f2d5c4";
      ell(ctx, 15.2 * s, -5.2 * s, 2.6 * s, 2.8 * s, 0.2);
      ctx.fill();

      // Small horn & ear
      ctx.strokeStyle = "#e6dec8";
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.moveTo(8 * s, -9.8 * s);
      ctx.quadraticCurveTo(7 * s, -13.5 * s, 9.5 * s, -14 * s);
      ctx.stroke();
      ctx.fillStyle = c.coat;
      ell(ctx, 7.2 * s, -8.2 * s, 2.8 * s, 1.4 * s, -0.5);
      ctx.fill();

      // Gentle eye
      ctx.fillStyle = "#1e1b18";
      ell(ctx, 11.5 * s, -7.4 * s, 0.95 * s, 0.95 * s);
      ctx.fill();

      ctx.restore();

      // Little tuft of grass around mouth while grazing
      if (c.headDown > 0.75) {
        const gx = 23 * s,
          gy = 13 * s;
        ctx.strokeStyle = hsl(118 - this.wilt * 40, 50, 32);
        ctx.lineWidth = 1.3 * s;
        ctx.beginPath();
        ctx.moveTo(gx - 2 * s, gy);
        ctx.lineTo(gx - 4 * s, gy - 4 * s);
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + 1 * s, gy - 5 * s);
        ctx.moveTo(gx + 2 * s, gy);
        ctx.lineTo(gx + 4 * s, gy - 3.5 * s);
        ctx.stroke();
      }

      ctx.restore();
    });
  }

  /* ---------- রাতের মাঠে শেয়াল (fox) ও গন্ধগোকুল (civet) ---------- */
  drawNightAnimals() {
    const { ctx, w, h, hz, sc } = this;
    const list = this.nocturnals
      .filter((a) => !a.gone)
      .sort((p, q) => p.y - q.y);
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
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ell(ctx, 0, 11.8 * s + bob, 14 * s, 3.2 * s);
    ctx.fill();
    const leg = (lx, ang, far) => {
      ctx.save();
      ctx.translate(lx * s, 3 * s);
      ctx.rotate(ang);
      ctx.strokeStyle = far ? "#24180f" : "#33231a";
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 8.8 * s);
      ctx.stroke();
      ctx.restore();
    };
    leg(-8, -swing, true);
    leg(8.5, swing, true);
    // ঝাঁকড়া লেজ, ডগা সাদা
    const wag =
      Math.sin(t * 2.3 + a.id * 1.7) * 0.1 +
      (moving ? Math.sin(a.walkP * 0.5) * 0.07 : 0);
    ctx.save();
    ctx.translate(-10 * s, -1.5 * s);
    ctx.rotate(-0.2 + wag);
    ctx.fillStyle = c;
    ell(ctx, -9 * s, 0, 9.5 * s, 3.8 * s);
    ctx.fill();
    ctx.fillStyle = a.tip;
    ell(ctx, -16.3 * s, 0, 2.8 * s, 2.1 * s);
    ctx.fill();
    ctx.restore();
    // শরীর + হালকা পেট
    ctx.fillStyle = c;
    ell(ctx, 0, 0, 12 * s, 5.4 * s);
    ctx.fill();
    ctx.fillStyle = a.belly;
    ell(ctx, 1 * s, 3 * s, 7.5 * s, 2.2 * s);
    ctx.fill();
    leg(-9.5, swing, false);
    leg(7.5, -swing, false);
    // মাথা (তোলে/নামায়)
    ctx.save();
    ctx.translate(10 * s, (-2.5 + a.drop) * s);
    ctx.rotate(a.head);
    ctx.fillStyle = c;
    ell(ctx, -1 * s, 1.2 * s, 6 * s, 4.4 * s, -0.4);
    ctx.fill(); // গলা
    ell(ctx, 3 * s, -1.5 * s, 5.2 * s, 4 * s, 0.1);
    ctx.fill(); // খুলি
    ctx.beginPath();
    ctx.moveTo(5 * s, -4.3 * s);
    ctx.lineTo(13.6 * s, -1.1 * s);
    ctx.lineTo(5.5 * s, 1.7 * s);
    ctx.closePath();
    ctx.fill(); // মুখ
    ctx.fillStyle = a.belly;
    ctx.beginPath();
    ctx.moveTo(3.5 * s, 0.8 * s);
    ctx.lineTo(12.4 * s, -0.5 * s);
    ctx.lineTo(6 * s, 2.5 * s);
    ctx.closePath();
    ctx.fill(); // ফ্যাকাশে চোয়াল
    ctx.fillStyle = "#17100c";
    ell(ctx, 13.5 * s, -1.2 * s, 1.15 * s, 1 * s);
    ctx.fill(); // নাক
    const tw =
      Math.sin(t * 3.1 + a.id * 2.2) * 0.05 * (a.state === "look" ? 2.6 : 1); // কান নড়ে
    ctx.fillStyle = "#7d3a17";
    ctx.save();
    ctx.translate(3.6 * s, -4.6 * s);
    ctx.rotate(-tw);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1.6 * s, -6.6 * s);
    ctx.lineTo(4.2 * s, 0.6 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = c;
    ctx.save();
    ctx.translate(0.4 * s, -4.4 * s);
    ctx.rotate(tw);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-0.4 * s, -7.2 * s);
    ctx.lineTo(4 * s, -0.8 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#2a1a12";
    ctx.beginPath();
    ctx.moveTo(0.8 * s, -1.2 * s);
    ctx.lineTo(0.2 * s, -5.6 * s);
    ctx.lineTo(3 * s, -1.4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#120c08";
    ell(ctx, 6.1 * s, -2.6 * s, 1 * s, 0.75 * s, 0.25);
    ctx.fill(); // চোখ
    ctx.restore();
    const th = a.head,
      ex = 6.1,
      ey = -2.6;
    return [
      (10 + ex * Math.cos(th) - ey * Math.sin(th)) * s,
      (-2.5 + a.drop + ex * Math.sin(th) + ey * Math.cos(th)) * s,
    ];
  }
  /** গন্ধগোকুল: লম্বাটে নিচু শরীর, কালো ফোঁটা, ডোরাকাটা লেজ, মুখে কালো মাস্ক। */
  drawCivet(a, s, swing, bob, moving) {
    const { ctx, t } = this,
      c = a.coat;
    ctx.lineCap = "round";
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ell(ctx, 0, 8.6 * s + bob, 15 * s, 2.8 * s);
    ctx.fill();
    const leg = (lx, ang) => {
      ctx.save();
      ctx.translate(lx * s, 2.5 * s);
      ctx.rotate(ang);
      ctx.strokeStyle = "#2b2521";
      ctx.lineWidth = 2.1 * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 5.8 * s);
      ctx.stroke();
      ctx.restore();
    };
    leg(-9, -swing);
    leg(9, swing);
    // বলয়-দাগ কাটা লম্বা লেজ
    const sway =
      Math.sin(t * 1.8 + a.id * 2) * 2.2 * s +
      (moving ? Math.sin(a.walkP * 0.5) * 1.2 * s : 0);
    ctx.save();
    ctx.translate(-12 * s, -1 * s);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-10 * s, -4 * s + sway, -23 * s, 1.5 * s + sway * 0.7);
    ctx.strokeStyle = c;
    ctx.lineWidth = 3.2 * s;
    ctx.stroke();
    ctx.lineCap = "butt";
    ctx.strokeStyle = "#37302a";
    ctx.setLineDash([2.2 * s, 2.8 * s]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#37302a";
    ell(ctx, -23 * s, 1.5 * s + sway * 0.7, 1.5 * s, 1.7 * s);
    ctx.fill();
    ctx.restore();
    // শরীর, পিঠের দাগ, ফোঁটা
    ctx.fillStyle = c;
    ell(ctx, 0, 0, 13 * s, 4.6 * s);
    ctx.fill();
    ctx.strokeStyle = "#4a4238";
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.moveTo(-10 * s, -3 * s);
    ctx.quadraticCurveTo(0, -4.6 * s, 10 * s, -3.1 * s);
    ctx.stroke();
    ctx.fillStyle = "#463e35";
    [
      [-7, -0.8],
      [-3.5, 1.4],
      [0.5, -1.4],
      [4.5, 1],
      [8, -1],
      [-1, -2.8],
    ].forEach(([x, y]) => {
      ell(ctx, x * s, y * s, 1.1 * s, 1 * s);
      ctx.fill();
    });
    leg(-10.5, swing);
    leg(10, -swing);
    // মাথা
    ctx.save();
    ctx.translate(11.5 * s, (-1.2 + a.drop) * s);
    ctx.rotate(a.head);
    ctx.fillStyle = c;
    ell(ctx, -1 * s, 0.8 * s, 5.5 * s, 3.6 * s, -0.3);
    ctx.fill(); // গলা
    ell(ctx, 3 * s, -0.8 * s, 4.8 * s, 3.4 * s);
    ctx.fill(); // খুলি
    ctx.beginPath();
    ctx.moveTo(5 * s, -2.9 * s);
    ctx.lineTo(12 * s, -0.3 * s);
    ctx.lineTo(5.5 * s, 1.8 * s);
    ctx.closePath();
    ctx.fill(); // সরু মুখ
    ctx.fillStyle = "#2a2420";
    ell(ctx, 5.2 * s, -1.2 * s, 3.4 * s, 1.7 * s, 0.12);
    ctx.fill(); // কালো মাস্ক
    ctx.fillStyle = "#eee8da";
    ell(ctx, 5.4 * s, -2.7 * s, 1.1 * s, 0.7 * s, 0.3);
    ctx.fill(); // ভুরুর সাদা দাগ
    ell(ctx, 7 * s, 0.5 * s, 1.3 * s, 0.8 * s, 0.2);
    ctx.fill(); // নাকের পাশে সাদা দাগ
    ctx.fillStyle = "#17120f";
    ell(ctx, 11.9 * s, -0.4 * s, 1 * s, 0.9 * s);
    ctx.fill(); // নাক
    ctx.fillStyle = "#4a4238";
    ell(ctx, 1.3 * s, -3.6 * s, 1.5 * s, 1.9 * s, -0.2);
    ctx.fill();
    ell(ctx, 3.4 * s, -3.9 * s, 1.4 * s, 1.8 * s, 0.1);
    ctx.fill(); // কান
    ctx.fillStyle = "#f2efcf";
    ell(ctx, 5.7 * s, -1.4 * s, 0.75 * s, 0.6 * s);
    ctx.fill(); // চোখ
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
    this.base = { x: bx, y: by };
    this.tips.length = 0;
    this.fruitPts.length = 0;
    this._c = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ell(ctx, bx, by + 2, (30 + g * 60) * sc, (8 + g * 10) * sc);
    ctx.fill();
    this.branch(bx, by, h * 0.5 * 0.31, (hash(1) - 0.5) * 0.08, 0, 0);
    // fruits (good deeds)
    const nF = Math.min(Math.round(this.fruitN), 70);
    for (let i = 0; i < nF && this.tips.length; i++) {
      const tip = this.tips[(i * 5 + 3) % this.tips.length],
        sw = Math.sin(this.t * 1.2 + i) * 1.2 * sc;
      const fx = tip.x + (hash(i, 71) - 0.5) * 22 * sc + sw,
        fy = tip.y + (4 + hash(i, 72) * 14) * sc,
        r = (4 + hash(i, 73) * 1.6) * sc * clamp(g * 1.6, 0.55, 1);
      ctx.strokeStyle = "#5b4426";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fx, fy - r);
      ctx.lineTo(fx - sw * 0.5, fy - r - 4 * sc);
      ctx.stroke();
      ctx.fillStyle = [hsl(2, 72, 48), hsl(43, 92, 54), hsl(24, 90, 52)][i % 3];
      ell(ctx, fx, fy, r, r);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.45)";
      ell(ctx, fx - r * 0.3, fy - r * 0.3, r * 0.28, r * 0.28);
      ctx.fill();
      this.fruitPts.push({ x: fx, y: fy, r });
    }
    const c = this._c;
    if (c.x0 < 1e8) this.crown = { ...c, ok: true };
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
    ctx.strokeStyle = hsl(28, 35 - this.wilt * 10, 24 + d * 2);
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(
      1,
      11 * sc * (0.45 + this.g * 0.75) * Math.pow(0.66, d),
    );
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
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
    if (!kids) this.leafCluster(x2, y2, id, lg);
    return true;
  }
  leafCluster(x, y, id, lg) {
    const { ctx, sc, t } = this,
      n = Math.round(this.dens);
    this.tips.push({ x, y, id });
    const c = this._c;
    c.x0 = Math.min(c.x0, x - 20 * sc);
    c.x1 = Math.max(c.x1, x + 20 * sc);
    c.y0 = Math.min(c.y0, y - 20 * sc);
    c.y1 = Math.max(c.y1, y);
    for (let j = 0; j < n; j++) {
      const r = hash(id, 20 + j),
        r2 = hash(id, 40 + j),
        an = r * 6.283,
        dist = (6 + r2 * 16) * sc * (0.4 + lg * 0.6);
      const wilted = hash(id, 60 + j) < this.wilt * 1.15,
        sw = Math.sin(t * 1.6 + id + j) * 1.2 * sc;
      const lx = x + Math.cos(an) * dist + sw,
        ly = y + Math.sin(an) * dist * 0.75 - 4 * sc + (wilted ? 5 * sc : 0);
      ctx.fillStyle = wilted
        ? hsl(28 + r * 22, 55, 34 + r2 * 10)
        : hsl(95 + r * 45, 45 + r2 * 15, 30 + r * 16);
      ell(
        ctx,
        lx,
        ly,
        6 * sc * (0.8 + r * 0.5) * lg,
        3.4 * sc * (0.8 + r * 0.5) * lg,
        an + (wilted ? 1.2 : 0) + sw * 0.05,
      );
      ctx.fill();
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
        gy: b.y + Math.random() * 36 * sc,
      });
    }
    this.drops = this.drops.filter((d) => {
      d.y += d.vy * dt;
      if (d.y >= d.gy) {
        this.ripples.push({ x: d.x, y: d.gy, r: 0 });
        return false;
      }
      ctx.fillStyle = "rgba(130,200,255,.85)";
      ell(ctx, d.x, d.y, 1.8 * sc, 4 * sc);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.7)";
      ell(ctx, d.x - 0.5 * sc, d.y - 1 * sc, 0.6 * sc, 1.4 * sc);
      ctx.fill();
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
    this.leafAcc += this.wilt * 2.5 * dt;
    while (this.leafAcc > 1) {
      this.leafAcc--;
      if (this.falling.length > 60 || !c.ok) break;
      this.falling.push({
        x: lerp(c.x0, c.x1, Math.random()),
        y: lerp(c.y0, c.y1, Math.random()),
        ph: Math.random() * 6,
        gy: b.y + Math.random() * 40 * sc,
        life: 1,
      });
    }
    this.falling = this.falling.filter((f) => {
      if (f.y < f.gy) {
        f.y += 38 * sc * dt;
        f.x += Math.sin(this.t * 2 + f.ph) * 22 * dt;
      } else f.life -= dt * 0.4;
      if (f.life <= 0) return false;
      ctx.globalAlpha = clamp(f.life);
      ctx.fillStyle = hsl(30, 60, 36);
      ell(ctx, f.x, f.y, 5 * sc, 2.8 * sc, this.t * 2 + f.ph);
      ctx.fill();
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
        this.drawPatch(days[start + i], mx + off + (i + 0.5) * pw, y, pw, s, r === 0);
      }
    }
  }
  drawPatch(day, cx, y, pw, s, front) {
    const { ctx } = this,
      ds = parseInt(day.date.slice(5).replace("-", ""), 10),
      isToday = day.date === this.today;
    this.hits.push({
      x0: cx - pw / 2,
      x1: cx + pw / 2,
      y0: y - 72 * s,
      y1: y + 22 * s,
      day,
    });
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
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.45)";
      ctx.shadowBlur = 3;
      ctx.fillStyle = isToday ? "#fff" : "rgba(255,255,255,.7)";
      ctx.font = `${isToday ? 800 : 600} ${Math.round(10 + 2 * Math.max(s, 0.8))}px Nunito, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(label, cx, y + 18 * s + 6);
      ctx.restore();
    }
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
      lx = x + (hx - x) * 0.22;
    ell(ctx, lx - 4 * s * e, ly, 4.5 * s * e, 1.9 * s * e, -0.5 + wilt * 0.6);
    ctx.fill();
    ell(
      ctx,
      lx + 4 * s * e,
      ly - 3 * s * e,
      4.5 * s * e,
      1.9 * s * e,
      0.5 - wilt * 0.6,
    );
    ctx.fill();
    const hs = clamp((a - 0.3) / 0.7);
    if (hs <= 0.01) return;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(sway * 0.03 + wilt * side * 0.9);
    ctx.scale(s * hs, s * hs);
    const head = this.getFlowerHead(type, wilt, def);
    ctx.drawImage(head, -16, -16, 32, 32);
    ctx.restore();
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
      ctx.strokeStyle = hsl(
        62 + hash(seed, i + 5) * 25,
        38,
        24 + hash(seed, i) * 8,
      );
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
  drawGlow(sky) {
    const { ctx, w, h, sc, t } = this,
      night = clamp((0.72 - sky.amb) / 0.4),
      day = clamp((sky.amb - 0.6) / 0.3);
    // butterflies (clean digital life)
    const nB = Math.round(this.lush * 7);
    if (day > 0.05)
      for (let i = 0; i < nB; i++) {
        const b = this.butterflies[i],
          x =
            b.cx * w +
            Math.sin(t * 0.5 + b.p) * w * 0.1 +
            Math.sin(t * 1.3 + b.p) * 18,
          y =
            b.cy * h +
            Math.cos(t * 0.8 + b.p) * 18 +
            Math.sin(t * 2.2 + b.p) * 5;
        const f = Math.abs(Math.sin(t * 9 + b.p)) * 6 * sc + 1;
        ctx.globalAlpha = day;
        ctx.fillStyle = hsl(b.hue, 80, 62);
        ell(ctx, x - f * 0.7, y - 2 * sc, f, 4.5 * sc, -0.4);
        ctx.fill();
        ell(ctx, x + f * 0.7, y - 2 * sc, f, 4.5 * sc, 0.4);
        ctx.fill();
        ctx.fillStyle = "#333";
        ell(ctx, x, y, 0.9 * sc, 3 * sc);
        ctx.fill();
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
    this.fireflies.forEach((f) => {
      const x = f.x * w + Math.sin(t * 0.4 * f.s + f.p) * 40,
        y = h * (0.5 + f.y * 0.42) + Math.cos(t * 0.5 * f.s + f.p) * 20,
        a = (0.35 + 0.65 * Math.pow(Math.sin(t * 2 * f.s + f.p), 2)) * night;
      ctx.fillStyle = `rgba(255,240,150,${a * 0.25})`;
      ell(ctx, x, y, 7 * sc, 7 * sc);
      ctx.fill();
      ctx.fillStyle = `rgba(255,248,190,${a})`;
      ell(ctx, x, y, 1.8 * sc, 1.8 * sc);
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
    "aria-label", active ? "Exit garden fullscreen" : "Enter garden fullscreen",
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
      try { await screen.orientation.lock("landscape"); } catch (_) { /* browser/device does not allow it */ }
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
    try { await document.exitFullscreen(); } catch (_) { /* already exited */ }
  }
  try { screen.orientation?.unlock?.(); } catch (_) { /* optional API */ }
  syncGardenFullscreenUI();
  requestAnimationFrame(() => garden?.resize());
}
gardenFullscreenBtn?.addEventListener("click", () => {
  if (document.fullscreenElement || gardenFallbackFullscreen) exitGardenFullscreen();
  else enterGardenFullscreen();
});
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && !gardenFallbackFullscreen) {
    try { screen.orientation?.unlock?.(); } catch (_) { /* optional API */ }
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

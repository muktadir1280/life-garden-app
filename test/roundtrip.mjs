/* ধাপ ৩ — Export → Reset → Import রাউন্ড-ট্রিপ যাচাই।
   নিশ্চিত করে: ব্যাকআপে যা ছিল সেটাই ফিরে আসে, আর ওনারের সিঙ্ক-কী
   রিসেটেও অক্ষত থাকে। সাথে ভাঙা/অসম্পূর্ণ JSON-এ ক্র্যাশ না হয়।
   চালানো: node test/roundtrip.mjs   (npm run roundtrip) */

/* ---------- মক পরিবেশ ---------- */
const mem = new Map();
const mk = () => ({
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => void mem.set(k, String(v)),
  removeItem: (k) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
});
globalThis.localStorage = mk();
globalThis.sessionStorage = mk();
globalThis.window = globalThis;
globalThis.confirm = () => true;
let reloaded = 0;
globalThis.location = { hash: "", search: "", reload: () => void reloaded++ };
class MockStorageEvent {
  constructor(type, init) {
    this.type = type;
    this.key = init && init.key;
  }
}
globalThis.StorageEvent = MockStorageEvent;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};

let capturedBlob = null;
globalThis.URL.createObjectURL = (b) => {
  capturedBlob = b;
  return "blob:mock";
};
globalThis.URL.revokeObjectURL = () => {};

const mkEl = () => ({
  style: {},
  dataset: {},
  hidden: false,
  files: [],
  setAttribute() {},
  appendChild() {},
  remove() {},
  click() {},
  addEventListener() {},
  querySelector: () => null,
  closest: () => null,
});
globalThis.document = {
  createElement: () => mkEl(),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  head: { appendChild() {} },
  body: { appendChild() {} },
  documentElement: { classList: { toggle() {}, add() {}, remove() {} } },
};

let fails = 0;
const ok = (cond, label) => {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    fails++;
    console.error(`  ✗ ${label}`);
  }
};

const { DATA_KEYS, OPTIONAL_KEYS, SYNC_META_KEYS } = await import("../js/core/keys.js");
const backup = await import("../js/reports/backup.js");
const reset = await import("../js/reports/reset.js");
const store = await import("../js/reports/store.js");

/* ---------- বীজ ডেটা (একজন ব্যবহারকারীর আসল অবস্থা) ---------- */
const seedDays = {};
for (let i = 0; i < 7; i++) {
  const d = new Date(2026, 0, 5 + i, 12);
  const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  seedDays[k] = {
    date: k,
    prayers: { fajr: true, dhuhr: i % 2 === 0, asr: true, maghrib: true, isha: true },
    study: 1.5,
    screen: 2,
    deeds: 1,
    quran: 3,
    note: `day ${i}`,
    updatedAt: 1767000000000 + i,
  };
}
const seedProfile = { name: "Muktadir", dob: "1998-04-12", gender: "male" };
const seedFinance = { accounts: [{ id: "a1", name: "Cash", opening: 0 }], txs: [], investments: [], liabilities: [] };

localStorage.setItem(DATA_KEYS.data, JSON.stringify(seedDays));
localStorage.setItem(DATA_KEYS.profile, JSON.stringify(seedProfile));
localStorage.setItem(DATA_KEYS.finance, JSON.stringify(seedFinance));
localStorage.setItem(DATA_KEYS.range, "30");
localStorage.setItem(DATA_KEYS.booksRange, "365");
localStorage.setItem(DATA_KEYS.sleepWake, "06:30");
localStorage.setItem(DATA_KEYS.reportSeen, "1");
localStorage.setItem(DATA_KEYS.lastBackup, "2026-01-05");
localStorage.setItem(DATA_KEYS.financeLock, JSON.stringify({ s: "abc" }));
localStorage.setItem(DATA_KEYS.financePrev, "{}");
localStorage.setItem(DATA_KEYS.perf, "1");
localStorage.setItem(OPTIONAL_KEYS.theme, "dark");
localStorage.setItem(OPTIONAL_KEYS.device, "dev-abc123");
localStorage.setItem(SYNC_META_KEYS.ownerHint, "1");
localStorage.setItem(SYNC_META_KEYS.localTs, "1767000000000");
localStorage.setItem(SYNC_META_KEYS.cloudLinked, "1");
localStorage.setItem(SYNC_META_KEYS.financeLinked, "1");
localStorage.setItem(SYNC_META_KEYS.financeTs, "1767000000000");

store.load();
ok(Object.keys(store.days).length === 7, "বীজ ডেটা লোড হয়েছে (৭ দিন)");

console.log("১) Export");
backup.doExport();
ok(capturedBlob !== null, "Export একটি Blob তৈরি করেছে");
const exportedJson = capturedBlob ? await capturedBlob.text() : "";
let exported = null;
try {
  exported = JSON.parse(exportedJson);
} catch {}
ok(exported && exported.app === "life-garden", "Export payload-এ app: life-garden আছে");
ok(exported && Object.keys(exported.data).length === 7, "Export-এ ৭ দিন আছে");
ok(exported && exported.profile && exported.profile.name === "Muktadir", "Export-এ প্রোফাইল আছে");

console.log("২) রিসেট (ডিফল্ট: থিম ও ডিভাইস-আইডি রাখা)");
const res = reset.performReset({ reload: false });
ok(localStorage.getItem(DATA_KEYS.data) === null, "plg-data-v1 মুছে গেছে");
ok(localStorage.getItem(DATA_KEYS.profile) === null, "plg-profile-v1 মুছে গেছে");
ok(localStorage.getItem(DATA_KEYS.finance) === null, "plg-finance-v1 মুছে গেছে");
ok(localStorage.getItem(DATA_KEYS.financeLock) === null, "পিন-লকও মুছে গেছে");
ok(localStorage.getItem(DATA_KEYS.range) === null, "plg-range মুছে গেছে");
ok(localStorage.getItem(DATA_KEYS.lastBackup) === null, "ব্যাকআপ-স্ট্যাম্পও মুছে গেছে");
ok(localStorage.getItem(OPTIONAL_KEYS.theme) === "dark", "থিম রয়ে গেছে (ডিফল্ট)");
ok(localStorage.getItem(OPTIONAL_KEYS.device) === "dev-abc123", "ডিভাইস-আইডি রয়ে গেছে (ডিফল্ট)");
ok(localStorage.getItem(SYNC_META_KEYS.ownerHint) === "1", "owner-hint কখনোই মুছেনি");
ok(localStorage.getItem(SYNC_META_KEYS.localTs) === "1767000000000", "local-ts অক্ষত");
ok(localStorage.getItem(SYNC_META_KEYS.cloudLinked) === "1", "cloud-linked অক্ষত");
ok(localStorage.getItem(SYNC_META_KEYS.financeLinked) === "1", "finance-linked অক্ষত");
ok(localStorage.getItem(SYNC_META_KEYS.financeTs) === "1767000000000", "finance-ts অক্ষত");
ok(res.removed.length === 11, `১১টি ডেটা-কী মুছেছে (${res.removed.length})`);
ok(Object.keys(store.days).length === 0, "মেমরি-স্টেটও এখনই খালি (load() চলেছে)");
ok(reloaded === 0, "reload:false হলে পেজ রিলোড হয়নি");

console.log("৩) ভাঙা/অসম্পূর্ণ JSON — ক্র্যাশ হওয়া উচিত নয়");
await backup.doImport({ size: 10, text: async () => "{ not valid json" });
ok(backup.bmsg && backup.bmsg.bad === true, "ভাঙা JSON → পরিষ্কার বার্তা, ক্র্যাশ নেই");
await backup.doImport({ size: 10, text: async () => JSON.stringify({ app: "something-else", data: {} }) });
ok(backup.bmsg && backup.bmsg.bad === true, "ভুল অ্যাপ → পরিষ্কার বার্তা");
await backup.doImport({ size: 10, text: async () => JSON.stringify({ app: "life-garden", data: { "not-a-date": {} } }) });
ok(backup.bmsg && backup.bmsg.bad === true, "কোনো বৈধ দিন নেই → পরিষ্কার বার্তা");
await backup.doImport({ size: 6e6, text: async () => "{}" });
ok(backup.bmsg && backup.bmsg.bad === true, "খুব বড় ফাইল → পরিষ্কার বার্তা");
ok(localStorage.getItem(DATA_KEYS.data) === null, "ব্যর্থ ইমপোর্টে ডেটা আসেনি");

console.log("৪) ইমপোর্ট (আগের ব্যাকআপ ফিরিয়ে আনা)");
await backup.doImport({ size: exportedJson.length, text: async () => exportedJson });
const back = JSON.parse(localStorage.getItem(DATA_KEYS.data) || "{}");
ok(Object.keys(back).length === 7, `৭ দিন ফিরে এসেছে (${Object.keys(back).length})`);
const same = JSON.stringify(back) === JSON.stringify(exported.data);
ok(same, "ফেরত আসা ডেটা হুবহু Export-এর মতো");
const p = JSON.parse(localStorage.getItem(DATA_KEYS.profile) || "null");
ok(p && p.name === "Muktadir", "প্রোফাইল ফিরে এসেছে");
ok(Object.keys(store.days).length === 7, "মেমরি-স্টেটও আবার ভরা (রিলোড ছাড়াই)");
ok(localStorage.getItem(SYNC_META_KEYS.ownerHint) === "1", "ইমপোর্টের পরও owner-hint অক্ষত");
ok(reloaded === 0, "টেস্টে রিলোড হয়নি (reload:false)");

console.log("৫) অপশনসহ রিসেট (থিম ও ডিভাইস-আইডি মুছে দিলে)");
reset.performReset({ keepTheme: false, keepDevice: false, reload: false });
ok(localStorage.getItem(OPTIONAL_KEYS.theme) === null, "keepTheme:false → থিম মুছে গেছে");
ok(localStorage.getItem(OPTIONAL_KEYS.device) === null, "keepDevice:false → ডিভাইস-আইডি মুছে গেছে");
ok(localStorage.getItem(SYNC_META_KEYS.ownerHint) === "1", "তবুও owner-hint অক্ষত (কখনোই মুছবে না)");

console.log("৬) সুমারি");
const s = reset.resetSummary();
ok(s.days === 0 && s.profile === false && s.finance === false, "রিসেটের পর resetSummary() শূন্য দেখায়");

console.log(fails ? `\nROUNDTRIP FAILED (${fails})` : "\nROUNDTRIP OK");
process.exit(fails ? 1 : 0);

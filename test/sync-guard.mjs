/* ধাপ ৩ — সিঙ্ক-গার্ড যাচাই: সাধারণ ভিজিটরের কোনো ডিভাইসে Firebase কখনো
   লোড হয় না, কোনো সিঙ্ক কল হয় না।
   চালানো: node test/sync-guard.mjs   (npm run sync-guard) */

import { readFileSync } from "node:fs";

/* ---------- মক localStorage (কোনো owner-hint নেই = সাধারণ ভিজিটর) ---------- */
const mem = new Map();
const store = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => void mem.set(k, String(v)),
  removeItem: (k) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};
globalThis.localStorage = store;
globalThis.sessionStorage = store;
globalThis.window = globalThis;
globalThis.document = {
  createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }),
  addEventListener() {},
  documentElement: { classList: { toggle() {}, add() {}, remove() {} } },
  head: { appendChild() {} },
  body: { appendChild() {} },
};
globalThis.location = { hash: "", search: "", href: "http://localhost/", origin: "http://localhost" };

let fails = 0;
const ok = (cond, label) => {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    fails++;
    console.error(`  ✗ ${label}`);
  }
};

const mod = await import("../js/sync/firebase-config.js");
const {
  canSync, canSignIn, isOwnerDevice, isSyncConfigured, loadFirebaseSdk, sdkLoadCount,
  SYNC_KEYS, FIREBASE_CONFIG,
} = mod;

console.log("১) সাধারণ ভিজিটর (কোনো owner-hint নেই)");
ok(isOwnerDevice() === false, "isOwnerDevice() === false");
ok(isSyncConfigured() === true, "কনফিগ সম্পূর্ণ (আসল মান, placeholder নয়)");
ok(canSync() === false, "canSync() === false → সিঙ্ক বন্ধ");

const before = sdkLoadCount();
let threw = null;
try {
  await loadFirebaseSdk();
} catch (e) {
  threw = e;
}
ok(threw && threw.code === "sync-denied", `loadFirebaseSdk() sync-denied ত্রুটি দিলো (${threw && threw.code})`);
ok(sdkLoadCount() === before, "Firebase SDK একবারও আমদানি হয়নি (sdkLoadCount ০ থাকল)");
ok(sdkLoadCount() === 0, "sdkLoadCount() === 0 — কোনো নেটওয়ার্ক কল নেই");

console.log("১-ক) নতুন ডিভাইস / লোকাল টেস্ট (hint নেই, কিন্তু সাইন-ইন করা যায়)");
// ডেডলক-বিরোধী: hint সাইন-ইনের পরে তৈরি হয়, তাই সাইন-ইনের পথে hint চেক করা যাবে না।
ok(canSignIn() === true, "canSignIn() === true — নতুন ডিভাইসে লগইন করা যায় (ডিফল্ট পথেও নয়)");
ok(canSync() === false, "তবু canSync() === false — অটো-সিঙ্ক বন্ধই থাকবে");
let strictErr = null;
try {
  await loadFirebaseSdk(); // কোনো opts নয় = অটো-সিঙ্ক পথ
} catch (e) {
  strictErr = e;
}
ok(strictErr && strictErr.code === "sync-denied", "ডিফল্ট পথ এখনও বাধা দেয় (ভিজিটর অটো-সিঙ্ক নিষিদ্ধ)");
ok(sdkLoadCount() === 0, "তবু SDK একবারও আমদানি হয়নি");

console.log("২) ওনার ডিভাইস (owner-hint আছে)");
store.setItem(SYNC_KEYS.hint, "1");
ok(isOwnerDevice() === true, "isOwnerDevice() === true");
ok(canSync() === true, "canSync() === true → ওনারের সিঙ্ক চালু হতে পারে");
ok(sdkLoadCount() === 0, "তবুও আমদানি হয়নি (শুধু canSync() পরীক্ষা, আসল লোড কল করা হয়নি)");

console.log("৩) কনফিগ-ভাঙা হলে সিঙ্ক বন্ধ");
const realKey = FIREBASE_CONFIG.apiKey;
FIREBASE_CONFIG.apiKey = "PASTE_YOUR_KEY_HERE";
ok(isSyncConfigured() === false, "placeholder কী থাকলে isSyncConfigured() === false");
ok(canSync() === false, "তখন canSync() === false");
FIREBASE_CONFIG.apiKey = realKey;
ok(isSyncConfigured() === true, "আসল কী ফিরিয়ে এলে আবার true");

console.log("৪) সোর্স-স্তরের গার্ড (গার্ড ভুলে গেলে ধরতে)");
const ownerSrc = readFileSync(new URL("../js/owner.js", import.meta.url), "utf8");
const finSrc = readFileSync(new URL("../js/finance-sync.js", import.meta.url), "utf8");
const cfgSrc = readFileSync(new URL("../js/sync/firebase-config.js", import.meta.url), "utf8");
ok(/if \(canSync\(\)\)/.test(ownerSrc), "owner.js বুট-গার্ড canSync() ব্যবহার করে");
ok(/if \(canSync\(\)\)/.test(finSrc), "finance-sync.js বুট-গার্ড canSync() ব্যবহার করে");
ok(!/import\(SDK/.test(ownerSrc) && !/import\(SDK/.test(finSrc), "কোনো ফাইলে সরাসরি SDK ইমপোর্ট নেই");
ok(
  /else if \(!canSync\(\)\)/.test(cfgSrc) && cfgSrc.includes('requireSync("loadFirebaseSdk")'),
  "ডিফল্ট (অটো-সিঙ্ক) পথে canSync() গার্ড বাধ্যতামূলক",
);
// ডেডলক-বিরোধী: গোপন জেসচারের প্যানেল ইন্টার‌্যাক্টিভ পথ ব্যবহার করে
ok(/init\(true\)/.test(ownerSrc), "owner.js openPanel() থেকে init(true) ডাকে (নতুন ডিভাইসে সাইন-ইন)");
ok(/function init\(interactive = false\)/.test(ownerSrc), "owner.js init() interactive প্যারামিটার নেয়");
ok(cfgSrc.includes("if (interactive)"), "loadFirebaseSdk() ইন্টার‌্যাক্টিভ পথ আলাদা করে");
ok(cfgSrc.includes("requireSignIn("), "ইন্টার‌্যাক্টিভ পথে requireSignIn() আছে");
ok(
  /if \(!canSignIn\(\)\) requireSignIn\("loadFirebaseSdk:interactive"\)/.test(cfgSrc),
  "ইন্টার‌্যাক্টিভ পথে canSignIn() চেক হয় (owner-hint নয় — ডেডলক নেই)",
);
// আগের বাগ: openPanel-এ ready=null না করলে একবার ব্যর্থ হলে আর চেষ্টা করা যায় না
// (শুধু `ready = null` আছে কিনা নয় — init(true)-এর পরের catch-এ আছে কিনা)
ok(
  /init\(true\)[\s\S]{0,240}ready = null/.test(ownerSrc),
  "লোড ব্যর্থ হলে openPanel-এ ready রিসেট হয় (রিট্রাই সম্ভব)",
);
const topNet = cfgSrc
  .split("\n")
  .filter((l) => /^\s*(await\s+)?fetch\(/.test(l) || /^\s*import\(["'`]/.test(l));
ok(topNet.length === 0, "firebase-config.js-তে কোনো টপ-লেভেল নেটওয়ার্ক কল নেই");

console.log(fails ? `\nSYNC-GUARD FAILED (${fails})` : "\nSYNC-GUARD OK");
process.exit(fails ? 1 : 0);

/* finance-sync.js: owner-only cloud sync for Finance. Loads nothing for other users. */
/* ধাপ ৩: কনফিগ ও ওনার-গার্ড এখন js/sync/firebase-config.js-এ (owner.js-এর সাথে একই)।
   ভিজিটরের ক্ষেত্রে নিচের গার্ড `canSync()` false দেয় → loadFirebaseSdk()
   কোনো বাইরের ফাইল লোড করার আগেই থেকে যায়। */
import {
  FIREBASE_CONFIG,
  loadFirebaseSdk,
  canSync,
  ensureDeviceId,
  SYNC_KEYS,
} from "./sync/firebase-config.js";
import { DATA_KEYS } from "./core/keys.js";

const KEY = DATA_KEYS.finance;
const K = {
  hint: SYNC_KEYS.hint,
  ts: SYNC_KEYS.financeTs,
  linked: SYNC_KEYS.financeLinked,
  prev: DATA_KEYS.financePrev,
  dev: SYNC_KEYS.dev,
};
const MAX_BYTES = 900000;

const ls = localStorage;
const rawSet = Storage.prototype.setItem;
const rawRemove = Storage.prototype.removeItem;
let fb = null,
  app,
  auth,
  db,
  user = null,
  unsub = null,
  pushTimer = null,
  badgeEl = null,
  patched = false,
  ready = null;

const deviceId = ensureDeviceId();

const hasLocal = () => !!ls.getItem(KEY);
const docRef = (name = "finance") =>
  fb.doc(db, "users", user.uid, "state", name);

function isEmptyRaw(raw) {
  if (!raw) return true;
  try {
    const d = JSON.parse(raw);
    return !["accounts", "txs", "investments", "liabilities"].some(
      (k) => Array.isArray(d[k]) && d[k].length,
    );
  } catch {
    return false;
  }
}

/* ---------- catch writes to the Finance key ---------- */
function patchStorage() {
  if (patched) return;
  patched = true;
  Storage.prototype.setItem = function (k, v) {
    if (this === ls && k === KEY) {
      if (ls.getItem(k) === String(v)) return;
      rawSet.call(this, k, v);
      rawSet.call(ls, K.ts, String(Date.now()));
      schedulePush();
      return;
    }
    return rawSet.call(this, k, v);
  };
  Storage.prototype.removeItem = function (k) {
    if (this === ls && k === KEY) {
      if (ls.getItem(k) === null) return;
      rawRemove.call(this, k);
      rawSet.call(ls, K.ts, String(Date.now()));
      schedulePush();
      return;
    }
    return rawRemove.call(this, k);
  };
}

/* ---------- send to cloud ---------- */
function schedulePush() {
  badge("⏳");
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, 1500);
}

async function saveBackup() {
  const s = await fb.getDocFromServer(docRef());
  if (s.exists() && !isEmptyRaw(s.data().data))
    await fb.setDoc(docRef("finance-backup"), {
      ...s.data(),
      savedAt: Date.now(),
    });
}

async function push() {
  if (!user || !fb) return;
  const raw = ls.getItem(KEY);
  if (raw && new Blob([raw]).size > MAX_BYTES) {
    badge("⚠️ Finance data is too large to sync");
    return;
  }
  const ts = Number(ls.getItem(K.ts)) || Date.now();
  try {
    if (isEmptyRaw(raw)) await saveBackup();
    await fb.setDoc(docRef(), { data: raw, updatedAt: ts, by: deviceId });
    badge("☁️");
  } catch (e) {
    badge("⚠️");
  }
}

/* ---------- take from cloud ---------- */
function apply(r) {
  if (r.data != null && typeof r.data !== "string") return;
  const old = ls.getItem(KEY);
  if (old && old !== r.data) {
    try {
      rawSet.call(ls, K.prev, old);
    } catch (e) {}
  }
  try {
    if (r.data == null) rawRemove.call(ls, KEY);
    else rawSet.call(ls, KEY, r.data);
  } catch (e) {
    badge("⚠️");
    return;
  }
  rawSet.call(ls, K.ts, String(r.updatedAt));
  window.dispatchEvent(new Event("plg-finance-sync"));
  badge("☁️");
}

function handleSnap(snap) {
  if (snap.metadata.hasPendingWrites) return;
  const lt = Number(ls.getItem(K.ts)) || 0;

  if (!snap.exists()) {
    if (!ls.getItem(K.ts)) rawSet.call(ls, K.ts, String(Date.now()));
    rawSet.call(ls, K.linked, "1");
    if (hasLocal()) push();
    else badge("☁️");
    return;
  }
  const r = snap.data();

  if (!ls.getItem(K.linked)) {
    rawSet.call(ls, K.linked, "1");
    if (hasLocal() && !lt) {
      const useCloud = confirm(
        "Finance: cloud data and this device's data both exist.\n\nOK = Pull data from cloud (this device's Finance data will be replaced)\nCancel = Push this device's data to cloud",
      );
      if (useCloud) return apply(r);
      rawSet.call(ls, K.ts, String(Date.now()));
      return push();
    }
  }
  if (r.updatedAt > lt) apply(r);
  else if (r.updatedAt < lt) push();
  else badge("☁️");
}

function startSync() {
  stopSync();
  unsub = fb.onSnapshot(docRef(), handleSnap, (err) => {
    if (err.code === "permission-denied") {
      stopSync();
      user = null;
      badge(null);
    } else badge("⚠️");
  });
}
function stopSync() {
  if (unsub) {
    unsub();
    unsub = null;
  }
}

/* ---------- start Firebase ---------- */
function init() {
  return (ready ||= (async () => {
    // ধাপ ৩: একমাত্র স্থান যেখানে বাইরের কোড লোড হয় — ভিজিটর হলে sync-denied
    fb = await loadFirebaseSdk();
    app = fb.initializeApp(FIREBASE_CONFIG);
    auth = fb.getAuth(app);
    try {
      db = fb.initializeFirestore(app, {
        localCache: fb.persistentLocalCache({
          tabManager: fb.persistentMultipleTabManager(),
        }),
      });
    } catch (e) {
      db = fb.getFirestore(app);
    }
    fb.onAuthStateChanged(auth, (u) => {
      if (!u) {
        user = null;
        stopSync();
        badge(null);
        return;
      }
      user = u;
      patchStorage();
      startSync();
    });
  })());
}

/* ---------- tiny status mark ---------- */
function badge(t) {
  if (!t) {
    if (badgeEl) badgeEl.remove();
    badgeEl = null;
    return;
  }
  if (!badgeEl) {
    badgeEl = document.createElement("div");
    badgeEl.className = "plg-owner-sync-badge";
    badgeEl.style.cssText =
      "position:fixed;left:8px;bottom:8px;z-index:9998;font-size:13px;opacity:.7;pointer-events:none";
    document.body.appendChild(badgeEl);
  }
  badgeEl.textContent = t;
}

/* ---------- only for a signed-in owner device ---------- */
/* ধাপ ৩: একটিমাত্র গার্ড (ওনার ডিভাইস + কনফিগ সম্পূর্ণ)। ভিজিটরের কোনো
   রিকোয়েস্ট বা ব্যাকগ্রাউন্ড কল হয় না। */
if (canSync()) {
  init().catch(() => {});
}

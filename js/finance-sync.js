/* finance-sync.js: owner-only cloud sync for Finance. Loads nothing for other users. */
const SDK = "https://www.gstatic.com/firebasejs/13.2.0/";
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA7v66WEJHsP0l8cB1eoSmejaAcIp3YEdE",
  authDomain: "muktadir-s-life-garden.firebaseapp.com",
  projectId: "muktadir-s-life-garden",
  storageBucket: "muktadir-s-life-garden.firebasestorage.app",
  messagingSenderId: "102559285775",
  appId: "1:102559285775:web:a618a7ee7ac7051822d97a",
};

const KEY = "plg-finance-v1";
const K = {
  hint: "plg-owner-hint",
  ts: "plg-finance-ts",
  linked: "plg-finance-linked",
  prev: "plg-finance-prev",
  dev: "plg-device-id",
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

let deviceId = ls.getItem(K.dev);
if (!deviceId) {
  deviceId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  rawSet.call(ls, K.dev, deviceId);
}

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
    const [a, b, c] = await Promise.all([
      import(SDK + "firebase-app.js"),
      import(SDK + "firebase-auth.js"),
      import(SDK + "firebase-firestore.js"),
    ]);
    fb = { ...a, ...b, ...c };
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
    badgeEl.style.cssText =
      "position:fixed;left:8px;bottom:8px;z-index:9998;font-size:13px;opacity:.7;pointer-events:none";
    document.body.appendChild(badgeEl);
  }
  badgeEl.textContent = t;
}

/* ---------- only for a signed-in owner device ---------- */
let owner = false;
try {
  owner = !!ls.getItem(K.hint);
} catch (e) {}
if (owner && !FIREBASE_CONFIG.apiKey.includes("PASTE")) {
  init().catch(() => {});
}

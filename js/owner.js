/* owner.js — শুধু মালিকের জন্য ক্লাউড সিঙ্ক (বাকিদের জন্য কিছুই লোড হয় না) */
const SDK = "https://www.gstatic.com/firebasejs/13.2.0/";
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA7v66WEJHsP0l8cB1eoSmejaAcIp3YEdE",
  authDomain: "muktadir-s-life-garden.firebaseapp.com",
  projectId: "muktadir-s-life-garden",
  storageBucket: "muktadir-s-life-garden.firebasestorage.app",
  messagingSenderId: "102559285775",
  appId: "1:102559285775:web:a618a7ee7ac7051822d97a",
};

const KEYS = ["plg-data-v1", "plg-profile-v1"];
const K = {
  hint: "plg-owner-hint",
  ts: "plg-local-ts",
  linked: "plg-cloud-linked",
  dev: "plg-device-id",
};

const ls = localStorage;
const rawSet = Storage.prototype.setItem;
const rawRemove = Storage.prototype.removeItem;
let patched = false,
  fb = null,
  app,
  auth,
  db,
  user = null,
  unsub = null,
  pushTimer = null,
  ready = null;
let panel = null,
  badgeEl = null,
  msg = "";

let deviceId = ls.getItem(K.dev);
if (!deviceId) {
  deviceId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  rawSet.call(ls, K.dev, deviceId);
}

const hasLocal = () => KEYS.some((k) => ls.getItem(k));
const docRef = () => fb.doc(db, "users", user.uid, "state", "main");

/* ---------- localStorage-এ লেখা ধরা ---------- */
function patchStorage() {
  if (patched) return;
  patched = true;
  Storage.prototype.setItem = function (k, v) {
    if (this === ls && KEYS.includes(k)) {
      if (ls.getItem(k) === String(v)) return; // কিছু বদলায়নি
      rawSet.call(this, k, v);
      rawSet.call(ls, K.ts, String(Date.now()));
      schedulePush();
      return;
    }
    return rawSet.call(this, k, v);
  };
  Storage.prototype.removeItem = function (k) {
    if (this === ls && KEYS.includes(k)) {
      if (ls.getItem(k) === null) return;
      rawRemove.call(this, k);
      rawSet.call(ls, K.ts, String(Date.now()));
      schedulePush();
      return;
    }
    return rawRemove.call(this, k);
  };
}

/* ---------- ক্লাউডে পাঠানো ---------- */
function schedulePush() {
  badge("⏳");
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, 1500);
}
async function push() {
  if (!user || !fb) return;
  const ts = Number(ls.getItem(K.ts)) || Date.now();
  try {
    await fb.setDoc(docRef(), {
      data: ls.getItem(KEYS[0]),
      profile: ls.getItem(KEYS[1]),
      updatedAt: ts,
      by: deviceId,
    });
    badge("☁️");
  } catch (e) {
    badge("⚠️");
  }
}

/* ---------- ক্লাউড থেকে আনা ---------- */
function apply(r) {
  [
    [KEYS[0], r.data],
    [KEYS[1], r.profile],
  ].forEach(([k, v]) =>
    v == null ? rawRemove.call(ls, k) : rawSet.call(ls, k, v),
  );
  rawSet.call(ls, K.ts, String(r.updatedAt));
  location.reload();
}

function handleSnap(snap) {
  if (snap.metadata.hasPendingWrites) return; // নিজের লেখা, এখনো সার্ভারে যায়নি
  const lt = Number(ls.getItem(K.ts)) || 0;

  if (!snap.exists()) {
    // ক্লাউড খালি: প্রথমবার ফোনের ডেটা তুলে দাও
    if (!ls.getItem(K.ts)) rawSet.call(ls, K.ts, String(Date.now()));
    rawSet.call(ls, K.linked, "1");
    if (hasLocal()) push();
    return;
  }
  const r = snap.data();

  if (!ls.getItem(K.linked)) {
    // এই ডিভাইসে প্রথমবার
    rawSet.call(ls, K.linked, "1");
    if (hasLocal() && !lt) {
      const useCloud = confirm(
        "Cloud data and local device data both exist.\n\nOK = Pull data from cloud (this device's data will be replaced)\nCancel = Push this device's data to cloud",
      );
      if (useCloud) return apply(r);
      rawSet.call(ls, K.ts, String(Date.now()));
      return push();
    }
  }
  // সবার শেষে যেটা লেখা হয়েছে সেটাই থাকবে
  if (r.updatedAt > lt) apply(r);
  else if (r.updatedAt < lt) push();
  else badge("☁️");
}

function startSync() {
  stopSync();
  unsub = fb.onSnapshot(docRef(), handleSnap, (err) => {
    if (err.code === "permission-denied") deny();
    else badge("⚠️");
  });
}
function stopSync() {
  if (unsub) {
    unsub();
    unsub = null;
  }
}

async function deny() {
  rawRemove.call(ls, K.hint);
  stopSync();
  user = null;
  badge(null);
  try {
    await fb.signOut(auth);
  } catch (e) {}
  msg = "Unauthorized account. You are in standard mode.";
  render();
}

/* ---------- Firebase চালু ---------- */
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
    fb.getRedirectResult(auth).catch(() => {});

    fb.onAuthStateChanged(auth, async (u) => {
      if (!u) {
        user = null;
        stopSync();
        badge(null);
        render();
        return;
      }
      try {
        await fb.getDocFromServer(fb.doc(db, "users", u.uid, "state", "main"));
      } catch (e) {
        if (e.code === "permission-denied") {
          user = { uid: u.uid };
          await deny();
          return;
        }
      }
      user = u;
      msg = "";
      rawSet.call(ls, K.hint, "1");
      patchStorage();
      startSync();
      render();
    });
  })());
}

async function signIn() {
  msg = "";
  const provider = new fb.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await fb.signInWithPopup(auth, provider);
  } catch (e) {
    if (
      [
        "auth/popup-blocked",
        "auth/operation-not-supported-in-this-environment",
      ].includes(e.code)
    ) {
      await fb.signInWithRedirect(auth, provider);
    } else if (
      !["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(
        e.code,
      )
    ) {
      msg = "Not signed in (" + e.code + ")";
      render();
    }
  }
}

/* ---------- ছোট UI ---------- */
function badge(t) {
  if (!t) {
    if (badgeEl) badgeEl.remove();
    badgeEl = null;
    return;
  }
  if (!badgeEl) {
    badgeEl = document.createElement("div");
    badgeEl.style.cssText =
      "position:fixed;left:8px;bottom:8px;z-index:9998;font-size:14px;opacity:.6;pointer-events:none";
    document.body.appendChild(badgeEl);
  }
  badgeEl.textContent = t;
}

function openPanel() {
  if (panel) return;
  panel = document.createElement("div");
  panel.style.cssText =
    "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px";
  panel.addEventListener("click", (e) => {
    if (e.target === panel) closePanel();
  });
  document.body.appendChild(panel);
  render();
  init()
    .then(render)
    .catch(() => {
      msg =
        "Firebase failed to load. Please check your internet connection and try again.";
      render();
    });
}
function closePanel() {
  if (panel) {
    panel.remove();
    panel = null;
  }
}

function render() {
  if (!panel) return;
  const btn = (id, t, c) =>
    `<button id="${id}" style="display:block;width:100%;margin-top:10px;padding:12px;border-radius:12px;border:0;font-size:15px;color:#fff;background:${c}">${t}</button>`;
  let h = `<div style="background:#1f2937;color:#f3f4f6;border-radius:18px;padding:20px;width:100%;max-width:340px;font-family:inherit">
    <div style="font-size:17px;font-weight:700">☁️ Cloud Sync</div>`;
  if (!fb) h += `<p style="margin-top:10px;font-size:14px">Loading…</p>`;
  else if (user && user.email) {
    h += `<p style="margin-top:10px;font-size:14px">Signed in as: ${user.email}</p>
      ${btn("o-push", "Sync to cloud", "#059669")}
      ${btn("o-pull", "Restore from cloud", "#2563eb")}
      ${btn("o-out", "Sign out", "#b91c1c")}`;
  } else {
    h += `<p style="margin-top:10px;font-size:14px">For owner only.</p>
      ${btn("o-in", "Sign in with Google", "#2563eb")}`;
  }
  if (msg)
    h += `<p style="margin-top:10px;font-size:13px;color:#fca5a5">${msg}</p>`;
  h += btn("o-close", "Cancel", "#4b5563") + `</div>`;
  panel.innerHTML = h;

  const $ = (id) => panel.querySelector("#" + id);
  $("o-close").onclick = closePanel;
  if ($("o-in")) $("o-in").onclick = signIn;
  if ($("o-push"))
    $("o-push").onclick = async () => {
      rawSet.call(ls, K.ts, String(Date.now()));
      await push();
      msg = "Synced to cloud ✓";
      render();
    };
  if ($("o-pull"))
    $("o-pull").onclick = async () => {
      try {
        const s = await fb.getDocFromServer(docRef());
        if (s.exists()) apply(s.data());
        else {
          msg = "Nothing in the cloud yet.";
          render();
        }
      } catch (e) {
        msg = "Could not fetch. (" + e.code + ")";
        render();
      }
    };
  if ($("o-out"))
    $("o-out").onclick = async () => {
      rawRemove.call(ls, K.hint);
      stopSync();
      await fb.signOut(auth);
      closePanel();
    };
}

/* ---------- লুকানো ৫ বার ট্যাপ (৩ সেকেন্ডের মধ্যে) ---------- */
let taps = [];
document.addEventListener("click", (e) => {
  const t = e.target;
  if (!t.closest || !t.closest("#profileModal")) return;
  if (!t.matches('input[type="text"], input:not([type]), [id*="name" i]'))
    return;
  const now = Date.now();
  taps = taps.filter((x) => now - x < 3000);
  taps.push(now);
  if (taps.length >= 5) {
    taps = [];
    openPanel();
  }
});

/* আগে মালিক হিসেবে ঢুকে থাকলে নিজে থেকেই সিঙ্ক চালু */
if (ls.getItem(K.hint)) {
  patchStorage();
  init().catch(() => {});
}

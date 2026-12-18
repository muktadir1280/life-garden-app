/* @ts-check */
/* ==========================================================================
   ধাপ ৩ — sync/firebase-config.js
   Firebase কনফিগ, সিঙ্ক-কী ও ওনার-গার্ড এক জায়গায় (আগে এটি owner.js ও
   finance-sync.js — দুই জায়গায় কপি করা ছিল)।

   ── নিরাপত্তা সম্পর্কে স্পষ্ট কথা ─────────────────────────────────────
   নিচের `apiKey` ও অন্যান্য ফিল্ড কোনো সিক্রেট নয় — এগুলো ব্রাউজারে
   যাওয়া ক্লায়েন্ট আইডেন্টিফায়ার (Firebase-এর নকশাই এটি ধরে চলে)।
   পাবলিক রিপোজিটরিতে থাকলেও ক্ষতি নেই।

   **আসল সুরক্ষা Firestore Rules-এ** — ক্লায়েন্টে যা থাকুক সেটা দিয়ে
   কেউ অন্যের ডেটা পড়তে/লিখতে পারবে না যদি রুলস সঠিক হয়। নমুনা:

     rules_version = '2';
     service cloud.firestore {
       match /databases/{db}/documents {
         match /users/{uid}/{col=}/{doc} {
           allow read, write: if request.auth != null
                              && request.auth.uid == uid;
         }
       }
     }

   অর্থাৎ: প্রতিটি ইউজার নিজের `users/{তার uid}/…` ডকুমেন্টেই ঢুকতে পারবে।
   ওনার ছাড়া কেউ সাইন-ইন করে ফাঁকা ডকুমেন্ট পাবে, কারো ডেটা নয়।
   ────────────────────────────────────────────────────────────────────

   **ভিজিটরদের জন্য গ্যারান্টি:** এই মডিউলে কোনো নেটওয়ার্ক কল নেই।
   Firebase SDK শুধু `loadFirebaseSdk()` কল করলেই আমদানি হয়, আর সেটি
   প্রথমেই `canSync()` পরীক্ষা করে — সাধারণ ভিজিটরের ক্ষেত্রে সেটা `false`,
   তাই কোনো Firebase ফাইল কখনো ডাউনলোড হয় না।
   ========================================================================== */

import { SYNC_META_KEYS, OPTIONAL_KEYS } from "../core/keys.js";

/** Firebase JS SDK-র CDN ভার্সন (কেবল ওনার সাইন-ইনের সময় লোড হয়)। */
export const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/13.2.0/";

/** ক্লায়েন্ট আইডেন্টিফায়ার — সিক্রেট নয়, আসল সুরক্ষা Firestore Rules-এ। */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA7v66WEJHsP0l8cB1eoSmejaAcIp3YEdE",
  authDomain: "muktadir-s-life-garden.firebaseapp.com",
  projectId: "muktadir-s-life-garden",
  storageBucket: "muktadir-s-life-garden.firebasestorage.app",
  messagingSenderId: "102559285775",
  appId: "1:102559285775:web:a618a7ee7ac7051822d97a",
};

/** সিঙ্ক-সম্পর্কিত localStorage কী (কোর রেজিস্ট্রি থেকে)। */
export const SYNC_KEYS = {
  /** সব সিঙ্কে ব্যবহৃত: এই ডিভাইস ওনার কিনা */
  hint: SYNC_META_KEYS.ownerHint,
  /** সব সিঙ্কে ব্যবহার: ডিভাইস-আইডি */
  dev: OPTIONAL_KEYS.device,
  /** গার্ডেন সিঙ্ক: শেষ সিঙ্ক-সময় */
  ownerTs: SYNC_META_KEYS.localTs,
  /** গার্ডেন সিঙ্ক: ক্লাউড-লিংক ফ্ল্যাগ */
  ownerLinked: SYNC_META_KEYS.cloudLinked,
  /** ফিনান্স সিঙ্ক: শেষ সিঙ্ক-সময় */
  financeTs: SYNC_META_KEYS.financeTs,
  /** ফিনান্স সিঙ্ক: ক্লাউড-লিংক ফ্ল্যাগ */
  financeLinked: SYNC_META_KEYS.financeLinked,
};

/**
 * এই ডিভাইসে ওনার সাইন-ইন করা আছে কিনা।
 * ডিফল্ট অবস্থা `false` — নতুন ভিজিটরের ক্ষেত্রে সবসময় false।
 * @returns {boolean}
 */
export function isOwnerDevice() {
  try {
    return !!localStorage.getItem(SYNC_KEYS.hint);
  } catch {
    return false;
  }
}

/** কনফিগটি সত্যিকারেরভাবে পূরণ করা আছে কিনা (placeholder থাকলে false)। @returns {boolean} */
export function isSyncConfigured() {
  const k = FIREBASE_CONFIG.apiKey;
  return (
    typeof k === "string" &&
    k.length > 20 &&
    !k.includes("PASTE") &&
    !k.includes("YOUR_") &&
    FIREBASE_CONFIG.projectId !== ""
  );
}

/**
 * সিঙ্ক চালু করা যাবে কিনা — দুটো শর্ত পূরণ হতে হবে:
 *   ১) ডিভাইসটি ওনারের, এবং ২) কনফিগ সম্পূর্ণ।
 * @returns {boolean}
 */
export function canSync() {
  return isOwnerDevice() && isSyncConfigured();
}

/**
 * নতুন ডিভাইসে/লোকালে **সাইন-ইন করা যাবে কিনা**।
 *
 * এখানে `isOwnerDevice()` চেক **করা হয় না** — কারণ ঠিক সাইন-ইনের পরেই
 * `plg-owner-hint` তৈরি হয়। চেক করলে ডেডলক: hint ছাড়া সাইন-ইন হবে না,
 * আর hint সাইন-ইন ছাড়া আসবে না। শর্ত কেবল কনফিগ সম্পূর্ণ কিনা।
 *
 * এটি শুধু গোপন জেসচারে (প্রোফাইল-ফর্মে ৫ বার ট্যাপ) খোলা ওনার প্যানেল থেকে
 * ডাকা হয় — কোনো ব্যাকগ্রাউন্ড বা স্বয়ংক্রিয় কল নয়।
 * @returns {boolean}
 */
export function canSignIn() {
  return isSyncConfigured();
}

/**
 * সাইন-ইনের জন্য প্রয়োজনীয় শর্ত না থাকলে ত্রুটি দেয়।
 * @param {string} [where]
 * @returns {never}
 */
export function requireSignIn(where = "signIn") {
  const e = new Error(
    `sync-not-configured (${where}): Firebase কনফিগ সম্পূর্ণ নয়`,
  );
  e.code = "sync-not-configured";
  throw e;
}

/**
 * শুধুমাত্র ওনার ডিভাইসে কল করুন। ভিজিটর হলে কোনো নেটওয়ার্ক কল ছাড়াই ত্রুটি দেয়।
 * @param {string} [where] কোন জায়গা থেকে ডাকা হয়েছে (ডিবাগ-বার্তার জন্য)
 * @returns {never}
 */
export function requireSync(where = "sync") {
  const e = new Error(
    `sync-denied (${where}): এই ডিভাইস ওনার নয় অথবা কনফিগ অসম্পূর্ণ`,
  );
  e.code = "sync-denied";
  throw e;
}

/** কতবার Firebase SDK আমদানি হয়েছে (টেস্টে যাচাইয়ের জন্য; ভিজিটরের কাছে সবসময় ০)। */
let sdkLoads = 0;
export const sdkLoadCount = () => sdkLoads;

/**
 * Firebase SDK আমদানি করে ফেরত দেয় (app + auth + firestore)।
 * **এটিই একমাত্র জায়গা যেখানে বাইরের কোড লোড হয়** — গার্ড এখানেই বাধ্যতামূলক।
 *
 * দুটি পথ:
 *   • ডিফল্ট (পেজ লোড / অটো-সিঙ্ক): `canSync()` — ওনার ডিভাইস না হলে এক ধাপও এগোয় না।
 *     সাধারণ ভিজিটরের ক্ষেত্রে এখানেই থেকে যায়, কোনো ফাইল লোড হয় না।
 *   • `{ interactive: true }` (গোপন জেসচারে খোলা ওনার প্যানেল → নতুন ডিভাইসে
 *     সাইন-ইন): শুধু কনফিগ যাচাই। এখানে owner-hint চেক করলে ডেডলক হয় —
 *     hint তৈরি হয় ঠিক সাইন-ইনের পরেই।
 *
 * @param {{interactive?: boolean}} [opts]
 * @returns {Promise<Record<string, any>>}
 */
export async function loadFirebaseSdk(opts = {}) {
  const { interactive = false } = opts;
  if (interactive) {
    if (!canSignIn()) requireSignIn("loadFirebaseSdk:interactive");
  } else if (!canSync()) {
    requireSync("loadFirebaseSdk");
  }
  sdkLoads++;
  const [a, b, c] = await Promise.all([
    import(FIREBASE_SDK + "firebase-app.js"),
    import(FIREBASE_SDK + "firebase-auth.js"),
    import(FIREBASE_SDK + "firebase-firestore.js"),
  ]);
  return { ...a, ...b, ...c };
}

/**
 * ডিভাইস-আইডি তৈরি/পড়ে ফেরত দেয় (সিঙ্ক payload-এ `by:` হিসেবে যায়)।
 * @returns {string}
 */
export function ensureDeviceId() {
  const ls = localStorage;
  let id = null;
  try {
    id = ls.getItem(SYNC_KEYS.dev);
  } catch {
    /* ignore */
  }
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    try {
      ls.setItem(SYNC_KEYS.dev, id);
    } catch {
      /* ignore */
    }
  }
  return id;
}

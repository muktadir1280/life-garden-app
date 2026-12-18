/* @ts-check */
/* ==========================================================================
   ধাপ ৩ — core/keys.js
   localStorage-এর সব কী এক জায়গায়। নতুন কী যোগ করতে চাইলে এখানেই লিখুন —
   কোথাও হার্ডকোড করবেন না। এর ফলে রিসেট, ব্যাকআপ ও সিঙ্ক — তিনটিই একই
   তালিকা দেখে কাজ করে, কোনো কী আটকে যাওয়ার সম্ভাবনা থাকে না।

   তিনটি শ্রেণি:
     • ডেটা/সেটিংস  → রিসেটে মুছে যায়
     • ঐচ্ছিক       → ব্যবহারকারী রিসেটের সময় রাখতে পারেন (থিম, ডিভাইস আইডি)
     • সিঙ্ক মেটা   → কখনোই রিসেটে মুছবে না (ওনারের Firebase সিঙ্ক অক্ষত থাকে)
   ========================================================================== */

/** ডেটা ও সেটিংস — ফুল রিসেটে মুছে যায়। */
export const DATA_KEYS = {
  /** বাগানের প্রতিদিনের চেক-ইন (সবচেয়ে বড় ডেটা) */
  data: "plg-data-v1",
  /** নাম, জন্মতারিখ, লিঙ্গ */
  profile: "plg-profile-v1",
  /** গার্ডেনে কত দিন দেখাবে (14/30/…) */
  range: "plg-range",
  /** রিপোর্টের পড়ার রেঞ্জ */
  booksRange: "plg-books-range",
  /** সর্বশেষ ব্যাকআপের তারিখ (স্ট্যাম্প) */
  lastBackup: "plg-last-backup",
  /** ঘুমের লক্ষ্য-সময় */
  sleepWake: "plg-sleep-wake",
  /** সাপ্তাহিক রিপোর্ট দেখা হয়েছে কিনা */
  reportSeen: "plg-report-seen",
  /** ফিনান্সের সব লেনদেন/হিসাব */
  finance: "plg-finance-v1",
  /** ফিনান্সের আগের/ডেমো কপি */
  financePrev: "plg-finance-prev",
  /** ফিনান্সের পিন লক */
  financeLock: "plg-finance-lock",
  /** ডেভ HUD চালু কিনা (?perf=1) */
  perf: "plg-perf",
};

/** ঐচ্ছিক — রিসেটের ডায়ালগে আলাদা চেকবক্স দিয়ে রাখা যায় (ডিফল্ট: রাখা)। */
export const OPTIONAL_KEYS = {
  /** লাইট/ডার্ক থিম — রাখলে পরেরবার একই চেহারা */
  theme: "plg-theme",
  /** এই ডিভাইসের সিঙ্ক-আইডি (`by:` ফিল্ডে যায়) — মুছলে পরের লোডে নতুনটি তৈরি হয় */
  device: "plg-device-id",
};

/** সিঙ্ক মেটাডেটা — রিসেট কখনোই এগুলো ছোঁয় না। */
export const SYNC_META_KEYS = {
  /** এই ডিভাইস ওনারের কিনা (সিঙ্ক চালু/বন্ধের একমাত্র সূচক) */
  ownerHint: "plg-owner-hint",
  /** শেষ লোকাল সিঙ্ক-সময় */
  localTs: "plg-local-ts",
  /** ক্লাউডে লিংক হয়েছে কিনা (গার্ডেন) */
  cloudLinked: "plg-cloud-linked",
  /** ক্লাউডে লিংক হয়েছে কিনা (ফিনান্স) */
  financeLinked: "plg-finance-linked",
  /** শেষ ফিনান্স সিঙ্ক-সময় */
  financeTs: "plg-finance-ts",
};

/** ব্যাকআপ payload-এ যা যা থাকে (নতুন কী যোগ করলে এখানেও যোগ করুন)। */
export const BACKUP_KEYS = [DATA_KEYS.data, DATA_KEYS.profile];

/**
 * ফুল রিসেটে মুছে যাওয়ার তালিকা (ঐচ্ছিকগুলো বাদ)।
 * @returns {string[]}
 */
export function eraseKeys(keep = {}) {
  const out = Object.values(DATA_KEYS);
  if (!keep.theme) out.push(OPTIONAL_KEYS.theme);
  if (!keep.device) out.push(OPTIONAL_KEYS.device);
  return out;
}

/** রিসেটে যা কখনোই মুছবে না। @returns {string[]} */
export function protectedKeys() {
  return [...Object.values(SYNC_META_KEYS), OPTIONAL_KEYS.device, OPTIONAL_KEYS.theme];
}

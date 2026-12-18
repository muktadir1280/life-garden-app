/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/keys.js — রিপোর্ট মডিউলের localStorage কী
   আগে js/extras.js-এর অংশ ছিল। ধাপ ৩ থেকে মান কোর রেজিস্ট্রি থেকে আসে,
   তাই কোনো কী দুই জায়গায় আলাদা করে লিখতে হয় না।
   ========================================================================== */

import { DATA_KEYS } from "../core/keys.js";

/** রিপোর্ট মডিউলের কী (পুরনো নামগুলো অপরিবর্তিত, শুধু মান কেন্দ্রীকৃত)। */
export const K = {
  data: DATA_KEYS.data,
  profile: DATA_KEYS.profile,
  range: DATA_KEYS.booksRange,
  backup: DATA_KEYS.lastBackup,
  wake: DATA_KEYS.sleepWake,
};

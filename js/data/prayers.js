/* @ts-check */
/* ==========================================================================
   ধাপ ২ — data/prayers.js
   পাঁচটি নামাজের সংজ্ঞা। নতুন ট্র্যাকিং আইটেম যোগ করতে চাইলে এখানে একটি অবজেক্ট
   যোগ করলেই হবে — UI (চিপ, ফুল, ফর্ম) নিজে থেকে অনুসরণ করে।
   ========================================================================== */

/** @typedef {{ id: string, name: string, icon: string, color: string }} Prayer */

/** @type {Prayer[]} */
export const PRAYERS = [
  { id: "fajr", name: "Fajr", icon: "🌅", color: "#ff8fb1" },
  { id: "dhuhr", name: "Dhuhr", icon: "☀️", color: "#fcc419" },
  { id: "asr", name: "Asr", icon: "🌤️", color: "#ff922b" },
  { id: "maghrib", name: "Maghrib", icon: "🌇", color: "#e64980" },
  { id: "isha", name: "Isha", icon: "🌙", color: "#8ea2ff" },
];

/**
 * একটি দিনে কতটি নামাজ হয়েছে (০–৫)।
 * @param {{ prayers?: Record<string, boolean> }} d
 * @returns {number}
 */
export const prayerCount = (d) => PRAYERS.filter((p) => d.prayers?.[p.id]).length;

/* @ts-check */
/* ==========================================================================
   ধাপ ২ — ui/greeting.js — সম্ভাষণ
   এখান থেকেই বদলান: নতুন যোগ করলে সরাসরি এই ফাইলে লিখুন, কোড ছড়িয়ে দিতে হবে না।
   ========================================================================== */

import { CONFIG } from "../config.js";

export function greetingFor(hour) {
  const g = CONFIG.greeting;
  if (hour >= g.night || hour < g.morning)
    return { text: "Good Night", icon: "🌙" };
  if (hour < g.afternoon) return { text: "Good Morning", icon: "🌅" };
  if (hour < g.evening) return { text: "Good Afternoon", icon: "☀️" };
  return { text: "Good Evening", icon: "🌇" };
}

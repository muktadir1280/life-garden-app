/* ==========================================================================
   CONFIG — ছোটখাটো সেটিং এখান থেকে বদলান।
   ========================================================================== */
export const CONFIG = {
  // দিনে কত ঘণ্টা স্ক্রিন টাইমের পর আগাছা গজানো শুরু হবে
  screenOk: 3,

  // সম্ভাষণের সময়সীমা (২৪ ঘণ্টার হিসাবে, ঘণ্টার সংখ্যা)
  //   morning   থেকে → Good Morning
  //   afternoon থেকে → Good Afternoon
  //   evening   থেকে → Good Evening
  //   night     থেকে (পরদিন morning পর্যন্ত) → Good Night
  greeting: { morning: 5, afternoon: 12, evening: 17, night: 20 },
};

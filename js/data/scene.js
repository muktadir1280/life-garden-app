/* @ts-check */
/* ==========================================================================
   ধাপ ২ — data/scene.js
   বাগানের "চেহারা" নিয়ন্ত্রণকারী সেটিংস। নতুন ফিচার/দৃশ্য যোগ করার সময়
   হার্ডকোড না করে এখানে বা এর মতো ডেটা-ফাইলে রাখুন।
   ========================================================================== */

export const SCENE = {
  leafSize: 1.35, // size of tree leaves: 1 = the old size, 1.35 = bigger, 2 = very big
  leafDensity: 1.4, // how many leaves on each twig (1 = old amount, 2 = twice as many)
  butterflyMax: 7, // most butterflies shown (when screen time is lowest)
  butterflyMin: 0, // butterflies that are always there in the daytime
  fruitSize: 1.3, // size of the fruits on the tree: 1 = old size, 1.5 = bigger, 0.8 = smaller
};

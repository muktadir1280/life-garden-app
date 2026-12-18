/* @ts-check */
/* ==========================================================================
   ধাপ ২ — lib/dom.js
   DOM-এর ছোট সহায়ক। শুধু এখানেই টোস্টের টাইমার রাখা হয় (একাধিক মডিউল থেকে
   একই টোস্ট ব্যবহার করলেও আগেরটা বাতিল হবে)।
   ========================================================================== */

/**
 * @param {string} sel @param {ParentNode} [root]
 * @returns {Element | null}
 */
export const $ = (sel, root = document) => root.querySelector(sel);

/**
 * @param {string} sel @param {ParentNode} [root]
 * @returns {Element[]}
 */
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/**
 * উপাদান দেখান/লুকান ("hidden" ক্লাস দিয়ে)।
 * @param {Element | null} el @param {boolean} on
 */
export const show = (el, on) => el && el.classList.toggle("hidden", !on);

/** HTML থেকে বিশুদ্ধ টেক্সট (XSS রোধ) @param {unknown} s @returns {string} */
export const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

let toastTimer = 0;

/** স্ক্রিনের নিচে সংক্ষিপ্ত বার্তা দেখান (৩.২ সেকেন্ড)। @param {string} msg */
export function toast(msg) {
  const t = /** @type {HTMLElement | null} */ ($("#toast"));
  if (!t) return;
  t.textContent = msg;
  show(t, true);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => show(t, false), 3200);
}

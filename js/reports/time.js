/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/time.js — সময়/ঘুমের হিসাব ও টাইম-ইনপুট
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { pad } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { K } from "./keys.js";

export const TM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const toMin = (s) => {
  const m = TM.exec(s || "");
  return m ? +m[1] * 60 + +m[2] : null;
};
export const fmtClock = (t) => {
  t = ((Math.round(t) % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  return `${h % 12 || 12}:${pad(t % 60)} ${h < 12 ? "AM" : "PM"}`;
};
export const fmt12 = (s) => {
  const t = toMin(s);
  return t == null ? "" : fmtClock(t);
};
export const fmtDur = (m) => {
  m = Math.round(m);
  const h = Math.floor(m / 60),
    r = m % 60;
  return h ? (r ? `${h} h ${r} m` : `${h} h`) : `${r} m`;
};
/** ঘুমের মিনিট (মাঝরাত পার হলে +২৪ ঘণ্টা); কোনো সময় না থাকলে null */
export function sleepMin(x) {
  const a = toMin(x?.sleepStart),
    b = toMin(x?.sleepEnd);
  if (a == null || b == null) return null;
  let d = b - a;
  if (d < 0) d += 1440;
  return d > 0 ? d : null;
}
/** বয়স অনুযায়ী ঘুমের লক্ষ্য — জন্মতারিখ থেকে এখনই হিসাব হয় */
export function sleepGoal() {
  let age = null;
  try {
    const p = JSON.parse(localStorage.getItem(K.profile));
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p?.dob || "");
    if (m) {
      const n = new Date();
      age = n.getFullYear() - +m[1];
      const mo = n.getMonth() + 1;
      if (mo < +m[2] || (mo === +m[2] && n.getDate() < +m[3])) age--;
    }
  } catch {}
  const ok = age != null && age >= 6 && age <= 120;
  const t = !ok
    ? [7, 9, 8]
    : age <= 12
      ? [9, 12, 10]
      : age <= 17
        ? [8, 10, 9]
        : age <= 64
          ? [7, 9, 8]
          : [7, 8, 7.5];
  return {
    age: ok ? age : null,
    min: t[0],
    max: t[1],
    goal: t[2],
    label: `${t[0]}–${t[1]} h` };
}
export const wakeGoal = () => {
  const v = localStorage.getItem(K.wake);
  return toMin(v) != null ? v : "06:00";
};
/** সময় বাছাইয়ের তিনটা ড্রপডাউন: ঘণ্টা : মিনিট AM/PM */
export function timeSel(id, val, ap0, blank = true) {
  const t = toMin(val),
    hr = t == null ? "" : String(Math.floor(t / 60) % 12 || 12),
    mi = t == null ? 0 : t % 60,
    ap = t == null ? ap0 : Math.floor(t / 60) < 12 ? "AM" : "PM";
  const o = (v, txt, on) =>
    `<option value="${v}"${on ? " selected" : ""}>${txt}</option>`;
  let hs = blank ? o("", "–", hr === "") : "";
  for (let i = 1; i <= 12; i++) hs += o(i, i, hr === String(i));
  let ms = "";
  for (let i = 0; i < 60; i++) ms += o(i, pad(i), mi === i);
  return `<span class="plg-tsel" data-t="${id}" data-ap="${ap0}"><select class="input" data-p="h" aria-label="Hour">${hs}</select><b>:</b><select class="input" data-p="m" aria-label="Minute">${ms}</select><select class="input" data-p="a" aria-label="AM or PM">${o("AM", "AM", ap === "AM")}${o("PM", "PM", ap === "PM")}</select></span>`;
}
export function readT(root) {
  if (!root) return "";
  const h = root.querySelector('[data-p="h"]').value;
  if (h === "") return "";
  const m = +root.querySelector('[data-p="m"]').value,
    pm = root.querySelector('[data-p="a"]').value === "PM";
  return `${pad((+h % 12) + (pm ? 12 : 0))}:${pad(m)}`;
}
export function writeT(root, val) {
  const t = toMin(val),
    q = (p) => root.querySelector(`[data-p="${p}"]`);
  if (t == null) {
    q("h").value = "";
    q("m").value = "0";
    q("a").value = root.dataset.ap;
    return;
  }
  const h = Math.floor(t / 60);
  q("h").value = String(h % 12 || 12);
  q("m").value = String(t % 60);
  q("a").value = h < 12 ? "AM" : "PM";
}

/* ---------- data ---------- */

/* @ts-check */
/* ==========================================================================
   ধাপ ২ — core/storage.js
   এই ফোনের localStorage সব সংরক্ষণ — কোনো ক্লাউড নেই। প্রতিটি ব্যবহারকারীর
   ডেটা তার নিজের ব্রাউজারে থাকে, তাই একই ওয়েব অ্যাপে সবার ডেটা আলাদা।

   নতুন key যোগ করলে এখানে যোগ করুন — কোথাও হার্ডকোড করবেন না।
   ========================================================================== */

import { PRAYERS } from "../data/prayers.js";
import { hash, lastKeys } from "../lib/util.js";
import { isBlankDay } from "./stats.js";
import { DATA_KEYS } from "./keys.js";

/** localStorage-এর মূল কী দুটি (সম্পূর্ণ তালিকা core/keys.js-এ)। */
export const LS = { data: DATA_KEYS.data, profile: DATA_KEYS.profile };

/** কাঁচা localStorage থেকে পুরো ইতিহাস পড়ে। @returns {Record<string, any>} */
function readAll() {
  try {
    return JSON.parse(localStorage.getItem(LS.data) || "{}") || {};
  } catch {
    return {};
  }
}

export class LocalAdapter {
  constructor() {
    /** @type {Set<(d: Record<string, any>) => void>} */
    this.subs = new Set();
    addEventListener("storage", (e) => {
      if (e.key === LS.data) this._emit();
    });
    this._tidy(); // আগের ফাঁকা রেকর্ড সাফ
  }
  /** @returns {Record<string, any>} */
  _read() {
    return readAll();
  }
  _tidy() {
    const all = this._read();
    let dirty = false;
    for (const k of Object.keys(all)) {
      if (isBlankDay(all[k])) {
        delete all[k];
        dirty = true;
      }
    }
    if (dirty) localStorage.setItem(LS.data, JSON.stringify(all));
  }
  _emit() {
    const d = this._read();
    this.subs.forEach((f) => f(d));
  }
  /**
   * নতুন ডেটা এলে ডাকুন; ফিরে যাওয়ার ফাংশন পাবেন।
   * @param {(d: Record<string, any>) => void} cb
   */
  subscribe(cb) {
    this.subs.add(cb);
    cb(this._read());
    return () => this.subs.delete(cb);
  }
  /** @param {any} day */
  async saveDay(day) {
    const all = this._read();
    const merged = { ...all[day.date], ...day, updatedAt: Date.now() };
    if (!merged.rest) delete merged.rest;
    if (isBlankDay(merged)) delete all[day.date];
    else all[day.date] = merged;
    localStorage.setItem(LS.data, JSON.stringify(all));
    this._emit();
  }
  async clearAll() {
    localStorage.removeItem(LS.data);
    this._emit();
  }
}

/** প্রোফাইল (নাম, জন্মতারিখ, লিঙ্গ) — না থাকলে null। @returns {any} */
export function getProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(LS.profile) || "null");
    return p && p.name ? p : null;
  } catch {
    return null;
  }
}

/** @param {any} p */
export function saveProfile(p) {
  localStorage.setItem(LS.profile, JSON.stringify(p));
}

/**
 * নতুন/খালি ব্যবহারকারীর জন্য ডেমো ইতিহাস (শুধু দেখানোর জন্য — সেভ হয় না)।
 * আসল ডেটা এলে `currentMap()` স্বয়ংক্রিয়ভাবে ডেমো বাদ দেয়।
 * @returns {Record<string, any>}
 */
export function demoData() {
  const notes = [
    "Helped a neighbour with groceries",
    "Donated to the local food bank",
    "Visited a sick friend",
    "Fed the street cats",
    "Gave sadaqah after Jumu'ah",
    "Taught a younger student",
  ];
  const m = {};
  lastKeys(30).forEach((k, i) => {
    const prayers = {};
    PRAYERS.forEach(
      (p, j) => (prayers[p.id] = hash(i + 1, j + 20) > (i > 25 ? 0.05 : 0.22)),
    );
    const deeds = Math.floor(hash(i, 4) * 3.5);
    m[k] = {
      date: k,
      prayers,
      study: +(0.5 + hash(i, 2) * 4).toFixed(2),
      screen: +(i >= 27 ? 1.5 + hash(i, 3) * 1.5 : 1.5 + hash(i, 3) * 6.5).toFixed(2),
      deeds,
      quran: Math.floor(hash(i, 5) * 12),
      note: deeds ? notes[i % notes.length] : "",
    };
  });
  return m;
}

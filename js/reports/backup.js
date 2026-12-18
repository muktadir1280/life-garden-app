/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/backup.js — JSON Export/Import ব্যাকআপ
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { todayKey, parseKey, clampNum, plural } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { K } from "./keys.js";
import { TM } from "./time.js";
import { PR, days, load, parseMap, info } from "./store.js";
import { pg } from "./pages.js";

export let bmsg = null;
export const say = (text, bad = false) => {
  bmsg = { text, bad };
  renderBackup();
};
export function ago(k) {
  if (!k) return null;
  const n = Math.round((parseKey(todayKey()) - parseKey(k)) / 864e5);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}
export function renderBackup() {
  const el = $("#slot-backup");
  if (!el) return;
  const last = localStorage.getItem(K.backup),
    cnt = Object.values(days).filter((r) => info(r).logged).length;
  const a = ago(last);
  const stale =
    cnt > 0 &&
    (!last || Math.round((parseKey(todayKey()) - parseKey(last)) / 864e5) > 7);
  el.innerHTML = `<div class="card plg-x">
    <div class="plg-h"><div><h2 class="plg-t">💾 Backup</h2>
      <div class="plg-s">Your garden lives on this device. Save a copy now and then, so a lost phone or a deleted app doesn't erase it.</div></div></div>
    <div class="plg-actions">
      <button type="button" class="btn btn-primary" data-act="export">⬇️ Export backup</button>
      <button type="button" class="btn btn-ghost" data-act="import">⬆️ Import backup</button>
    </div>
    <!-- ধাপ ৩: দুই-ধাপের রিসেট (প্রথমে ব্যাকআপের সতর্কতা) — reports/reset.js -->
    <div class="plg-s" style="margin-top:.85rem;padding-top:.75rem;border-top:1px dashed rgba(255,255,255,.14)">
      Starting over on this device?
      <button type="button" class="btn btn-ghost" data-act="reset"
        style="margin-left:.35rem;padding:.3rem .7rem;font-size:.82rem">🧹 Reset this device</button>
    </div>
    <div class="plg-s ${stale ? "plg-warn" : ""}">Last backup: ${a || "never"} · ${plural(cnt, "day")} logged${stale ? " — time for a new backup" : ""}</div>
    ${bmsg ? `<div class="plg-msg ${bmsg.bad ? "bad" : ""}">${bmsg.text}</div>` : ""}
  </div>`;
}
export function doExport() {
  const map = parseMap(localStorage.getItem(K.data)),
    n = Object.keys(map).length;
  if (!n) return say("Nothing to back up yet.", true);
  let profile = null;
  try {
    profile = JSON.parse(localStorage.getItem(K.profile));
  } catch {}
  const payload = {
    app: "life-garden",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: map,
    profile,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `life-garden-backup-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  localStorage.setItem(K.backup, todayKey());
  say(`Backup saved (${plural(n, "day")}) ✓ Look in your Downloads folder.`);
}
export function clearBackupMsg() {
  bmsg = null;
}
export function cleanDay(k, v) {
  const pr = {};
  PR.forEach((id) => (pr[id] = !!(v.prayers && v.prayers[id])));
  const out = {
    date: k,
    prayers: pr,
    study: clampNum(v.study, 0, 24),
    screen: clampNum(v.screen, 0, 24),
    deeds: Math.round(clampNum(v.deeds, 0, 100)),
    quran: Math.round(clampNum(v.quran, 0, 2000)),
    note: String(v.note || "").slice(0, 120),
    updatedAt: +v.updatedAt || 0,
  };
  const pg = Math.round(clampNum(v.pages, 0, 5000));
  if (pg) out.pages = pg;
  if (TM.test(String(v.sleepStart || ""))) out.sleepStart = v.sleepStart;
  if (TM.test(String(v.sleepEnd || ""))) out.sleepEnd = v.sleepEnd;
  if (v.rest === true) out.rest = true;
  return out;
}
export async function doImport(file) {
  if (!file) return;
  if (file.size > 5e6) return say("That file is too large.", true);
  let obj;
  try {
    obj = JSON.parse(await file.text());
  } catch {
    return say("That file is not a valid backup.", true);
  }
  if (
    !obj ||
    obj.app !== "life-garden" ||
    !obj.data ||
    typeof obj.data !== "object"
  )
    return say("That file is not a Life Garden backup.", true);
  const clean = {};
  let n = 0;
  for (const [k, v] of Object.entries(obj.data)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== "object") continue;
    clean[k] = cleanDay(k, v);
    n++;
  }
  if (!n) return say("The backup contains no days.", true);
  const when = String(obj.exportedAt || "").slice(0, 10) || "unknown date";
  if (
    !confirm(
      `Import ${plural(n, "day")} from this backup (exported ${when})?\n\nDays you already have are kept unless the backup has a newer version.`,
    )
  )
    return;
  const local = parseMap(localStorage.getItem(K.data));
  let added = 0,
    upd = 0;
  for (const k of Object.keys(clean)) {
    const cur = local[k];
    if (!cur) {
      local[k] = clean[k];
      added++;
    } else if ((clean[k].updatedAt || 0) > (+cur.updatedAt || 0)) {
      local[k] = clean[k];
      upd++;
    }
  }
  localStorage.setItem(K.data, JSON.stringify(local));
  // profile
  const p = obj.profile;
  if (
    p &&
    typeof p.name === "string" &&
    p.name.trim() &&
    /^\d{4}-\d{2}-\d{2}$/.test(p.dob || "") &&
    ["male", "female", "other"].includes(p.gender)
  ) {
    const np = {
      name: p.name.trim().slice(0, 40),
      dob: p.dob,
      gender: p.gender,
    };
    let cur = null;
    try {
      cur = JSON.parse(localStorage.getItem(K.profile));
    } catch {}
    if (!cur || !cur.name) localStorage.setItem(K.profile, JSON.stringify(np));
    else if (
      (cur.name !== np.name ||
        cur.dob !== np.dob ||
        cur.gender !== np.gender) &&
      confirm(
        `Also replace your profile with the one from the backup (${np.name})?`,
      )
    )
      localStorage.setItem(K.profile, JSON.stringify(np));
  }
  // ধাপ ৩: মেমরি-স্টেটও এখনই হালনাগাদ — রিলোড না হওয়া পর্যন্ত পুরনো সংখ্যা
  // দেখানো বন্ধ, আর নিচের `renderBackup()` সঠিক সংখ্যা দেখায়। কোনো আচরণ বদলায় না।
  load();
  say(`Imported ✓ ${added} new, ${upd} updated. Reloading…`);
  setTimeout(() => location.reload(), 1700);
}

/* ==========================================================================
   5) PAGES INPUT (inside the Check-in form)
   ========================================================================== */

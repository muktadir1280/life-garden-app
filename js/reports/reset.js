/* @ts-check */
/* ==========================================================================
   ধাপ ৩ — reports/reset.js
   নিরাপদ ফুল রিসেট: দুই ধাপের কনফার্মেশন, প্রথমে ব্যাকআপের সতর্কতা।

   যা মুছে যায় : DATA_KEYS (বাগান, প্রোফাইল, ফিনান্স, রেঞ্জ, স্ট্যাম্প …)
   যা অপশন     : থিম ও ডিভাইস-আইডি (ডিফল্ট রাখা থাকে)
   যা কখনোই না : SYNC_META_KEYS (owner-hint, সিঙ্ক-টাইমস্ট্যাম্প, linked-ফ্ল্যাগ)
                  → ওনারের Firebase সিঙ্ক রিসেটে কখনো নষ্ট হয় না।

   রিসেটের পর মেমরি-স্টেট পুনরায় লোড করা হয় এবং পেজ রিলোড হয় — তাই
   কোনো `undefined` বা পুরোনো ক্যাশড স্টেট থাকে না।
   ========================================================================== */

import { DATA_KEYS, OPTIONAL_KEYS, SYNC_META_KEYS, eraseKeys, protectedKeys } from "../core/keys.js";
import { days, load, info } from "./store.js";
import { doExport, say } from "./backup.js";

/** কোন কীগুলো মুছে যাবে — ঐচ্ছিকগুলো বাদ দিয়ে। */
export { eraseKeys, protectedKeys, DATA_KEYS, OPTIONAL_KEYS, SYNC_META_KEYS };

/** রিসেটের আগে কী কী মুছবে সেই সংক্ষিপ্ত সারসংক্ষেপ। */
export function resetSummary() {
  const logged = Object.values(days).filter((r) => info(r).logged).length;
  const has = (k) => {
    try {
      return !!localStorage.getItem(k);
    } catch {
      return false;
    }
  };
  return {
    days: logged,
    profile: has(DATA_KEYS.profile),
    finance: has(DATA_KEYS.finance),
    settings: has(DATA_KEYS.range) || has(DATA_KEYS.booksRange) || has(DATA_KEYS.sleepWake),
  };
}

/**
 * সব নির্ধারিত কী মুছে দেয়, মেমরি পরিষ্কার করে, চাইলে পেজ রিলোড করে।
 * @param {{keepTheme?: boolean, keepDevice?: boolean, reload?: boolean}} [opts]
 * @returns {{removed: string[], kept: string[]}}
 */
export function performReset(opts = {}) {
  const { keepTheme = true, keepDevice = true, reload = true } = opts;
  const keep = new Set(protectedKeys());
  if (!keepTheme) keep.delete(OPTIONAL_KEYS.theme);
  if (!keepDevice) keep.delete(OPTIONAL_KEYS.device);

  const removed = [];
  for (const key of eraseKeys({ theme: keepTheme, device: keepDevice })) {
    if (keep.has(key)) continue;
    try {
      localStorage.removeItem(key);
      removed.push(key);
    } catch {
      /* ignore */
    }
  }

  // reports-এর মেমরি-স্টেট (`raw`, `days`) এখনই খালি করা — রিলোড না হলেও পুরনো ডেটা না থাকুক
  try {
    load();
  } catch {
    /* ignore */
  }

  // app.js-এর LocalAdapter-কে জানানো (একই ট্যাবে storage ইভেন্ট আসে না, তাই সিনথেটিক)
  try {
    if (typeof StorageEvent === "function" && typeof window === "object") {
      window.dispatchEvent(new StorageEvent("storage", { key: DATA_KEYS.data }));
    }
  } catch {
    /* ignore */
  }

  if (reload && typeof location === "object" && typeof location.reload === "function") {
    say("Reset done ✓ Reloading…");
    setTimeout(() => location.reload(), 900);
  }
  return { removed, kept: [...keep] };
}

/* ---------------------------------------------------------------------- */
/*  দুই-ধাপের ডায়ালগ                                                      */
/* ---------------------------------------------------------------------- */

let modal = null;
let step = 1;
let acked = false;
let keepTheme = true;
let keepDevice = true;

const box = (on) => (on ? "✓" : "☐");

function close() {
  if (modal) {
    modal.remove();
    modal = null;
  }
}

function paint() {
  if (!modal) return;
  const s = resetSummary();
  const lines = [];
  if (s.days) lines.push(`<li>${s.days} logged day${s.days === 1 ? "" : "s"} of your garden</li>`);
  if (s.profile) lines.push("<li>Your profile (name, date of birth, gender)</li>");
  if (s.finance) lines.push("<li>Finance: accounts, transactions, loans</li>");
  if (s.settings) lines.push("<li>Settings (date range, reading range, sleep goal)</li>");
  if (!lines.length) lines.push("<li>Nothing to erase — this device is already clean</li>");

  const kept = [
    "Cloud sync sign-in &amp; sync timestamps",
    keepTheme ? "your theme (light/dark)" : null,
    keepDevice ? "this device's sync id" : null,
  ].filter(Boolean);

  const btn = (id, t, bg, fg = "#fff") =>
    `<button data-r="${id}" style="flex:1;min-width:120px;padding:12px;border-radius:12px;border:0;font-size:15px;font-weight:600;color:${fg};background:${bg};cursor:pointer">${t}</button>`;

  if (step === 1) {
    modal.innerHTML = `
      <div style="background:#1f2937;color:#f3f4f6;border-radius:18px;padding:20px;width:100%;max-width:420px;font-family:inherit;max-height:86vh;overflow:auto">
        <div style="font-size:17px;font-weight:700">⚠️ Reset this device</div>
        <p style="margin-top:10px;font-size:14px;line-height:1.55;color:#d1d5db">
          This erases everything below <b>from this browser only</b>. Your garden will start
          fresh (demo) and your finance records will be empty.
        </p>
        <div style="margin-top:10px;padding:12px;border-radius:12px;background:#7f1d1d;border:1px solid #b91c1c">
          <div style="font-size:14px;font-weight:700;color:#fecaca">1. Export a backup first</div>
          <div style="margin-top:4px;font-size:13px;line-height:1.5;color:#fecaca">
            After a reset this phone cannot give the data back. Save the file somewhere safe.
          </div>
          <button data-r="export" style="margin-top:10px;padding:10px 14px;border-radius:10px;border:0;font-size:14px;font-weight:600;color:#fff;background:#059669;cursor:pointer">
            ⬇️ Export backup now
          </button>
        </div>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;font-size:14px;cursor:pointer">
          <input type="checkbox" data-r="ack" ${acked ? "checked" : ""} style="margin-top:3px">
          <span>I have exported and stored my backup file.</span>
        </label>
        <div style="margin-top:12px;font-size:12.5px;color:#9ca3af">What will be erased</div>
        <ul style="margin:6px 0 0;padding-left:18px;font-size:13px;color:#d1d5db">${lines.join("")}</ul>
        <div style="margin-top:12px;font-size:12.5px;color:#9ca3af">Options</div>
        <label style="display:flex;gap:8px;align-items:center;margin-top:6px;font-size:14px;cursor:pointer">
          <input type="checkbox" data-r="theme" ${keepTheme ? "checked" : ""}>
          <span>Keep my theme (light / dark)</span>
        </label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:6px;font-size:14px;cursor:pointer">
          <input type="checkbox" data-r="device" ${keepDevice ? "checked" : ""}>
          <span>Keep this device's sync id</span>
        </label>
        <div style="margin-top:10px;padding:8px 10px;border-radius:10px;background:#0b1220;font-size:12.5px;color:#93c5fd;line-height:1.5">
          Never erased: ${kept.join(" · ")}. Owner cloud sync keeps working after a reset.
        </div>
        <div style="display:flex;gap:10px;margin-top:16px">
          ${btn("cancel", "Cancel", "#4b5563")}
          ${btn("next", acked ? "Continue" : "Tick the box above", acked ? "#b91c1c" : "#374151", acked ? "#fff" : "#6b7280")}
        </div>
      </div>`;
  } else {
    modal.innerHTML = `
      <div style="background:#1f2937;color:#f3f4f6;border-radius:18px;padding:20px;width:100%;max-width:420px;font-family:inherit">
        <div style="font-size:17px;font-weight:700">2. Final confirmation</div>
        <p style="margin-top:10px;font-size:14px;line-height:1.55;color:#d1d5db">
          Pressing the red button permanently erases:
        </p>
        <ul style="margin:8px 0 0;padding-left:18px;font-size:14px;color:#fecaca">${lines.join("")}</ul>
        <div style="margin-top:12px;padding:8px 10px;border-radius:10px;background:#0b1220;font-size:12.5px;color:#93c5fd;line-height:1.5">
          Kept: ${kept.join(" · ")}
        </div>
        <div style="display:flex;gap:10px;margin-top:16px">
          ${btn("back", "Back", "#4b5563")}
          ${btn("do", "Erase everything", "#dc2626")}
        </div>
      </div>`;
  }
}

/** রিসেট ডায়ালগ খোলে (Backup কার্ডের “Reset this device” বাটন থেকে)। */
export function openReset() {
  if (modal) return;
  step = 1;
  acked = false;
  keepTheme = true;
  keepDevice = true;
  modal = document.createElement("div");
  modal.id = "plg-reset";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Reset this device");
  modal.style.cssText =
    "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px";
  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });
  modal.addEventListener("change", (e) => {
    const t = e.target;
    if (!t || !t.dataset) return;
    if (t.dataset.r === "ack") acked = !!t.checked;
    if (t.dataset.r === "theme") keepTheme = !!t.checked;
    if (t.dataset.r === "device") keepDevice = !!t.checked;
    paint();
  });
  modal.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-r]");
    if (!b) return;
    const act = b.dataset.r;
    if (act === "cancel") return close();
    if (act === "export") {
      doExport();
      acked = true;
      paint();
      return;
    }
    if (act === "next") {
      if (!acked) return;
      step = 2;
      return paint();
    }
    if (act === "back") {
      step = 1;
      return paint();
    }
    if (act === "do") {
      performReset({ keepTheme, keepDevice, reload: true });
      close();
    }
  });
  document.body.appendChild(modal);
  paint();
  modal.querySelector("button")?.focus();
}

/** ডায়ালগ বন্ধ (ইচ্ছে হলে বাইরে থেকে ডাকা যায়)। */
export function closeReset() {
  close();
}

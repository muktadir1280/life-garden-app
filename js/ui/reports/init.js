/* @ts-check */
/* ==========================================================================
   ধাপ ২ — ui/reports/init.js — রিপোর্ট মডিউল চালু করা ও ইভেন্ট বাঁধা
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { todayKey, parseKey, num } from "../../lib/util.js";
import { $ } from "../../lib/dom.js";
import { K } from "../../reports/keys.js";
import { readT } from "../../reports/time.js";
import {
  raw,
  days,
  load,
  info,
  describe,
  safe,
  setCharts,
} from "../../reports/store.js";
import { injectCss } from "../../reports/styles.js";
import { yearCols, colsFor, renderYear } from "../../reports/year.js";
import { bookDetail, readSlotW, renderReading } from "../../reports/reading.js";
import {
  weekText,
  renderWeekly,
  renderSleep,
  copyText,
} from "../../reports/weekly.js";
import { renderBackup, doExport, doImport } from "../../reports/backup.js";
import { openReset } from "../../reports/reset.js";
import { flush, syncPages, initPages } from "../../reports/pages.js";
import { syncSleep, initSleep } from "../../reports/sleep.js";
import { GUIDE } from "../../data/guide.js";

export function initGuide() {
  const btn = $("#guideBtn");
  if (!btn || $("#plg-guide")) return;
  const m = document.createElement("div");
  m.id = "plg-guide";
  m.className = "gd-modal";
  m.setAttribute("role", "dialog");
  m.setAttribute("aria-modal", "true");
  m.setAttribute("aria-labelledby", "gdTitle");
  m.innerHTML = `<div class="gd-box">
    <div class="gd-head">
      <div class="gd-top">
        <div><h2 id="gdTitle" class="gd-title">🧭 How to use Life Garden</h2><div class="gd-sub">Everything you need, from A to Z</div></div>
        <button type="button" class="gd-x" data-x="1" aria-label="Close guide">✕</button>
      </div>
      <div class="gd-nav">${GUIDE.map((g, i) => `<button type="button" data-i="${i}">${g.nav}</button>`).join("")}</div>
    </div>
    <div class="gd-body">${GUIDE.map((g, i) => `<section class="gd-sec" id="gd-${g.id}"><div class="gd-sh"><span class="gd-num">${i + 1}</span><h3>${g.t}</h3></div>${g.h}</section>`).join("")}</div>
    <div class="gd-foot"><button type="button" class="btn btn-primary" data-x="1">Got it 🌱</button></div>
  </div>`;
  document.body.appendChild(m);

  const body = $(".gd-body", m),
    nav = $(".gd-nav", m),
    chips = [...nav.querySelectorAll("button")],
    secs = [...body.querySelectorAll(".gd-sec")],
    closeBtn = $(".gd-x", m);
  let prevOverflow = "",
    curChip = -1;
  const isOpen = () => m.classList.contains("open");

  function spy() {
    const y = body.scrollTop + 60;
    let cur = 0;
    secs.forEach((s, i) => {
      if (s.offsetTop <= y) cur = i;
    });
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4)
      cur = secs.length - 1;
    if (cur === curChip) return;
    curChip = cur;
    chips.forEach((c, i) => c.classList.toggle("on", i === cur));
    const c = chips[cur];
    nav.scrollLeft = c.offsetLeft - nav.clientWidth / 2 + c.clientWidth / 2;
  }
  function open() {
    if (isOpen()) return;
    prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    m.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    body.scrollTop = 0;
    curChip = -1;
    spy();
    setTimeout(() => closeBtn.focus(), 30);
  }
  function close(refocus = true) {
    if (!isOpen()) return;
    m.classList.remove("open");
    document.body.style.overflow = prevOverflow;
    btn.setAttribute("aria-expanded", "false");
    if (refocus) btn.focus();
  }

  btn.addEventListener("click", open);
  body.addEventListener("scroll", spy, { passive: true });
  m.addEventListener("click", (e) => {
    if (e.target === m || e.target.closest("[data-x]")) return close();
    const c = e.target.closest("[data-i]");
    if (c) {
      const s = secs[+c.dataset.i];
      if (s)
        body.scrollTo({
          top: Math.max(0, s.offsetTop - 4),
          behavior: "smooth",
        });
      return;
    }
    if (e.target.closest("[data-go]")) return close(false);
    if (e.target.closest("[data-profile]")) {
      close(false);
      $("#profileBtn")?.click();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    if (e.key === "Escape") {
      e.preventDefault();
      return close();
    }
    if (e.key !== "Tab") return;
    const f = [...m.querySelectorAll("button,a[href]")].filter(
      (x) => x.getClientRects().length,
    );
    if (!f.length) return;
    const first = f[0],
      last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}

/* ---------- 8) PICKERS: date opens on click, sliders move only by dragging the thumb ---------- */
export function initPickers() {
  if (document.getElementById("plg-picker-css")) return;
  const st = document.createElement("style");
  st.id = "plg-picker-css";
  st.textContent =
    "#date{cursor:pointer}" + "#study,#screen,#quran{touch-action:pan-y}";
  document.head.appendChild(st);

  // 1) date: a click anywhere in the box opens the calendar (mouse devices only)
  const dt = $("#date");
  if (dt && typeof dt.showPicker === "function") {
    dt.addEventListener("click", (e) => {
      if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
      const r = dt.getBoundingClientRect();
      if (e.clientX > r.right - 40) return; // the native icon handles itself
      try {
        dt.showPicker();
      } catch (err) {}
    });
  }

  // 2) sliders: ignore any gesture that does not start on the thumb
  const IDS = ["study", "screen", "quran"];
  const THUMB = 8,
    REACH = 24;
  let guard = null,
    clearT = 0;
  document.addEventListener(
    "pointerdown",
    (e) => {
      const el = e.target;
      if (!el || el.type !== "range" || !IDS.includes(el.id)) return;
      clearTimeout(clearT);
      const r = el.getBoundingClientRect();
      const min = +el.min || 0,
        max = +el.max || 100;
      const f = max > min ? (el.value - min) / (max - min) : 0;
      const tx = THUMB + f * (r.width - THUMB * 2);
      const near = Math.abs(e.clientX - r.left - tx) <= REACH;
      guard = near ? null : { el, val: el.value };
    },
    true,
  );
  const release = () => {
    clearTimeout(clearT);
    clearT = setTimeout(() => (guard = null), 350);
  };
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", release, true);
  document.addEventListener(
    "input",
    (e) => {
      if (!guard || e.target !== guard.el) return;
      e.stopImmediatePropagation();
      guard.el.value = guard.val;
    },
    true,
  );
}

/* ---------- 9) WEEKLY REPORT PROMPT: after 7 days, ask to view the report until the button is pressed ---------- */
export function initReportPrompt() {
  if (document.getElementById("plg-report")) return;
  const KEY = "plg-report-seen";
  const today = todayKey();
  const seen = localStorage.getItem(KEY);
  // first run (or bad value): start counting from today, no modal now
  if (!/^\d{4}-\d{2}-\d{2}$/.test(seen || "") || seen > today) {
    localStorage.setItem(KEY, today);
    return;
  }
  const gap = Math.round((parseKey(today) - parseKey(seen)) / 864e5);
  if (gap < 7) return;
  if (!Object.values(days).some((r) => info(r).logged)) return;

  const st = document.createElement("style");
  st.id = "plg-report-css";
  st.textContent =
    ".rp-modal{position:fixed;inset:0;z-index:66;display:none;align-items:center;justify-content:center;padding:1rem;background:rgba(15,23,42,.6);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}" +
    ".rp-modal.open{display:flex}" +
    ".rp-box{position:relative;width:100%;max-width:380px;text-align:center;padding:1.6rem 1.3rem 1.3rem;border-radius:1.5rem;background:#fff;color:#0f172a;border:1px solid rgba(15,23,42,.1);box-shadow:0 25px 60px rgba(0,0,0,.35)}" +
    ".dark .rp-box{background:#0f172a;color:#f1f5f9;border-color:rgba(255,255,255,.12)}" +
    ".rp-x{position:absolute;top:.6rem;right:.6rem;width:2rem;height:2rem;border:0;border-radius:50%;background:rgba(100,116,139,.15);color:inherit;font-size:1rem;cursor:pointer}" +
    ".rp-ic{font-size:2.6rem;line-height:1}" +
    ".rp-t{margin:.6rem 0 .3rem;font-size:1.3rem;font-weight:800}" +
    ".rp-p{margin:0 0 1.1rem;font-size:14px;line-height:1.55;color:#64748b}" +
    ".dark .rp-p{color:#94a3b8}" +
    ".rp-go{display:block;width:100%;padding:.7rem 1rem;border:0;border-radius:14px;background:#10b981;color:#fff;font-size:15px;font-weight:800;cursor:pointer}" +
    "#slot-weekly{scroll-margin-top:72px}";
  document.head.appendChild(st);

  const m = document.createElement("div");
  m.id = "plg-report";
  m.className = "rp-modal";
  m.setAttribute("role", "dialog");
  m.setAttribute("aria-modal", "true");
  m.setAttribute("aria-labelledby", "rpTitle");
  m.innerHTML = `<div class="rp-box">
    <button type="button" class="rp-x" data-x="1" aria-label="Close">✕</button>
    <div class="rp-ic">📋</div>
    <h2 id="rpTitle" class="rp-t">Your weekly report is ready</h2>
    <p class="rp-p">A new week has passed. See how your garden grew over the last 7 days.</p>
    <button type="button" class="rp-go" data-view="1">View report</button>
  </div>`;
  document.body.appendChild(m);

  let prevOv = "";
  const isOpen = () => m.classList.contains("open");
  function open() {
    if (isOpen()) return;
    prevOv = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    m.classList.add("open");
    setTimeout(() => $(".rp-go", m).focus(), 30);
  }
  function close() {
    if (!isOpen()) return;
    m.classList.remove("open");
    document.body.style.overflow = prevOv;
  }
  function view() {
    localStorage.setItem(KEY, todayKey());
    close();
    const go = () =>
      $("#slot-weekly")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (location.hash.startsWith("#/admin")) {
      location.hash = "#/";
      setTimeout(go, 300);
    } else setTimeout(go, 60);
  }
  m.addEventListener("click", (e) => {
    if (e.target.closest("[data-view]")) return view();
    if (e.target === m || e.target.closest("[data-x]")) close();
  });
  document.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    if (e.key === "Escape") {
      e.preventDefault();
      return close();
    }
    if (e.key !== "Tab") return;
    const f = [...m.querySelectorAll("button")];
    const first = f[0],
      last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  // wait a moment so the profile popup (if any) has opened; then skip if it is open
  setTimeout(() => {
    const pm = $("#profileModal");
    if (pm && !pm.classList.contains("hidden")) return;
    if ($("#plg-guide")?.classList.contains("open")) return;
    open();
  }, 700);
}

export function renderCharts() {
  [renderYear, renderReading, renderSleep, renderWeekly, renderBackup].forEach(
    safe,
  );
}
setCharts(renderCharts); // sleep.js / pages.js সেভ করার পর এই ফাংশনই ডাকে
export function tick() {
  const r = localStorage.getItem(K.data);
  if (r !== raw || tick.day !== todayKey()) {
    tick.day = todayKey();
    load();
    renderCharts();
  }
  safe(syncPages);
  safe(syncSleep);
}
(function boot() {
  injectCss();
  load();
  tick.day = todayKey();
  renderCharts();
  safe(initPages);
  safe(initSleep);
  safe(initGuide);
  safe(initPickers);
  safe(initReportPrompt);
  $("#slot-sleep")?.addEventListener("change", (e) => {
    const t = e.target.closest('[data-t="goal"]');
    if (!t) return;
    const v = readT(t);
    if (v) localStorage.setItem(K.wake, v);
    renderSleep();
  });

  const bind = (sel, fn) => {
    const e = $(sel);
    if (!e) return;
    ["mouseover", "click"].forEach((t) =>
      e.addEventListener(t, (ev) => {
        const n = ev.target.closest("[data-k]");
        if (n && e.contains(n)) fn(n.dataset.k);
      }),
    );
  };
  bind("#slot-year", (k) => {
    const d = $("#yrDetail");
    if (d) d.textContent = describe(k);
  });
  bind("#slot-reading", (k) => {
    const d = $("#bkDetail");
    if (d) d.textContent = bookDetail(k);
  });
  $("#slot-reading")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-n]");
    if (!b) return;
    localStorage.setItem(K.range, b.dataset.n);
    renderReading();
  });
  $("#slot-weekly")?.addEventListener("click", async (e) => {
    const b = e.target.closest('[data-act="copy"]');
    if (!b) return;
    const ok = await copyText(weekText);
    b.textContent = ok ? "Copied ✓" : "Copy failed";
    setTimeout(() => {
      if (b.isConnected) b.textContent = "Copy report";
    }, 1600);
  });

  const fileIn = document.createElement("input");
  fileIn.type = "file";
  fileIn.accept = ".json,application/json";
  fileIn.hidden = true;
  fileIn.addEventListener("change", () => {
    const f = fileIn.files[0];
    fileIn.value = "";
    doImport(f);
  });
  document.body.appendChild(fileIn);
  $("#slot-backup")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "export") doExport();
    else if (b.dataset.act === "import") fileIn.click();
    else if (b.dataset.act === "reset") openReset();
  });

  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(() => {
      const y = $("#slot-year"),
        r = $("#slot-reading");
      if (y && y.clientWidth && colsFor(y.clientWidth) !== yearCols)
        safe(renderYear);
      if (r && r.clientWidth && Math.abs(r.clientWidth - readSlotW) > 6)
        safe(renderReading);
    });
    ["#slot-year", "#slot-reading"].forEach((s) => {
      const e = $(s);
      if (e) ro.observe(e);
    });
  }
  setInterval(tick, 600);
  addEventListener("storage", tick);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
    else tick();
  });
  addEventListener("pagehide", flush);
})();

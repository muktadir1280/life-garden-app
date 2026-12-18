/* @ts-check */
/* ==========================================================================
   ধাপ ২ — reports/styles.js — রিপোর্টের নিজস্ব CSS
   আগে js/extras.js-এর অংশ ছিল; একই কোড, শুধু আলাদা মডিউল।
   ========================================================================== */

import { num } from "../lib/util.js";
import { $ } from "../lib/dom.js";
import { safe } from "./store.js";

export const CSS = `
.plg-x{--x-mut:#64748b;--x-line:rgba(15,23,42,.1);--x-soft:rgba(15,23,42,.05);--x-g0:rgba(100,116,139,.18);--x-g1:#bbf7d0;--x-g2:#6ee7b7;--x-g3:#10b981;--x-g4:#047857;--x-fut:rgba(146,100,60,.2);--x-a:#6ee7b7;--x-b:#059669;--x-ok:#059669;--x-bad:#e11d48}
.dark .plg-x{--x-mut:#94a3b8;--x-line:rgba(255,255,255,.12);--x-soft:rgba(255,255,255,.06);--x-g0:rgba(148,163,184,.2);--x-g1:#166534;--x-g2:#16a34a;--x-g3:#4ade80;--x-g4:#bbf7d0;--x-fut:rgba(180,130,80,.22);--x-a:#34d399;--x-b:#10b981;--x-ok:#34d399;--x-bad:#fb7185}
.plg-h{display:flex;align-items:flex-start;justify-content:space-between;gap:.5rem;flex-wrap:wrap;margin-bottom:.75rem}
.plg-t{font-weight:800;margin:0}
.plg-s{font-size:12px;color:var(--x-mut)}
.plg-detail{margin-top:.7rem;font-size:12.5px;min-height:2.4em;color:var(--x-mut)}
.plg-track{height:8px;border-radius:99px;background:var(--x-soft);overflow:hidden}
.plg-track>i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--x-a),var(--x-b));transition:width .6s}
.plg-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem;margin-top:.8rem}
@media(min-width:640px){.plg-tiles.t4{grid-template-columns:repeat(4,minmax(0,1fr))}.plg-tiles.t3{grid-template-columns:repeat(3,minmax(0,1fr))}}
.plg-tile{padding:.6rem .75rem;border-radius:14px;background:var(--x-soft)}
.plg-k{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--x-mut)}
.plg-v{font-size:1.3rem;font-weight:800;line-height:1.25}
.plg-up{color:var(--x-ok);font-weight:700}.plg-down{color:var(--x-bad);font-weight:700}.plg-same{color:var(--x-mut)}
.plg-warn{color:#d97706;font-weight:700}
.plg-seg{display:inline-flex;padding:2px;border-radius:12px;background:var(--x-soft)}
.plg-seg button{border:0;background:transparent;padding:4px 10px;border-radius:10px;font-size:12px;font-weight:700;color:var(--x-mut);cursor:pointer}
.plg-seg button.on{background:#10b981;color:#fff}
.plg-empty{padding:1.4rem .5rem;text-align:center;font-size:14px;color:var(--x-mut)}
.plg-empty a{color:#10b981;font-weight:700;text-decoration:underline}
.plg-actions{display:flex;gap:.5rem;flex-wrap:wrap;margin:.75rem 0}
.plg-msg{margin-top:.5rem;font-size:13px;font-weight:700;color:var(--x-ok)}.plg-msg.bad{color:var(--x-bad)}
/* year */
.yr-grid{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:var(--gap);max-width:calc(var(--cols)*24px);margin:0 auto}
.yr-d{aspect-ratio:1;border-radius:50%;transition:transform .15s;cursor:pointer}
.yr-d:hover{transform:scale(1.4)}
.yr-l0{background:var(--x-g0)}.yr-l1{background:var(--x-g1)}.yr-l2{background:var(--x-g2)}.yr-l3{background:var(--x-g3)}.yr-l4{background:var(--x-g4)}
.yr-f{background:var(--x-fut)}
.yr-today{background:#fbbf24;box-shadow:0 0 8px 2px rgba(251,191,36,.8);animation:yrPulse 2s ease-in-out infinite}
@keyframes yrPulse{0%,100%{box-shadow:0 0 6px 1px rgba(251,191,36,.7)}50%{box-shadow:0 0 14px 4px rgba(251,191,36,1)}}
.yr-m{outline:1.5px solid rgba(100,116,139,.55);outline-offset:1px}
.yr-legend{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .6rem;margin-top:.6rem;font-size:11px;color:var(--x-mut)}
.yr-sw{display:inline-block;width:10px;height:10px;border-radius:50%;vertical-align:-1px}
/* reading chart */
.bk-chart{width:100%}
.bk-cmp{margin:.2rem 0 .6rem;font-size:13.5px}
.bk-cmp .plg-track{margin-top:.4rem}
.bk-grid{stroke:var(--x-line);stroke-width:1}
.bk-ax{fill:var(--x-mut);font-size:10px}
.bk-ax.today{font-weight:800}
.bk-val{fill:var(--x-mut);font-size:10px;font-weight:700}
.bk-seed{fill:var(--x-g0)}
.bk-leaf{fill:#34d399;opacity:.75}
.bk-avg{fill:none;stroke:#f59e0b;stroke-width:2;stroke-dasharray:5 4;stroke-linecap:round;stroke-linejoin:round}
.bk-hit{fill:transparent;cursor:pointer}
.bk-hit:hover{fill:rgba(16,185,129,.08)}
/* pages input */
.plg-pages .plg-row{display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap}
.plg-lbl{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--x-mut)}
.plg-stepper{display:flex;align-items:center;gap:.35rem}
.plg-stepper .input{width:5.2rem;text-align:center;font-weight:800;margin:0;-moz-appearance:textfield}
.plg-stepper .input::-webkit-outer-spin-button,.plg-stepper .input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.plg-stepper .btn{padding:.25rem .65rem}
.plg-pages .plg-track{margin-top:.5rem}
.plg-hint{margin-top:.35rem;font-size:12px;min-height:1rem;color:var(--x-mut)}
/* weekly */
.wk-top{display:flex;align-items:center;gap:1rem;flex-wrap:wrap}
.wk-ring{position:relative;width:84px;height:84px;flex:none}
.wk-ring svg{width:84px;height:84px;transform:rotate(-90deg)}
.wk-ring span{position:absolute;inset:0;display:grid;place-items:center;font-size:1.3rem;font-weight:800}
.wk-msg{font-weight:800}
.plg-help{margin-top:.8rem;font-size:12px;color:var(--x-mut)}
.plg-help summary{cursor:pointer;font-weight:700}
.plg-help div{margin-top:.3rem;line-height:1.5}
/* sleep */
.plg-sleep{margin-top:.6rem}
.plg-srow{display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap;margin-top:.45rem;font-size:14px}
.plg-tsel{display:inline-flex;align-items:center;gap:.2rem}
.plg-tsel b{color:var(--x-mut)}
.plg-tsel select.input{width:auto;margin:0;padding:.3rem .3rem;font-weight:700}
.plg-sleep .plg-track{margin-top:.5rem}
/* guide */
.gd-modal{--g-bg:#fff;--g-fg:#0f172a;--g-mut:#64748b;--g-line:rgba(15,23,42,.1);--g-soft:rgba(15,23,42,.05);--g-acc:#059669;position:fixed;inset:0;z-index:65;display:none;align-items:center;justify-content:center;padding:1rem;background:rgba(15,23,42,.6);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.dark .gd-modal{--g-bg:#0f172a;--g-fg:#f1f5f9;--g-mut:#94a3b8;--g-line:rgba(255,255,255,.12);--g-soft:rgba(255,255,255,.06);--g-acc:#34d399}
.gd-modal.open{display:flex}
.gd-box{width:100%;max-width:640px;max-height:88vh;max-height:88dvh;display:flex;flex-direction:column;background:var(--g-bg);color:var(--g-fg);border-radius:1.5rem;border:1px solid var(--g-line);box-shadow:0 25px 60px rgba(0,0,0,.35);overflow:hidden}
.gd-head{padding:1rem 1.1rem .7rem;border-bottom:1px solid var(--g-line)}
.gd-top{display:flex;align-items:flex-start;justify-content:space-between;gap:.6rem}
.gd-title{margin:0;font-size:1.25rem;font-weight:800}
.gd-sub{font-size:12.5px;color:var(--g-mut)}
.gd-x{flex:none;width:2rem;height:2rem;border-radius:50%;border:0;background:var(--g-soft);color:var(--g-fg);font-size:1rem;cursor:pointer}
.gd-nav{position:relative;display:flex;gap:.4rem;overflow-x:auto;padding-top:.65rem;scrollbar-width:none}
.gd-nav::-webkit-scrollbar{display:none}
.gd-nav button{flex:none;border:0;border-radius:99px;padding:.3rem .7rem;font-size:12px;font-weight:700;white-space:nowrap;background:var(--g-soft);color:var(--g-fg);cursor:pointer}
.gd-nav button.on{background:#10b981;color:#fff}
.gd-body{position:relative;flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:1rem 1.1rem}
.gd-sec{padding:1rem 0;border-top:1px solid var(--g-line)}
.gd-sec:first-child{border-top:0;padding-top:0}
.gd-sh{display:flex;align-items:center;gap:.6rem;margin-bottom:.4rem}
.gd-sh h3{margin:0;font-size:1.05rem;font-weight:800}
.gd-num{flex:none;width:2rem;height:2rem;display:grid;place-items:center;border-radius:50%;background:linear-gradient(135deg,#34d399,#059669);color:#fff;font-weight:800;font-size:.9rem}
.gd-sec p{margin:.4rem 0;font-size:14px;line-height:1.55;color:var(--g-mut)}
.gd-sec p b{color:var(--g-fg)}
.gd-note{padding:.55rem .75rem;border-radius:12px;background:var(--g-soft)}
.gd-list{list-style:none;margin:.5rem 0 0;padding:0;display:grid;gap:.45rem}
.gd-list li{display:flex;gap:.65rem;padding:.55rem .65rem;border-radius:14px;background:var(--g-soft)}
.gd-ri{flex:none;width:1.7rem;text-align:center;font-size:1.25rem;line-height:1.4}
.gd-list li>div{min-width:0;font-size:13.5px;line-height:1.5}
.gd-list li>div>b{display:block;font-weight:800}
.gd-d{color:var(--g-mut)}
.gd-steps3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.45rem;margin:.6rem 0}
.gd-steps3>div{text-align:center;padding:.6rem .4rem;border-radius:14px;background:var(--g-soft);font-size:12.5px;font-weight:700}
.gd-steps3 b{display:grid;place-items:center;width:1.6rem;height:1.6rem;margin:0 auto .3rem;border-radius:50%;background:#10b981;color:#fff}
.gd-pts{display:grid;gap:.35rem;margin:.5rem 0}
.gd-pts>div{display:flex;align-items:center;justify-content:space-between;gap:.6rem;padding:.5rem .7rem;border-radius:12px;background:var(--g-soft);font-size:13.5px;font-weight:700}
.gd-pts small{display:block;font-weight:400;font-size:12px;color:var(--g-mut)}
.gd-pts b{color:var(--g-acc);white-space:nowrap}
.gd-go{display:inline-block;margin-top:.55rem;padding:.4rem .9rem;border:0;border-radius:12px;background:#10b981;color:#fff!important;font-size:13px;font-weight:700;cursor:pointer;text-decoration:none}
.gd-foot{display:flex;justify-content:flex-end;padding:.7rem 1.1rem;border-top:1px solid var(--g-line)}
/* rest day */
.yr-r{background:rgba(244,114,182,.45)}
.rd-row{display:flex;align-items:center;gap:.6rem;margin-top:.6rem;padding:.5rem .7rem;border-radius:12px;background:rgba(244,114,182,.1);cursor:pointer;font-size:13px}
.rd-row b{font-weight:800}
.rd-row small{display:block;font-size:12px;color:#64748b}
.dark .rd-row small{color:#94a3b8}
.rd-sw{flex:none;position:relative;width:38px;height:22px;border-radius:99px;background:rgba(100,116,139,.35);transition:background .2s}
.rd-sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s}
#restDay:checked+.rd-sw{background:#ec4899}
#restDay:checked+.rd-sw::after{transform:translateX(16px)}
#restDay:focus-visible+.rd-sw{outline:2px solid #ec4899;outline-offset:2px}
.rd-off{opacity:.4;pointer-events:none}
.site-foot{text-align:center;padding:2.25rem 1rem calc(2.5rem + env(safe-area-inset-bottom,0px))}
.site-foot::before{content:"";display:block;width:min(260px,60%);height:1px;margin:0 auto 1.5rem;background:linear-gradient(90deg,transparent,rgba(5,150,105,.5),transparent)}
.dark .site-foot::before{background:linear-gradient(90deg,transparent,rgba(52,211,153,.5),transparent)}
.sf-text{margin:0;font-size:.875rem;letter-spacing:.04em;color:#64748b}
.dark .sf-text{color:#a8b5c7}
.sf-heart{color:#f43f5e;text-shadow:0 0 8px rgba(244,63,94,.45);margin:0 .1em}
.sf-name{font-weight:700;color:#334155}
.dark .sf-name{color:#e2e8f0}
`;
export function injectCss() {
  if ($("#plg-extras-css")) return;
  const s = document.createElement("style");
  s.id = "plg-extras-css";
  s.textContent = CSS;
  document.head.appendChild(s);
}
export const tile = (k, v, s = "") =>
  `<div class="plg-tile"><div class="plg-k">${k}</div><div class="plg-v">${v}</div><div class="plg-s">${s}</div></div>`;

/* ==========================================================================
   1) YEAR IN THE GARDEN
   ========================================================================== */

/* @ts-check */
/* ==========================================================================
   ধাপ ২ — render/flowers.js — পাঁচটি নামাজের ফুলের ডিজাইন
   এখান থেকেই বদলান: নতুন যোগ করলে সরাসরি এই ফাইলে লিখুন, কোড ছড়িয়ে দিতে হবে না।
   ========================================================================== */

import { hsl, ell } from "../lib/util.js";

export const FLOWERS = {
  fajr: {
    h: 38,
    head(c, k, w) {
      // tulip
      const col = (l) => hsl(338, 85 * k, l - w * 8);
      [
        [-0.5, 66],
        [0.5, 66],
        [0, 75],
      ].forEach(([an, l]) => {
        c.fillStyle = col(l);
        ell(c, Math.sin(an) * 4, -Math.cos(an) * 6.5, 4.3, 8, an);
        c.fill();
      });
      c.fillStyle = col(56);
      ell(c, 0, -1, 4, 3);
      c.fill();
    },
  },
  dhuhr: {
    h: 60,
    head(c, k, w) {
      // sunflower
      for (let r = 0; r < 2; r++) {
        c.fillStyle = hsl(r ? 40 : 47, 95 * k, (r ? 48 : 56) - w * 8);
        for (let i = 0; i < 14; i++) {
          const an = (i / 14) * 6.283 + r * 0.22,
            d = 9.5 - r * 1.5;
          ell(c, Math.cos(an) * d, Math.sin(an) * d, 5.2 - r * 0.5, 2.3, an);
          c.fill();
        }
      }
      c.fillStyle = hsl(25, 55 * k + 10, 24);
      ell(c, 0, 0, 6.2, 6.2);
      c.fill();
      c.fillStyle = hsl(30, 50 * k + 10, 40);
      for (let i = 0; i < 7; i++) {
        const an = i * 2.4;
        ell(c, Math.cos(an) * i * 0.65, Math.sin(an) * i * 0.65, 0.8, 0.8);
        c.fill();
      }
    },
  },
  asr: {
    h: 44,
    head(c, k, w) {
      // marigold
      c.fillStyle = hsl(27, 100 * k, 48 - w * 8);
      for (let i = 0; i < 10; i++) {
        const an = (i / 10) * 6.283;
        ell(c, Math.cos(an) * 6, Math.sin(an) * 6, 4.6, 2.7, an);
        c.fill();
      }
      c.fillStyle = hsl(38, 100 * k, 58 - w * 8);
      for (let i = 0; i < 8; i++) {
        const an = (i / 8) * 6.283 + 0.3;
        ell(c, Math.cos(an) * 3.4, Math.sin(an) * 3.4, 3.2, 2, an);
        c.fill();
      }
      c.fillStyle = hsl(20, 90 * k, 40);
      ell(c, 0, 0, 2, 2);
      c.fill();
    },
  },
  maghrib: {
    h: 50,
    head(c, k, w) {
      // rose
      [
        [8, 37],
        [6.3, 45],
        [4.5, 53],
        [2.6, 62],
      ].forEach(([r, l], i) => {
        c.fillStyle = hsl(340 + i * 3, 72 * k, l - w * 8);
        ell(c, i * 0.4, -i * 0.3, r, r);
        c.fill();
      });
      c.strokeStyle = "rgba(80,0,30,.45)";
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(0, 0, 3.6, 0.5, 4.2);
      c.stroke();
    },
  },
  isha: {
    h: 42,
    head(c, k, w) {
      // moon-flower
      c.beginPath();
      for (let i = 0; i < 12; i++) {
        const r = i % 2 ? 3.6 : 9.5,
          an = (i / 12) * 6.283 - 1.57;
        i
          ? c.lineTo(Math.cos(an) * r, Math.sin(an) * r)
          : c.moveTo(Math.cos(an) * r, Math.sin(an) * r);
      }
      c.closePath();
      c.fillStyle = hsl(225, 70 * k, 95 - w * 10);
      c.fill();
      c.strokeStyle = hsl(232, 55 * k, 78);
      c.lineWidth = 0.8;
      c.stroke();
      c.fillStyle = hsl(48, 95 * k, 60);
      ell(c, 0, 0, 2.3, 2.3);
      c.fill();
    },
  },
};

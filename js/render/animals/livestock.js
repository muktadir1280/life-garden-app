/* @ts-check */
/* ==========================================================================
   ধাপ ২ — render/animals/livestock.js
   গ্রামের প্রাণী (হাঁস, ছাগল, মুরগি, গরু, নিশাচর প্রাণী) আঁকার কোড।
   প্রতিটি ফাংশনের প্রথম আর্গুমেন্ট G = Garden ইনস্ট্যান্স (canvas, আকার, সময় ইত্যাদি)।
   কোড হুবহু app.js-এর Garden মেথড থেকে সরানো — শুধু this → G।
   নতুন প্রাণী: data/animals.js-এ তালিকা + এখানে একটি draw ফাংশন + Garden-এ delegation।
   ========================================================================== */

import { ell, clamp, hsl, lerp, sortByY } from "../../lib/util.js";
import { quant, gradient } from "../../render-cache.js";

/** আগে Garden.drawDucks — এখন এখানে (G = garden) */
export function drawDucks(G, ry0, rH) {
    const { ctx, w, sc, t } = G;
    const vis = 1 - clamp(G.nightLv / 0.5);
    if (vis <= 0.02) return;
    ctx.save();
    ctx.globalAlpha = vis;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    G.ducks.forEach((d) => {
      const s = d.s * sc * 5.8;
      const x = d.x * w;
      const y = ry0 + rH * d.y + Math.sin(t * d.bobSpd + d.p) * 0.9 * sc;
      const drake = d.col.head !== d.col.body; // সবুজ-মাথা মল্লার্ড
      const hb = Math.sin(t * 2.4 + d.p) * 0.06 * s; // মাথা সামান্য দোলে
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 1.1 + d.p) * 0.03);
      ctx.scale(d.face, 1);

      // সাঁতারের ঢেউ (V আকৃতির টান)
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 1;
      ell(ctx, 0.1 * s, 0.5 * s, 2.5 * s, 0.38 * s);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.26)";
      ctx.beginPath();
      ctx.moveTo(1.9 * s, 0.5 * s);
      ctx.lineTo(-3.2 * s, 0.95 * s);
      ctx.moveTo(1.9 * s, 0.5 * s);
      ctx.lineTo(-3.2 * s, 0.05 * s);
      ctx.stroke();

      // শরীর
      const bp = new Path2D();
      bp.moveTo(-2.25 * s, -1.2 * s);
      bp.bezierCurveTo(
        -1.7 * s,
        -0.2 * s,
        -1.0 * s,
        0.55 * s,
        0.2 * s,
        0.55 * s,
      );
      bp.bezierCurveTo(
        1.35 * s,
        0.55 * s,
        2.05 * s,
        0.1 * s,
        1.9 * s,
        -0.7 * s,
      );
      bp.bezierCurveTo(
        1.75 * s,
        -1.25 * s,
        0.5 * s,
        -1.5 * s,
        -0.5 * s,
        -1.3 * s,
      );
      bp.bezierCurveTo(
        -1.2 * s,
        -1.15 * s,
        -1.75 * s,
        -1.2 * s,
        -2.25 * s,
        -1.2 * s,
      );
      bp.closePath();
      ctx.fillStyle = d.col.body;
      ctx.fill(bp);
      const sg = gradient(ctx, `duckSheen|${quant(s, 0.5)}`, () => {
        const g2 = ctx.createLinearGradient(0, -1.5 * s, 0, 0.55 * s);
        g2.addColorStop(0, "rgba(255,255,255,.12)");
        g2.addColorStop(1, "rgba(40,50,70,.28)");
        return g2;
      });
      ctx.fillStyle = sg;
      ctx.fill(bp);
      if (drake) {
        ctx.save();
        ctx.clip(bp);
        ctx.fillStyle = "#7a4a32"; // বুকের বাদামি রং
        ell(ctx, 1.65 * s, -0.35 * s, 0.75 * s, 0.85 * s);
        ctx.fill();
        ctx.fillStyle = "#1c1c1c"; // লেজের নিচের কালো
        ell(ctx, -2.0 * s, -0.95 * s, 0.4 * s, 0.35 * s);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = "#1c1c1c"; // লেজের কোঁকড়া পালক
        ctx.lineWidth = Math.max(1, 0.2 * s);
        ctx.beginPath();
        ctx.moveTo(-2.2 * s, -1.2 * s);
        ctx.quadraticCurveTo(-2.7 * s, -1.5 * s, -2.45 * s, -1.85 * s);
        ctx.stroke();
      }
      // ডানা, পালকের দাগ, নীল ডোরা
      ctx.fillStyle = d.col.wing;
      ctx.beginPath();
      ctx.moveTo(0.95 * s, -0.95 * s);
      ctx.bezierCurveTo(
        0.2 * s,
        -1.25 * s,
        -1.2 * s,
        -1.1 * s,
        -2.0 * s,
        -1.15 * s,
      );
      ctx.bezierCurveTo(
        -1.5 * s,
        -0.55 * s,
        -0.2 * s,
        -0.35 * s,
        0.9 * s,
        -0.55 * s,
      );
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.2)";
      ctx.lineWidth = Math.max(0.6, 0.07 * s);
      ctx.beginPath();
      for (let q = 0; q < 4; q++) {
        ctx.moveTo((0.7 - q * 0.2) * s, (-0.62 - q * 0.04) * s);
        ctx.lineTo((-1.9 + q * 0.12) * s, (-1.1 + q * 0.09) * s);
      }
      ctx.stroke();
      ctx.fillStyle = drake ? "#3a6fb0" : "rgba(80,100,130,.55)";
      ell(ctx, -0.55 * s, -0.72 * s, 0.45 * s, 0.13 * s, -0.08);
      ctx.fill();

      // গলা ও মাথা
      ctx.strokeStyle = d.col.head;
      ctx.lineWidth = 0.66 * s;
      ctx.beginPath();
      ctx.moveTo(1.2 * s, -0.85 * s);
      ctx.quadraticCurveTo(1.7 * s, -1.3 * s, 1.62 * s + hb, -1.95 * s);
      ctx.stroke();
      if (drake) {
        ctx.strokeStyle = "#f6f3ea"; // গলার সাদা বলয়
        ctx.lineWidth = 0.17 * s;
        ctx.beginPath();
        ctx.moveTo(1.3 * s, -1.2 * s);
        ctx.lineTo(1.85 * s, -1.08 * s);
        ctx.stroke();
      }
      ctx.fillStyle = d.col.head;
      ell(ctx, 1.72 * s + hb, -2.05 * s, 0.5 * s, 0.42 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ell(ctx, 1.68 * s + hb, -2.17 * s, 0.26 * s, 0.12 * s);
      ctx.fill();
      // চ্যাপ্টা ঠোঁট
      ctx.fillStyle = drake ? "#d9c43c" : "#f2a53a";
      ctx.beginPath();
      ctx.moveTo(2.08 * s + hb, -2.22 * s);
      ctx.quadraticCurveTo(2.7 * s + hb, -2.3 * s, 3.02 * s + hb, -2.02 * s);
      ctx.quadraticCurveTo(2.8 * s + hb, -1.8 * s, 2.1 * s + hb, -1.82 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(60,40,10,.55)";
      ell(ctx, 2.97 * s + hb, -2.03 * s, 0.1 * s, 0.07 * s);
      ctx.fill();
      ell(ctx, 2.35 * s + hb, -2.15 * s, 0.05 * s, 0.04 * s);
      ctx.fill();
      ctx.fillStyle = "#1e293b"; // চোখ
      ell(ctx, 1.82 * s + hb, -2.12 * s, 0.1 * s, 0.1 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ell(ctx, 1.85 * s + hb, -2.16 * s, 0.035 * s, 0.035 * s);
      ctx.fill();
      // জলের নিচে ডুবে থাকা অংশ
      ctx.fillStyle = "rgba(140,200,228,.5)";
      ell(ctx, 0, 0.5 * s, 2.0 * s, 0.4 * s);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
}

/** আগে Garden.drawGoats — এখন এখানে (G = garden) */
export function drawGoats(G) {
    const { ctx, w, h, hz, sc, t } = G;
    const list = sortByY(G.goats, G._sortBufs.goats);
    list.forEach((c) => {
      const cx = c.x * w,
        cy = hz + (h - hz) * c.y,
        s = c.s * sc * 0.95;
      const moving =
        c.state === "walk" || c.state === "enter" || c.state === "leave";
      const hd = clamp(c.headDown); // 0 = head up, 1 = grazing
      const bob = moving ? Math.abs(Math.sin(c.walkP)) * 0.8 * s : 0;
      const tail = Math.sin(t * 5 + c.id) * 0.22;
      const GY = 13; // ground level in the raised body frame
      // 0 = standing/grazing (legs dead straight), 1 = walking (knees and hocks bend)
      const dtk = clamp(t - (c.kt ?? t), 0, 0.1);
      c.kt = t;
      c.kb =
        (c.kb ?? 0) +
        ((moving ? 1 : 0) - (c.kb ?? 0)) * (1 - Math.exp(-dtk * 10));

      ctx.save();
      ctx.translate(cx, cy - bob);
      ctx.scale(c.dir, 1);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ell(ctx, 0, 12 * s + bob, 15 * s, 3.2 * s);
      ctx.fill();
      ctx.translate(0, -1 * s);

      // ---- legs: knee / hock joints, same four-beat walk as the cows ----
      const legIK = (hx, hy, fx, fy, U, Lw, bend) => {
        const dx = fx - hx,
          dy = fy - hy,
          d = Math.hypot(dx, dy) || 0.001,
          dd = Math.min(d, U + Lw - 0.05),
          ux = dx / d,
          uy = dy / d,
          a = (U * U - Lw * Lw + dd * dd) / (2 * dd),
          hh = Math.sqrt(Math.max(0, U * U - a * a));
        let px = -uy,
          py = ux;
        if (px * bend < 0) {
          px = -px;
          py = -py;
        }
        return {
          kx: hx + ux * a + px * hh * c.kb,
          ky: hy + uy * a + py * hh * c.kb,
          fx: hx + ux * dd,
          fy: hy + uy * dd,
        };
      };
      const leg = (hx, hy, ph, hind, far) => {
        const sw = moving ? Math.sin(c.walkP + ph) : 0,
          lift = moving ? Math.max(0, Math.cos(c.walkP + ph)) : 0;
        const J = legIK(
          hx,
          hy,
          hx + sw * 3.2 + (hind ? -0.5 : 0),
          GY - lift * 3.2,
          hind ? 6.9 : 5.7,
          hind ? 6.2 : 5.4,
          hind ? -1 : 1,
        );
        const up = (hind ? 2.7 : 2.3) * s,
          lo = 1.45 * s;
        const draw = (col) => {
          ctx.strokeStyle = col;
          ctx.lineWidth = up;
          ctx.beginPath();
          ctx.moveTo(hx * s, hy * s);
          ctx.lineTo(J.kx * s, J.ky * s);
          ctx.stroke();
          ctx.lineWidth = lo;
          ctx.beginPath();
          ctx.moveTo(J.kx * s, J.ky * s);
          ctx.lineTo(J.fx * s, (J.fy - 0.6) * s);
          ctx.stroke();
        };
        draw(c.coat);
        if (far) draw("rgba(0,0,0,0.26)");
        ctx.fillStyle = "#2d241e";
        ell(ctx, (J.fx + 0.35) * s, (J.fy - 0.4) * s, 1.25 * s, 0.9 * s);
        ctx.fill();
      };
      leg(-7, 1.5, Math.PI, true, true); // far hind
      leg(6, 2, Math.PI * 1.5, false, true); // far front

      // short upright tail
      ctx.save();
      ctx.translate(-12 * s, -3.6 * s);
      ctx.rotate(-0.35 + tail);
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(0.4 * s, 1 * s);
      ctx.quadraticCurveTo(-1.6 * s, -3 * s, -0.6 * s, -6 * s);
      ctx.quadraticCurveTo(1.8 * s, -3 * s, 1.6 * s, 0.6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // ---- body: compact barrel, straight back, round belly ----
      const body = () => {
        ctx.beginPath();
        ctx.moveTo(-12.5 * s, -3.5 * s);
        ctx.bezierCurveTo(
          -12.5 * s,
          -6.6 * s,
          -6 * s,
          -7.2 * s,
          -1 * s,
          -6.3 * s,
        );
        ctx.bezierCurveTo(3 * s, -5.8 * s, 6 * s, -7.2 * s, 9 * s, -6.7 * s);
        ctx.bezierCurveTo(
          12.6 * s,
          -6.2 * s,
          13.2 * s,
          -1 * s,
          11.6 * s,
          2.6 * s,
        );
        ctx.bezierCurveTo(10 * s, 5.8 * s, 4 * s, 6.6 * s, -2 * s, 6.1 * s);
        ctx.bezierCurveTo(
          -8 * s,
          5.8 * s,
          -12.5 * s,
          3.6 * s,
          -12.5 * s,
          -3.5 * s,
        );
        ctx.closePath();
      };
      ctx.fillStyle = c.coat;
      body();
      ctx.fill();
      ctx.save();
      body();
      ctx.clip();
      ctx.fillStyle = c.mark; // coat patches
      ell(ctx, -3.5 * s, -2.2 * s, 5 * s, 3.2 * s, 0.2);
      ctx.fill();
      ell(ctx, 5.5 * s, 0.4 * s, 2.8 * s, 2.2 * s, -0.2);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.13)"; // belly shade
      ell(ctx, 0, 6 * s, 14 * s, 3.4 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.12)"; // back light
      ell(ctx, -1 * s, -6.2 * s, 11 * s, 1.8 * s);
      ctx.fill();
      ctx.restore();

      leg(-9.5, 1.5, 0, true, false); // near hind
      leg(8, 2, Math.PI * 0.5, false, false); // near front

      // ---- neck + head (head up when standing, down when grazing) ----
      const chew = c.state === "graze" ? Math.sin(t * 7 + c.id) * 0.04 * hd : 0;
      const neckRot = lerp(-0.55, 1.3, hd);
      const headRel = lerp(0.95, 0.42, hd) + chew;
      const NL = 9;
      ctx.save();
      ctx.translate(9 * s, -3 * s);
      ctx.rotate(neckRot);
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-3.5 * s, -3.6 * s);
      ctx.quadraticCurveTo(3 * s, -3.4 * s, NL * s, -1.8 * s);
      ctx.lineTo(NL * s, 1.8 * s);
      ctx.quadraticCurveTo(4 * s, 3.6 * s, -3.5 * s, 4.6 * s);
      ctx.closePath();
      ctx.fill();

      ctx.translate(NL * s, -0.1 * s);
      ctx.rotate(headRel);
      // horn swept back
      ctx.strokeStyle = "#cfc3a6";
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.moveTo(1.4 * s, -2.4 * s);
      ctx.quadraticCurveTo(-0.6 * s, -6.2 * s, -4.2 * s, -6.6 * s);
      ctx.stroke();
      ctx.strokeStyle = "#a99c80";
      ctx.lineWidth = 0.5 * s;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo((0.8 - i * 1.3) * s, (-3.9 - i * 0.7) * s);
        ctx.lineTo((0.2 - i * 1.3) * s, (-3.4 - i * 0.8) * s);
        ctx.stroke();
      }
      // head: wedge with a slightly dished face
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-1.6 * s, -2.1 * s);
      ctx.quadraticCurveTo(3 * s, -3.3 * s, 6.3 * s, -1.6 * s);
      ctx.lineTo(8.2 * s, 0.1 * s);
      ctx.quadraticCurveTo(8.7 * s, 1.8 * s, 6.6 * s, 2 * s);
      ctx.quadraticCurveTo(3 * s, 3 * s, -1.6 * s, 2.7 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#dcc7b2"; // muzzle
      ell(ctx, 7.3 * s, 0.5 * s, 1.5 * s, 1.35 * s, 0.35);
      ctx.fill();
      ctx.fillStyle = "#4a3428";
      ell(ctx, 8.1 * s, -0.2 * s, 0.45 * s, 0.32 * s, 0.4);
      ctx.fill();
      // beard
      ctx.fillStyle = c.mark;
      ctx.beginPath();
      ctx.moveTo(6.2 * s, 2 * s);
      ctx.quadraticCurveTo(6.5 * s, 4.4 * s, 5.4 * s, 5.2 * s);
      ctx.quadraticCurveTo(5.1 * s, 3.6 * s, 4.4 * s, 2.5 * s);
      ctx.closePath();
      ctx.fill();
      // eye with a goat's sideways pupil
      ctx.fillStyle = "#c9a227";
      ell(ctx, 3.3 * s, -1.1 * s, 0.85 * s, 0.7 * s);
      ctx.fill();
      ctx.fillStyle = "#1e1b18";
      ell(ctx, 3.3 * s, -1.1 * s, 0.6 * s, 0.22 * s);
      ctx.fill();
      // ear sticking out sideways
      ctx.save();
      ctx.translate(0.2 * s, -1.2 * s);
      ctx.rotate(0.4 + (Math.sin(t * 2 + c.id * 2) > 0.95 ? 0.25 : 0));
      ctx.fillStyle = c.mark;
      ell(ctx, -2.2 * s, 0, 2.9 * s, 1.05 * s);
      ctx.fill();
      ctx.restore();
      const ta = neckRot + headRel,
        mx = 9 + NL * Math.cos(neckRot) + 8 * Math.cos(ta),
        my = -3 + NL * Math.sin(neckRot) - 0.1 + 8 * Math.sin(ta);
      ctx.restore();

      // grass tuft at the mouth while grazing
      if (hd > 0.75) {
        const gx = mx,
          gy = Math.min(my + 0.5, GY + 0.4);
        ctx.strokeStyle = hsl(118 - G.wilt * 40, 50, 32);
        ctx.lineWidth = 1.2 * s;
        ctx.beginPath();
        ctx.moveTo((gx - 2) * s, gy * s);
        ctx.lineTo((gx - 3.5) * s, (gy - 3.8) * s);
        ctx.moveTo(gx * s, gy * s);
        ctx.lineTo((gx + 1) * s, (gy - 4.4) * s);
        ctx.moveTo((gx + 2) * s, gy * s);
        ctx.lineTo((gx + 3.5) * s, (gy - 3.4) * s);
        ctx.stroke();
      }
      ctx.restore();
    });
}

/** আগে Garden.drawHens — এখন এখানে (G = garden) */
export function drawHens(G) {
    const { ctx, w, h, hz, sc, t } = G;
    const list = sortByY(G.hens, G._sortBufs.hens);
    list.forEach((c) => {
      const cx = c.x * w,
        cy = hz + (h - hz) * c.y,
        s = c.s * sc;
      const moving =
        c.state === "walk" || c.state === "enter" || c.state === "leave";
      const step = moving ? Math.sin(c.walkP) * 0.5 : 0;
      const bob = moving ? Math.abs(Math.sin(c.walkP)) * 0.6 * s : 0;
      const peck = c.headDown * Math.abs(Math.sin(t * 5 + c.id * 2));
      const rot = peck * 1.65 + (moving ? Math.sin(c.walkP * 2) * 0.1 : 0);

      ctx.save();
      ctx.translate(cx, cy - bob);
      ctx.scale(c.dir, 1);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ell(ctx, 0, 6.3 * s + bob, 6.5 * s, 1.5 * s);
      ctx.fill();

      // পা: আঙুলসহ
      const leg = (lx, ang, far) => {
        ctx.save();
        ctx.translate(lx * s, 3.2 * s);
        ctx.rotate(ang);
        ctx.strokeStyle = far ? "#b9822a" : "#e3a73a";
        ctx.lineWidth = Math.max(1, 0.95 * s);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 2.9 * s);
        ctx.stroke();
        ctx.lineWidth = Math.max(0.8, 0.6 * s);
        ctx.beginPath();
        ctx.moveTo(0, 2.9 * s);
        ctx.lineTo(1.9 * s, 3.05 * s);
        ctx.moveTo(0, 2.9 * s);
        ctx.lineTo(1.0 * s, 3.4 * s);
        ctx.moveTo(0, 2.9 * s);
        ctx.lineTo(-0.8 * s, 3.15 * s);
        ctx.stroke();
        ctx.restore();
      };
      leg(-1.2, -step, true);
      leg(1.8, step, false);

      // লেজের পালক (পাখার মতো ছড়ানো)
      [
        [-2.55, 4.6, c.tail],
        [-2.2, 5.0, c.wing],
        [-1.9, 4.5, c.tail],
        [-2.9, 3.8, c.wing],
      ].forEach(([a, len, col]) => {
        ctx.fillStyle = col;
        ell(
          ctx,
          -5.4 * s + Math.cos(a) * len * 0.5 * s,
          -2.4 * s + Math.sin(a) * len * 0.5 * s,
          len * 0.5 * s,
          0.95 * s,
          a,
        );
        ctx.fill();
      });

      // শরীর: ফোলা বুক, ঢালু পিঠ
      ctx.fillStyle = c.body;
      ctx.beginPath();
      ctx.moveTo(-5.8 * s, -3.3 * s);
      ctx.bezierCurveTo(
        -3.5 * s,
        -4.8 * s,
        1.5 * s,
        -4.8 * s,
        4.6 * s,
        -2.6 * s,
      );
      ctx.bezierCurveTo(6.6 * s, -1.0 * s, 6.4 * s, 2.0 * s, 3.8 * s, 3.7 * s);
      ctx.bezierCurveTo(1.8 * s, 5.0 * s, -2.8 * s, 4.8 * s, -5.2 * s, 1.6 * s);
      ctx.bezierCurveTo(
        -6.4 * s,
        0.2 * s,
        -6.5 * s,
        -1.6 * s,
        -5.8 * s,
        -3.3 * s,
      );
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,.12)"; // পেটের ছায়া
      ell(ctx, 0.5 * s, 3.3 * s, 4 * s, 1.1 * s);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.14)"; // বুকের পালকের আঁচড়
      ctx.lineWidth = Math.max(0.5, 0.35 * s);
      ctx.beginPath();
      [
        [3.6, -0.4],
        [4.2, 1.2],
        [3.0, 2.2],
        [2.2, 0.8],
      ].forEach(([px, py]) => {
        ctx.moveTo((px - 0.6) * s, py * s);
        ctx.quadraticCurveTo(px * s, (py + 0.7) * s, (px + 0.6) * s, py * s);
      });
      ctx.stroke();
      // ভাঁজ করা ডানা
      ctx.fillStyle = c.wing;
      ctx.beginPath();
      ctx.moveTo(-4.3 * s, -1.6 * s);
      ctx.bezierCurveTo(
        -2.6 * s,
        -3.6 * s,
        1.6 * s,
        -3.2 * s,
        2.5 * s,
        -0.9 * s,
      );
      ctx.bezierCurveTo(2.0 * s, 1.3 * s, -1.8 * s, 2.6 * s, -4.9 * s, 1.5 * s);
      ctx.bezierCurveTo(
        -5.1 * s,
        0.5 * s,
        -4.9 * s,
        -0.7 * s,
        -4.3 * s,
        -1.6 * s,
      );
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.2)";
      ctx.lineWidth = Math.max(0.5, 0.45 * s);
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        ctx.moveTo(-4.5 * s, (-0.6 + k * 0.85) * s);
        ctx.quadraticCurveTo(
          -1.2 * s,
          (-1.6 + k * 1.0) * s,
          (1.9 - k * 0.8) * s,
          (-0.3 + k * 0.7) * s,
        );
      }
      ctx.stroke();
      ctx.fillStyle = c.body; // উরুর পালকের ফোলা অংশ
      ell(ctx, -0.6 * s, 3.0 * s, 2.0 * s, 1.5 * s);
      ctx.fill();

      // গলা ও মাথা (ঠোকরানোর সময় নামে)
      ctx.save();
      ctx.translate(4.0 * s, -1.4 * s);
      ctx.rotate(rot);
      ctx.strokeStyle = c.body; // গলা
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(0.4 * s, 0.6 * s);
      ctx.quadraticCurveTo(1.6 * s, -1.6 * s, 2.2 * s, -3.9 * s);
      ctx.stroke();
      ctx.strokeStyle = c.wing; // গলার ঝালর-পালক
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 3.2 * s;
      ctx.beginPath();
      ctx.moveTo(0.5 * s, 0.4 * s);
      ctx.lineTo(1.5 * s, -1.3 * s);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = c.body; // মাথা
      ell(ctx, 2.7 * s, -4.7 * s, 1.75 * s, 1.55 * s);
      ctx.fill();
      ctx.fillStyle = c.comb; // ঝুঁটি (কাটা কাটা)
      [
        [1.9, -6.0, 0.75],
        [2.6, -6.4, 0.9],
        [3.4, -6.2, 0.8],
        [4.0, -5.7, 0.6],
      ].forEach(([px, py, r]) => {
        ell(ctx, px * s, py * s, r * s, r * s);
        ctx.fill();
      });
      ctx.globalAlpha = 0.55; // লাল মুখ
      ell(ctx, 3.2 * s, -4.6 * s, 1.0 * s, 1.1 * s);
      ctx.fill();
      ctx.globalAlpha = 1;
      ell(ctx, 3.85 * s, -3.5 * s, 0.65 * s, 1.1 * s); // গলকম্বল
      ctx.fill();
      ctx.fillStyle = "#f2e6d4"; // কানের লতি
      ell(ctx, 2.5 * s, -4.4 * s, 0.5 * s, 0.4 * s);
      ctx.fill();
      ctx.fillStyle = "#e8a82f"; // বাঁকানো ঠোঁট
      ctx.beginPath();
      ctx.moveTo(4.2 * s, -5.0 * s);
      ctx.quadraticCurveTo(5.4 * s, -4.9 * s, 5.9 * s, -4.4 * s);
      ctx.quadraticCurveTo(5.0 * s, -4.4 * s, 4.2 * s, -4.2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#d98a1f"; // চোখ
      ell(ctx, 3.35 * s, -5.0 * s, 0.55 * s, 0.55 * s);
      ctx.fill();
      ctx.fillStyle = "#1e1b18";
      ell(ctx, 3.4 * s, -5.0 * s, 0.32 * s, 0.32 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.8)";
      ell(ctx, 3.5 * s, -5.12 * s, 0.1 * s, 0.1 * s);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    });
}

/** আগে Garden.drawCows — এখন এখানে (G = garden) */
export function drawCows(G) {
    const { ctx, w, h, hz, sc, t } = G;
    // Sort by y so closer cows overlap farther ones naturally (গোয়ালে থাকা গরু আঁকা হয় না)
    const sorted = sortByY(G.cows, G._sortBufs.cows);

    sorted.forEach((c) => {
      const cx = c.x * w;
      const cy = hz + (h - hz) * c.y;
      const s = c.s * sc * 0.95;
      const moving =
        c.state === "walk" || c.state === "enter" || c.state === "leave";
      const hd = clamp(c.headDown); // 0 = head up, 1 = grazing
      const bodyBob = moving ? Math.abs(Math.sin(c.walkP)) * 0.9 * s : 0;
      const tailWag = Math.sin(t * 2.8 + c.id * 2.1) * 0.3;
      const GY = 18; // ground level in the raised body frame (the body sits 4 units above the shadow)

      ctx.save();
      ctx.translate(cx, cy - bodyBob);
      ctx.scale(c.dir, 1);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      // Soft ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.17)";
      ell(ctx, 1 * s, 14 * s + bodyBob, 21 * s, 3.8 * s);
      ctx.fill();
      ctx.translate(0, -4 * s); // legs get their full length below the belly

      // ---- legs: two joints each (knee / hock), a real four-beat walk ----
      const legIK = (hx, hy, fx, fy, U, Lw, bend) => {
        const dx = fx - hx,
          dy = fy - hy,
          d = Math.hypot(dx, dy) || 0.001,
          dd = Math.min(d, U + Lw - 0.05),
          ux = dx / d,
          uy = dy / d,
          a = (U * U - Lw * Lw + dd * dd) / (2 * dd),
          hh = Math.sqrt(Math.max(0, U * U - a * a));
        let px = -uy,
          py = ux;
        if (px * bend < 0) {
          px = -px;
          py = -py;
        }
        return {
          kx: hx + ux * a + px * hh,
          ky: hy + uy * a + py * hh,
          fx: hx + ux * dd,
          fy: hy + uy * dd,
        };
      };
      const legShade = c.isSpotted ? "#4a4038" : c.coat;
      const leg = (hx, hy, ph, hind, far) => {
        const sw = moving ? Math.sin(c.walkP + ph) : 0,
          lift = moving ? Math.max(0, Math.cos(c.walkP + ph)) : 0;
        const stag =
          !moving && c.state === "graze" && !hind ? (far ? -1.4 : 1.2) : 0;
        const J = legIK(
          hx,
          hy,
          hx + sw * 4.2 + stag + (hind ? -0.8 : 0),
          GY - lift * 4.2,
          hind ? 8.2 : 7.7,
          hind ? 7.4 : 7.4,
          hind ? -1 : 1,
        );
        ctx.strokeStyle = c.coat;
        ctx.lineWidth = (hind ? 3.5 : 2.9) * s;
        ctx.beginPath();
        ctx.moveTo(hx * s, hy * s);
        ctx.lineTo(J.kx * s, J.ky * s);
        ctx.stroke();
        ctx.lineWidth = 1.8 * s;
        ctx.beginPath();
        ctx.lineTo(J.kx * s, J.ky * s);
        ctx.lineTo(J.fx * s, (J.fy - 0.8) * s);
        ctx.stroke();
        if (far) {
          ctx.strokeStyle = "rgba(0,0,0,0.26)";
          ctx.lineWidth = (hind ? 3.5 : 2.9) * s;
          ctx.beginPath();
          ctx.moveTo(hx * s, hy * s);
          ctx.lineTo(J.kx * s, J.ky * s);
          ctx.stroke();
          ctx.lineWidth = 1.8 * s;
          ctx.beginPath();
          ctx.moveTo(J.kx * s, J.ky * s);
          ctx.lineTo(J.fx * s, (J.fy - 0.8) * s);
          ctx.stroke();
        }
        // hoof
        ctx.fillStyle = "#2b221c";
        ell(ctx, (J.fx + 0.5) * s, (J.fy - 0.5) * s, 1.7 * s, 1.15 * s);
        ctx.fill();
      };
      // far side first (darker), near side after the body
      leg(-9, 2.5, Math.PI, true, true); // far hind
      leg(8, 3, Math.PI * 1.5, false, true); // far front

      // ---- tail ----
      ctx.save();
      ctx.translate(-15.2 * s, -6.2 * s);
      ctx.rotate(tailWag * 0.7);
      ctx.strokeStyle = c.coat;
      ctx.lineWidth = 1.7 * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-3.6 * s, 4 * s, -2.4 * s, 13 * s);
      ctx.stroke();
      ctx.fillStyle = "#33291f";
      ell(ctx, -2.4 * s, 14.2 * s, 1.5 * s, 2.9 * s, 0.05);
      ctx.fill();
      ctx.restore();

      // ---- body: barrel with the desi shoulder hump (কুঁজ), hip bones and a sagging belly ----
      const body = () => {
        ctx.beginPath();
        ctx.moveTo(-16 * s, -4.5 * s);
        ctx.bezierCurveTo(-16 * s, -9 * s, -9 * s, -9.6 * s, -2 * s, -8.6 * s);
        ctx.bezierCurveTo(2 * s, -8.2 * s, 5 * s, -10.8 * s, 9 * s, -11.2 * s);
        ctx.bezierCurveTo(
          12.5 * s,
          -11.6 * s,
          15.5 * s,
          -7 * s,
          15.8 * s,
          -3 * s,
        );
        ctx.bezierCurveTo(16.2 * s, 1 * s, 14.5 * s, 6 * s, 10 * s, 8 * s);
        ctx.bezierCurveTo(4 * s, 9.8 * s, -6 * s, 9.2 * s, -11 * s, 7 * s);
        ctx.bezierCurveTo(-15 * s, 5 * s, -17 * s, 0 * s, -16 * s, -4.5 * s);
        ctx.closePath();
      };
      ctx.fillStyle = c.coat;
      body();
      ctx.fill();
      ctx.save();
      body();
      ctx.clip();
      // soft shading: darker belly, lighter back
      ctx.fillStyle = "rgba(0,0,0,0.13)";
      ell(ctx, 0, 8 * s, 19 * s, 5 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.10)";
      ell(ctx, -2 * s, -9 * s, 15 * s, 3.2 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.12)"; // hip bone
      ell(ctx, -11.5 * s, -6.2 * s, 2.4 * s, 1.6 * s, 0.2);
      ctx.fill();
      // patches of a spotted cow stay inside the body
      if (c.isSpotted) {
        ctx.fillStyle = c.spot;
        ell(ctx, -5 * s, -3 * s, 6 * s, 4.4 * s, 0.35);
        ctx.fill();
        ell(ctx, 6 * s, 1.8 * s, 4.2 * s, 3.2 * s, -0.25);
        ctx.fill();
        ell(ctx, -12.5 * s, 1.5 * s, 3 * s, 3.8 * s, 0.1);
        ctx.fill();
        ell(ctx, 10 * s, -8 * s, 3.2 * s, 2.4 * s, 0.2);
        ctx.fill();
      }
      ctx.restore();

      // near legs
      leg(-12, 2.5, 0, true, false); // near hind
      leg(11, 3, Math.PI * 0.5, false, false); // near front

      // ---- neck (with dewlap) + head: lowers smoothly to graze ----
      const chew =
        c.state === "graze" ? Math.sin(t * 7 + c.id) * 0.035 * hd : 0;
      const neckRot =
        lerp(0.02, 1.0, hd) +
        (c.state === "graze" ? Math.sin(t * 1.3 + c.id) * 0.02 : 0);
      const headRel = lerp(0.72, 0.5, hd) + chew;
      const NL = 10.5; // neck length
      ctx.save();
      ctx.translate(12 * s, -4 * s);
      ctx.rotate(neckRot);
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-4 * s, -4.6 * s);
      ctx.quadraticCurveTo(2 * s, -5 * s, NL * s, -3.2 * s);
      ctx.lineTo((NL + 0.5) * s, 3.2 * s);
      ctx.quadraticCurveTo(5 * s, 8.6 * s, -3.5 * s, 11 * s); // dewlap (গলকম্বল)
      ctx.lineTo(-6 * s, 4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.10)";
      ctx.beginPath();
      ctx.moveTo(NL * s * 0.2, 4.6 * s);
      ctx.quadraticCurveTo(5 * s, 8.4 * s, -3.5 * s, 11 * s);
      ctx.lineTo(-1 * s, 5 * s);
      ctx.closePath();
      ctx.fill();

      // head
      ctx.translate(NL * s, -0.2 * s);
      ctx.rotate(headRel);
      ctx.scale(0.78, 0.98); // shorter, deeper face
      // horn (curved, behind the ear)
      ctx.strokeStyle = "#e9e1cb";
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(1.6 * s, -3.4 * s);
      ctx.quadraticCurveTo(0.2 * s, -7.6 * s, 3.4 * s, -9.2 * s);
      ctx.stroke();
      ctx.strokeStyle = "#b9ae93";
      ctx.lineWidth = 0.6 * s;
      ctx.beginPath();
      ctx.moveTo(2.4 * s, -8.2 * s);
      ctx.lineTo(3.4 * s, -9.2 * s);
      ctx.stroke();
      // skull + long face
      ctx.fillStyle = c.coat;
      ctx.beginPath();
      ctx.moveTo(-2 * s, -3.4 * s);
      ctx.quadraticCurveTo(4 * s, -4.4 * s, 9 * s, -2.6 * s);
      ctx.lineTo(12.4 * s, -1.4 * s);
      ctx.quadraticCurveTo(14 * s, 0.4 * s, 12.8 * s, 2.5 * s);
      ctx.quadraticCurveTo(7 * s, 3.8 * s, 2 * s, 3.9 * s);
      ctx.quadraticCurveTo(-2.5 * s, 3.6 * s, -2 * s, -3.4 * s);
      ctx.closePath();
      ctx.fill();
      if (c.isSpotted) {
        ctx.fillStyle = c.spot;
        ell(ctx, 3.2 * s, -1.2 * s, 3.4 * s, 2.3 * s, 0.2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(0,0,0,0.08)"; // jaw shade
      ell(ctx, 4 * s, 3 * s, 5.2 * s, 1 * s, 0.05);
      ctx.fill();
      // pale muzzle, nostril, mouth
      ctx.fillStyle = "#efd2c2";
      ell(ctx, 11.8 * s, 0.7 * s, 2.7 * s, 2.5 * s, 0.35);
      ctx.fill();
      ctx.fillStyle = "#6b4a3d";
      ell(ctx, 12.9 * s, -0.4 * s, 0.7 * s, 0.5 * s, 0.4);
      ctx.fill();
      ctx.strokeStyle = "rgba(60,36,28,0.6)";
      ctx.lineWidth = 0.6 * s;
      ctx.beginPath();
      ctx.moveTo(9.4 * s, 2.3 * s);
      ctx.lineTo(12.6 * s, 2 * s);
      ctx.stroke();
      // eye
      ctx.fillStyle = "#1c1816";
      ell(ctx, 4.2 * s, -1 * s, 1 * s, 0.85 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ell(ctx, 4.5 * s, -1.3 * s, 0.3 * s, 0.3 * s);
      ctx.fill();
      // drooping ear that flicks now and then
      const flick =
        Math.sin(t * 2.2 + c.id * 3) > 0.93 ? Math.sin(t * 40) * 0.18 : 0;
      ctx.save();
      ctx.translate(-0.4 * s, -2.8 * s);
      ctx.rotate(-0.25 + flick);
      ctx.fillStyle = c.coat;
      ell(ctx, -2.6 * s, 0, 3.4 * s, 1.5 * s);
      ctx.fill();
      ctx.fillStyle = "#e3b7a4";
      ell(ctx, -2.4 * s, 0.1 * s, 2.2 * s, 0.7 * s);
      ctx.fill();
      ctx.restore();
      // the muzzle position in body coordinates (for the grass in its mouth)
      const ta = neckRot + headRel,
        mx = 12 + NL * Math.cos(neckRot) + 10 * Math.cos(ta),
        my = -4 + NL * Math.sin(neckRot) - 0.2 + 10 * Math.sin(ta);
      ctx.restore();

      // Little tuft of grass in the mouth while grazing
      if (hd > 0.75) {
        const gx = mx,
          gy = Math.min(my + 0.6, GY + 0.4);
        ctx.strokeStyle = hsl(118 - G.wilt * 40, 50, 32);
        ctx.lineWidth = 1.2 * s;
        ctx.beginPath();
        ctx.moveTo((gx - 2) * s, gy * s);
        ctx.lineTo((gx - 3.6) * s, (gy - 3.6) * s);
        ctx.moveTo(gx * s, gy * s);
        ctx.lineTo((gx + 0.8) * s, (gy - 4.4) * s);
        ctx.moveTo((gx + 2) * s, gy * s);
        ctx.lineTo((gx + 3.6) * s, (gy - 3.2) * s);
        ctx.stroke();
      }

      ctx.restore();
    });
}

/** আগে Garden.drawNightAnimals — এখন এখানে (G = garden) */
export function drawNightAnimals(G) {
    const { ctx, w, h, hz, sc } = G;
    const list = sortByY(G.nocturnals, G._sortBufs.night);
    list.forEach((a) => {
      const cx = a.x * w,
        cy = hz + (h - hz) * a.y,
        s = a.s * sc * 0.95;
      const moving =
        a.state === "walk" || a.state === "enter" || a.state === "leave";
      const swing = moving
        ? Math.sin(a.walkP) * (a.kind === "fox" ? 0.5 : 0.42)
        : 0;
      const bob = moving ? Math.abs(Math.sin(a.walkP)) * 1.1 * s : 0;
      ctx.save();
      ctx.translate(cx, cy - bob);
      ctx.scale(a.face, 1);
      // সরাসরি এই মডিউলের ফাংশন — Garden ডেলিগেশন দিয়ে নয়, যাতে `this` কখনো না হারায়
      const eye =
        a.kind === "fox"
          ? drawFox(G, a, s, swing, bob, moving)
          : drawCivet(G, a, s, swing, bob, moving);
      ctx.restore();
      // চোখের জ্বলজ্বলে আভা পরে drawGlow-তে আঁকা হবে
      G.eyeGlows.push({
        x: cx + a.face * eye[0],
        y: cy - bob + eye[1],
        r: s,
        a: Math.abs(a.face),
        c: a.kind === "fox" ? "255,214,110" : "190,255,170",
      });
    });
}

/** আগে Garden.drawFox — এখন এখানে (G = garden) */
export function drawFox(G, a, s, swing, bob, moving) {
    const { ctx, t } = G,
      c = a.coat;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ell(ctx, 0, 12.2 * s + bob, 14 * s, 3.2 * s);
    ctx.fill();
    // পা: উরু থেকে সরু হয়ে নামে, নিচে কালো "মোজা" ও থাবা
    const leg = (lx, ang, far) => {
      ctx.save();
      ctx.translate(lx * s, 2.6 * s);
      ctx.rotate(ang);
      const poly = (y0, y1, w0, w1) => {
        ctx.beginPath();
        ctx.moveTo(-w0 * s, y0 * s);
        ctx.lineTo(w0 * s, y0 * s);
        ctx.lineTo(w1 * s, y1 * s);
        ctx.lineTo(-w1 * s, y1 * s);
        ctx.closePath();
      };
      ctx.fillStyle = c;
      poly(0, 8.4, 1.5, 0.75);
      ctx.fill();
      ctx.fillStyle = "#1c120c";
      poly(5.8, 8.8, 0.85, 0.75);
      ctx.fill();
      ell(ctx, 0.4 * s, 9.0 * s, 1.5 * s, 0.8 * s);
      ctx.fill();
      if (far) {
        ctx.fillStyle = "rgba(0,0,0,.3)";
        poly(0, 8.4, 1.5, 0.75);
        ctx.fill();
      }
      ctx.restore();
    };
    leg(-8, -swing, true);
    leg(8.5, swing, true);
    // ঝাঁকড়া লেজ, ডগা সাদা
    const wag =
      Math.sin(t * 2.3 + a.id * 1.7) * 0.1 +
      (moving ? Math.sin(a.walkP * 0.5) * 0.07 : 0);
    ctx.save();
    ctx.translate(-10.2 * s, -1.0 * s);
    ctx.rotate(-0.25 + wag);
    const tail = () => {
      ctx.beginPath();
      ctx.moveTo(1 * s, -2.2 * s);
      ctx.bezierCurveTo(-5 * s, -6.2 * s, -14 * s, -5.6 * s, -19 * s, -1.2 * s);
      ctx.bezierCurveTo(-14 * s, 4.6 * s, -5 * s, 4.4 * s, 1 * s, 2.4 * s);
      ctx.closePath();
    };
    ctx.fillStyle = c;
    tail();
    ctx.fill();
    ctx.save();
    tail();
    ctx.clip();
    ctx.fillStyle = "rgba(60,25,8,.22)"; // নিচের দিক গাঢ়
    ell(ctx, -8 * s, 3.2 * s, 12 * s, 2.6 * s);
    ctx.fill();
    ctx.fillStyle = a.tip; // সাদা ডগা
    ell(ctx, -19.4 * s, -1.2 * s, 4.6 * s, 5 * s);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(255,225,190,.16)"; // লোমের টান
    ctx.lineWidth = Math.max(0.6, 0.5 * s);
    ctx.beginPath();
    ctx.moveTo(-1 * s, -0.4 * s);
    ctx.quadraticCurveTo(-9 * s, -2.4 * s, -16 * s, -1 * s);
    ctx.moveTo(-1 * s, 1 * s);
    ctx.quadraticCurveTo(-9 * s, 1.4 * s, -15 * s, 0.4 * s);
    ctx.stroke();
    ctx.restore();
    // শরীর: গভীর বুক, ওঠানো পেট, ঢালু পিঠ
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(-11.5 * s, -0.5 * s);
    ctx.bezierCurveTo(-10 * s, -5.2 * s, -2 * s, -5.6 * s, 4 * s, -5.0 * s);
    ctx.bezierCurveTo(8.5 * s, -4.8 * s, 11.2 * s, -2.5 * s, 11 * s, 0.8 * s);
    ctx.bezierCurveTo(10.5 * s, 3.8 * s, 7 * s, 5.2 * s, 3 * s, 4.4 * s);
    ctx.bezierCurveTo(-1 * s, 3.0 * s, -5.5 * s, 2.8 * s, -8.5 * s, 4.2 * s);
    ctx.bezierCurveTo(-11.5 * s, 5 * s, -12.6 * s, 2 * s, -11.5 * s, -0.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(60,25,8,.12)"; // উরুর গোল
    ell(ctx, -7.5 * s, 1.2 * s, 4.3 * s, 3.6 * s);
    ctx.fill();
    ctx.fillStyle = a.belly; // বুকের সাদা অংশ
    ell(ctx, 8.2 * s, 2.4 * s, 3.2 * s, 2.2 * s);
    ctx.fill();
    ell(ctx, 2 * s, 3.9 * s, 7 * s, 1.1 * s);
    ctx.fill();
    ctx.strokeStyle = "rgba(60,25,8,.35)"; // পিঠের গাঢ় রেখা
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(-9 * s, -3.8 * s);
    ctx.quadraticCurveTo(-2 * s, -5.2 * s, 5 * s, -4.6 * s);
    ctx.stroke();
    leg(-9.5, swing, false);
    leg(7.5, -swing, false);
    // মাথা (তোলে/নামায়)
    ctx.save();
    ctx.translate(10 * s, (-2.5 + a.drop) * s);
    ctx.rotate(a.head);
    const tw =
      Math.sin(t * 3.1 + a.id * 2.2) * 0.05 * (a.state === "look" ? 2.6 : 1); // কান নড়ে
    const ear = (ox, oy, rot, col) => {
      ctx.save();
      ctx.translate(ox * s, oy * s);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-0.7 * s, -5 * s, 0.2 * s, -8.4 * s);
      ctx.quadraticCurveTo(2.8 * s, -6 * s, 4.4 * s, 0.4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#e8cfae";
      ctx.beginPath();
      ctx.moveTo(0.9 * s, -0.4 * s);
      ctx.quadraticCurveTo(0.5 * s, -4 * s, 0.9 * s, -6.2 * s);
      ctx.quadraticCurveTo(2.4 * s, -4.4 * s, 3.2 * s, -0.4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    ear(3.6, -4.2, -tw, "#7d3a17"); // দূরের কান
    ctx.fillStyle = c;
    ell(ctx, -1 * s, 1.2 * s, 6 * s, 4.4 * s, -0.4); // গলা
    ctx.fill();
    ctx.beginPath(); // খুলি ও লম্বা মুখ
    ctx.moveTo(-2 * s, -3.2 * s);
    ctx.bezierCurveTo(2 * s, -6.3 * s, 7 * s, -4.4 * s, 8.2 * s, -2.6 * s);
    ctx.bezierCurveTo(
      10.5 * s,
      -2.3 * s,
      12.5 * s,
      -1.6 * s,
      13.8 * s,
      -1.0 * s,
    );
    ctx.bezierCurveTo(13.8 * s, 0.2 * s, 12 * s, 1.3 * s, 9.5 * s, 1.7 * s);
    ctx.bezierCurveTo(6 * s, 3.0 * s, 1.5 * s, 4.6 * s, -2.6 * s, 3.4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = a.belly; // সাদা চোয়াল ও গাল
    ctx.beginPath();
    ctx.moveTo(3 * s, 1.5 * s);
    ctx.quadraticCurveTo(5 * s, -0.6 * s, 9 * s, -0.5 * s);
    ctx.quadraticCurveTo(12.6 * s, -0.4 * s, 13.3 * s, 0.3 * s);
    ctx.quadraticCurveTo(11.5 * s, 1.6 * s, 9 * s, 1.8 * s);
    ctx.quadraticCurveTo(5.5 * s, 3.6 * s, 2.2 * s, 3.9 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(25,12,6,.5)"; // চোখ থেকে নাক পর্যন্ত কালচে টান
    ctx.lineWidth = 0.8 * s;
    ctx.beginPath();
    ctx.moveTo(6.8 * s, -2.2 * s);
    ctx.quadraticCurveTo(10 * s, -1.1 * s, 12.8 * s, -1.1 * s);
    ctx.stroke();
    ctx.strokeStyle = "rgba(25,12,6,.6)"; // মুখের রেখা
    ctx.lineWidth = 0.6 * s;
    ctx.beginPath();
    ctx.moveTo(13 * s, 0.1 * s);
    ctx.lineTo(9.8 * s, 0.9 * s);
    ctx.stroke();
    ctx.fillStyle = "#17100c";
    ell(ctx, 13.7 * s, -1.0 * s, 1.15 * s, 0.95 * s); // নাক
    ctx.fill();
    ctx.fillStyle = "rgba(20,10,5,.6)"; // গোঁফের ফোঁটা
    [
      [11.4, -0.4],
      [10.6, 0.2],
      [11.9, 0.3],
    ].forEach(([px, py]) => {
      ell(ctx, px * s, py * s, 0.18 * s, 0.18 * s);
      ctx.fill();
    });
    ear(0.4, -4.4, tw, c); // কাছের কান
    ctx.fillStyle = "#120c08";
    ell(ctx, 6.1 * s, -2.6 * s, 1.05 * s, 0.7 * s, 0.3); // চোখ
    ctx.fill();
    ctx.fillStyle = "rgba(255,230,160,.8)";
    ell(ctx, 6.4 * s, -2.8 * s, 0.22 * s, 0.2 * s);
    ctx.fill();
    ctx.restore();
    const th = a.head,
      ex = 6.1,
      ey = -2.6;
    return [
      (10 + ex * Math.cos(th) - ey * Math.sin(th)) * s,
      (-2.5 + a.drop + ex * Math.sin(th) + ey * Math.cos(th)) * s,
    ];
}

/** আগে Garden.drawCivet — এখন এখানে (G = garden) */
export function drawCivet(G, a, s, swing, bob, moving) {
    const { ctx, t } = G,
      c = a.coat;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ell(ctx, 0, 9.4 * s + bob, 15 * s, 2.8 * s);
    ctx.fill();
    const leg = (lx, ang, far) => {
      ctx.save();
      ctx.translate(lx * s, 2.4 * s);
      ctx.rotate(ang);
      ctx.fillStyle = far ? "#14110e" : "#1f1a17";
      ctx.beginPath();
      ctx.moveTo(-1.3 * s, 0);
      ctx.lineTo(1.3 * s, 0);
      ctx.lineTo(0.95 * s, 6 * s);
      ctx.lineTo(-0.95 * s, 6 * s);
      ctx.closePath();
      ctx.fill();
      ell(ctx, 0.3 * s, 6.2 * s, 1.5 * s, 0.75 * s);
      ctx.fill();
      ctx.restore();
    };
    leg(-9, -swing, true);
    leg(9, swing, true);
    // সাদা-কালো বলয় আঁকা লম্বা লেজ
    const sway =
      Math.sin(t * 1.8 + a.id * 2) * 2.2 * s +
      (moving ? Math.sin(a.walkP * 0.5) * 1.2 * s : 0);
    const tailPt = (u) => [
      2 * (1 - u) * u * (-10 * s) + u * u * (-23 * s),
      2 * (1 - u) * u * (-4 * s + sway) + u * u * (1.5 * s + sway * 0.7),
    ];
    ctx.save();
    ctx.translate(-12 * s, -1 * s);
    const NT = 14;
    ctx.lineCap = "butt";
    for (let i = 0; i < NT; i++) {
      const p0 = tailPt(i / NT),
        p1 = tailPt((i + 1) / NT);
      ctx.strokeStyle = i % 2 === 0 && i < NT - 3 ? "#d9d2c1" : "#2d2723";
      ctx.lineWidth = lerp(4.4, 2.6, i / NT) * s;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
    }
    const pe = tailPt(1);
    ctx.fillStyle = "#2d2723";
    ell(ctx, pe[0], pe[1], 1.4 * s, 1.4 * s);
    ctx.fill();
    ctx.restore();
    ctx.lineCap = "round";
    // শরীর
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(-12.5 * s, 0.2 * s);
    ctx.bezierCurveTo(-12 * s, -4.2 * s, -5 * s, -5 * s, 1 * s, -4.9 * s);
    ctx.bezierCurveTo(6 * s, -4.8 * s, 11 * s, -3.6 * s, 12.6 * s, -0.8 * s);
    ctx.bezierCurveTo(12.8 * s, 2.6 * s, 8 * s, 4.4 * s, 2 * s, 4.5 * s);
    ctx.bezierCurveTo(-5 * s, 4.6 * s, -11.8 * s, 4.2 * s, -12.5 * s, 0.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(230,222,205,.28)"; // হালকা পেট
    ell(ctx, 0.5 * s, 3.5 * s, 9 * s, 1.0 * s);
    ctx.fill();
    ctx.strokeStyle = "rgba(48,40,34,.85)"; // পিঠের গাঢ় ডোরা
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(-11 * s, -3.0 * s);
    ctx.quadraticCurveTo(0, -5.2 * s, 11 * s, -3.0 * s);
    ctx.stroke();
    ctx.fillStyle = "#2b251f"; // খাড়া কালো কেশর
    for (let i = 0; i < 11; i++) {
      const px = -10 + i * 2,
        py = -4.7 + 0.014 * px * px;
      ctx.beginPath();
      ctx.moveTo((px - 0.9) * s, py * s);
      ctx.lineTo((px + 0.2) * s, (py - 1.7) * s);
      ctx.lineTo((px + 1.1) * s, py * s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#463e35"; // ফোঁটা
    [
      [-9, -1.2],
      [-6.5, 0.2],
      [-4, -1.6],
      [-1.5, 0.4],
      [1, -1.5],
      [3.5, 0.6],
      [6, -1.2],
      [8.5, 0.2],
      [-8, 2],
      [-3, 2.4],
      [2, 2.5],
      [7, 2],
    ].forEach(([x, y], i) => {
      ell(ctx, x * s, y * s, (0.95 + (i % 3) * 0.1) * s, 0.9 * s);
      ctx.fill();
    });
    ctx.strokeStyle = "rgba(34,28,24,.8)"; // গলার কালো ডোরা
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(8 * s, -3.6 * s);
    ctx.quadraticCurveTo(9.2 * s, -1.4 * s, 8.6 * s, 1.2 * s);
    ctx.moveTo(10.2 * s, -3.2 * s);
    ctx.quadraticCurveTo(11.2 * s, -1.2 * s, 10.8 * s, 0.6 * s);
    ctx.stroke();
    leg(-10.5, swing, false);
    leg(10, -swing, false);
    // মাথা
    ctx.save();
    ctx.translate(11.5 * s, (-1.2 + a.drop) * s);
    ctx.rotate(a.head);
    ctx.fillStyle = c;
    ell(ctx, -1 * s, 0.8 * s, 5.5 * s, 3.6 * s, -0.3); // গলা
    ctx.fill();
    ctx.strokeStyle = "rgba(34,28,24,.8)";
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    ctx.moveTo(-3.2 * s, -2.2 * s);
    ctx.quadraticCurveTo(-2.4 * s, 0.4 * s, -3.0 * s, 2.8 * s);
    ctx.moveTo(-0.6 * s, -2.6 * s);
    ctx.quadraticCurveTo(0.2 * s, 0.2 * s, -0.4 * s, 2.9 * s);
    ctx.stroke();
    ctx.fillStyle = c;
    ell(ctx, 3 * s, -0.8 * s, 4.8 * s, 3.4 * s); // খুলি
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(5 * s, -2.9 * s);
    ctx.lineTo(12 * s, -0.3 * s);
    ctx.lineTo(5.5 * s, 1.8 * s);
    ctx.closePath();
    ctx.fill(); // সরু মুখ
    ctx.fillStyle = "#d9d1c0"; // ফ্যাকাশে নাক-মুখ
    ell(ctx, 8.8 * s, 0.4 * s, 3.2 * s, 1.3 * s, 0.14);
    ctx.fill();
    ctx.fillStyle = "#2a2420";
    ell(ctx, 5.2 * s, -1.2 * s, 3.4 * s, 1.7 * s, 0.12); // কালো মাস্ক
    ctx.fill();
    ctx.fillStyle = "#eee8da";
    ell(ctx, 3.1 * s, -3.0 * s, 1.8 * s, 0.8 * s, 0.1); // কপালের সাদা দাগ
    ctx.fill();
    ell(ctx, 4.4 * s, 1.0 * s, 2.2 * s, 0.8 * s, 0.1); // গালের সাদা দাগ
    ctx.fill();
    ell(ctx, 5.4 * s, -2.7 * s, 1.1 * s, 0.7 * s, 0.3); // ভুরু
    ctx.fill();
    ctx.fillStyle = "#17120f";
    ell(ctx, 11.9 * s, -0.4 * s, 1 * s, 0.9 * s); // নাক
    ctx.fill();
    ctx.strokeStyle = "rgba(235,230,215,.55)"; // গোঁফ
    ctx.lineWidth = Math.max(0.5, 0.35 * s);
    ctx.beginPath();
    [
      [12.4, -1.6],
      [12.9, 0.2],
      [12.3, 2.0],
    ].forEach(([px, py]) => {
      ctx.moveTo(10 * s, 0.1 * s);
      ctx.lineTo(px * s, py * s);
    });
    ctx.stroke();
    ctx.fillStyle = "#4a4238"; // গোল কান
    ell(ctx, 1.3 * s, -3.6 * s, 1.5 * s, 1.9 * s, -0.2);
    ctx.fill();
    ell(ctx, 3.4 * s, -3.9 * s, 1.4 * s, 1.8 * s, 0.1);
    ctx.fill();
    ctx.fillStyle = "#cbbfa8";
    ell(ctx, 3.4 * s, -3.7 * s, 0.7 * s, 1.0 * s, 0.1);
    ctx.fill();
    ctx.fillStyle = "#f2efcf"; // চোখ
    ell(ctx, 5.7 * s, -1.4 * s, 0.75 * s, 0.6 * s);
    ctx.fill();
    ctx.fillStyle = "#1a1512";
    ell(ctx, 5.85 * s, -1.4 * s, 0.3 * s, 0.5 * s);
    ctx.fill();
    ctx.restore();
    const th = a.head,
      ex = 5.7,
      ey = -1.4;
    return [
      (11.5 + ex * Math.cos(th) - ey * Math.sin(th)) * s,
      (-1.2 + a.drop + ex * Math.sin(th) + ey * Math.cos(th)) * s,
    ];
}

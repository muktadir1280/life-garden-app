// Two celebrations, one visual language: same colours, timing and top banner.
//   birthday      : balloons rise + confetti burst (once a day)
//   weekly report : leaves and flowers burst from both bottom corners
const COLORS = ["#10b981", "#34d399", "#fbbf24", "#f472b6", "#60a5fa"];
const DURATION = 4500;
const BDAY_KEY = "plg-bday-celebrated";
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

let queue = Promise.resolve();
const celebrate = (kind, text) => (queue = queue.then(() => play(kind, text)));

function makeParticles(kind, w, h) {
  const out = [];
  const add = (p) => out.push({ delay: 0, rot: rnd(0, 6.3), spin: rnd(-5, 5), color: pick(COLORS), g: 0, ...p });
  if (kind === "birthday") {
    for (let i = 0; i < 12; i++)
      add({ type: "balloon", x: rnd(0.06, 0.94) * w, y: h + rnd(30, 120), vx: rnd(-12, 12), vy: -h / rnd(2.6, 3.4), size: rnd(15, 23), delay: rnd(0, 0.9) });
    for (let i = 0; i < 90; i++)
      add({ type: "paper", x: w / 2, y: h * 0.32, vx: rnd(-0.7, 0.7) * w, vy: rnd(-0.5, 0.15) * h, g: h * 0.45, size: rnd(6, 10) });
  } else {
    for (let i = 0; i < 70; i++) {
      const side = i % 2;
      add({ type: pick(["leaf", "leaf", "flower"]), x: side * w, y: h * 0.92, vx: (side ? -1 : 1) * rnd(0.1, 0.75) * w, vy: -rnd(0.45, 1) * h, g: h * 0.55, size: rnd(6, 11), delay: rnd(0, 0.5) });
    }
  }
  return out;
}

function draw(c, p, t) {
  const s = p.size;
  c.save();
  c.translate(p.x, p.y);
  c.fillStyle = p.color;
  if (p.type === "balloon") {
    c.rotate(Math.sin(t * 2 + p.rot) * 0.08);
    c.beginPath();
    c.ellipse(0, 0, s, s * 1.25, 0, 0, 7);
    c.fill();
    c.strokeStyle = "rgba(255,255,255,.75)";
    c.beginPath();
    c.moveTo(0, s * 1.25);
    c.quadraticCurveTo(s * 0.5, s * 2, 0, s * 2.8);
    c.stroke();
    c.fillStyle = "rgba(255,255,255,.4)";
    c.beginPath();
    c.ellipse(-s * 0.35, -s * 0.45, s * 0.18, s * 0.32, 0.5, 0, 7);
    c.fill();
  } else {
    c.rotate(p.rot + p.spin * t);
    if (p.type === "paper") c.fillRect(-s / 2, -s / 4, s, s / 2);
    else if (p.type === "leaf") {
      c.fillStyle = p.color === COLORS[1] ? "#84cc16" : "#10b981";
      c.beginPath();
      c.moveTo(-s, 0);
      c.quadraticCurveTo(0, -s, s, 0);
      c.quadraticCurveTo(0, s, -s, 0);
      c.fill();
    } else {
      for (let i = 0; i < 5; i++) {
        c.rotate((Math.PI * 2) / 5);
        c.beginPath();
        c.ellipse(s * 0.5, 0, s * 0.5, s * 0.3, 0, 0, 7);
        c.fill();
      }
      c.fillStyle = "#fef3c7";
      c.beginPath();
      c.arc(0, 0, s * 0.25, 0, 7);
      c.fill();
    }
  }
  c.restore();
}

function play(kind, text) {
  return new Promise((done) => {
    const layer = document.createElement("div");
    layer.style.cssText = "position:fixed;inset:0;z-index:70;pointer-events:none;transition:opacity .6s";
    const banner = document.createElement("div");
    banner.setAttribute("role", "status");
    banner.textContent = text;
    banner.style.cssText =
      "position:absolute;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 4.5rem);width:max-content;max-width:90vw;padding:.65rem 1.2rem;border-radius:999px;background:linear-gradient(135deg,#059669,#10b981);color:#fff;font-weight:800;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.25)";
    layer.append(banner);
    document.body.append(layer);

    const finish = () => {
      layer.remove();
      done();
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setTimeout(finish, DURATION);

    const canvas = document.createElement("canvas");
    const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    canvas.style.cssText = "width:100%;height:100%";
    layer.prepend(canvas);
    const c = canvas.getContext("2d");
    c.scale(ratio, ratio);
    const particles = makeParticles(kind, w, h);
    let start, last;
    const frame = (now) => {
      start ??= last = now;
      const t = (now - start) / 1000, dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      c.clearRect(0, 0, w, h);
      for (const p of particles) {
        if (t < p.delay) continue;
        if (p.g) {
          p.vx *= 1 - 1.1 * dt;
          p.vy = p.vy * (1 - 1.1 * dt) + p.g * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        draw(c, p, t);
      }
      if (now - start > DURATION - 600) layer.style.opacity = "0";
      if (now - start < DURATION) requestAnimationFrame(frame);
      else finish();
    };
    requestAnimationFrame(frame);
  });
}

/* Birthday: app.js un-hides #birthday on the day. */
const bday = document.getElementById("birthday");
function checkBirthday() {
  if (!bday || bday.classList.contains("hidden") || document.hidden) return;
  const today = new Date().toDateString();
  if (localStorage.getItem(BDAY_KEY) === today) return;
  localStorage.setItem(BDAY_KEY, today);
  celebrate("birthday", bday.textContent);
}
if (bday) new MutationObserver(checkBirthday).observe(bday, { attributes: true, attributeFilter: ["class"] });
document.addEventListener("visibilitychange", checkBirthday);
checkBirthday();

/* Weekly report: celebrate when its popup opens. */
function watchReport(modal) {
  let wasOpen = false;
  const check = () => {
    const open = modal.classList.contains("open");
    if (open && !wasOpen) celebrate("weekly", "🌿 A new week of growth!");
    wasOpen = open;
  };
  new MutationObserver(check).observe(modal, { attributes: true, attributeFilter: ["class"] });
  check();
}
const existing = document.getElementById("plg-report");
if (existing) watchReport(existing);
else {
  const finder = new MutationObserver(() => {
    const modal = document.getElementById("plg-report");
    if (!modal) return;
    finder.disconnect();
    watchReport(modal);
  });
  finder.observe(document.body, { childList: true });
}

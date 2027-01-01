/* অফলাইন সাপোর্ট — একবার খুললেই সব ফাইল ফোনে জমা হয়ে যায়।
   নতুন ফাইল যোগ করলে বা বড় পরিবর্তন করলে নিচের সংস্করণ নম্বর বাড়িয়ে দিন (v1 → v2)। */
const CACHE = "plg-v24";
const SDK_CACHE = "plg-owner-sdk-v1";
const ASSETS = [
  "./",
  "index.html",
  "manifest.json",
  "css/tailwind.css",
  "css/fonts.css",
  "css/custom.css",
  "css/notes.css",
  "js/ui/icons.js",
  "js/ui/bottom-nav.js",
  "js/ui/fullscreen-dock.js",
  "js/ui/celebrate.js",
  "js/notes/model.js",
  "js/notes/store.js",
  "js/notes/sanitize.js",
  "js/notes/backup.js",
  "js/notes/editor.js",
  "js/notes/offline.js",
  "js/notes/ui.js",
  "js/notes/index.js",
  "js/sync/auth-bridge.js",
  "js/sync/notes-sync.js",
  "js/sync/firebase-config.js",
  "js/vendor/quill.js",
  "js/vendor/quill.core.css",
  "js/vendor/purify.es.mjs",
  "js/app.js",
  "js/render-cache.js",
  "js/perf.js",
  // ধাপ ২: নতুন মডিউল
  "js/lib/util.js",
  "js/lib/dom.js",
  "js/data/scene.js",
  "js/data/prayers.js",
  "js/data/animals.js",
  "js/core/stats.js",
  "js/core/storage.js",
  // ধাপ ৩: কী-রেজিস্ট্রি ও নিরাপদ রিসেট
  // Firebase configuration is public; cache it for verified-owner offline reload.
  // SDK code is cached only on demand; no Auth/API/Firestore data is cached here.
  "js/core/keys.js",
  "js/reports/reset.js",
  "js/render/sky.js",
  "js/render/flowers.js",
  "js/render/animals/livestock.js",
  "js/ui/greeting.js",
  // ধাপ ২-খ: রিপোর্ট মডিউল
  "js/reports/keys.js",
  "js/reports/store.js",
  "js/reports/time.js",
  "js/reports/styles.js",
  "js/reports/year.js",
  "js/reports/reading.js",
  "js/reports/weekly.js",
  "js/reports/backup.js",
  "js/reports/pages.js",
  "js/reports/sleep.js",
  "js/data/guide.js",
  "js/ui/reports/init.js",
  "js/config.js",
  "js/owner.js",
  "js/extras.js",
  "js/score.js",
  "js/theme-init.js",
  "js/finance.js",
  "js/finance-store.js",
  "js/finance-sync.js",
  "css/finance.css",
  "finance.html",
  "fonts/nunito-latin-400-normal.woff2",
  "fonts/nunito-latin-600-normal.woff2",
  "fonts/nunito-latin-700-normal.woff2",
  "fonts/nunito-latin-800-normal.woff2",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith("plg-") && k !== CACHE && k !== SDK_CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// আগে ক্যাশ থেকে দেখায় (দ্রুত + অফলাইনে চলে), পেছনে নতুন ভার্সন এনে রাখে
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    // Only public Firebase SDK JavaScript, requested by the existing auth flow.
    // Never cache tokens, Firebase API calls, user documents or responses.
    if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/") && url.pathname.endsWith(".js")) {
      e.respondWith(caches.open(SDK_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const response = await fetch(req);
        if (response.ok && response.type !== "opaque") await cache.put(req, response.clone());
        return response;
      }));
    }
    return;
  }
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) {
        e.waitUntil(network);
        return cached;
      }
      return (
        (await network) ||
        (req.mode === "navigate" ? cache.match("index.html") : Response.error())
      );
    }),
  );
});

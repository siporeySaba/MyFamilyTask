const CACHE_NAME = 'kids-tasks-v52';
const APP_SHELL = [
  './',
  './index.html',
  './css/style.css',
  './js/main.js',
  './js/db.js',
  './js/auth.js',
  './js/firebaseInit.js',
  './js/taskCatalog.js',
  './js/shopCatalog.js',
  './js/familyCatalog.js',
  './js/plan.js',
  './js/adminPin.js',
  './js/familyGoal.js',
  './js/report.js',
  './js/help.js',
  './css/help.css',
  './js/blessings.js',
  './js/mascot.js',
  './js/brand.js',
  './js/referral.js', './js/tips.js',
  './js/taskTimer.js',
  './manifest.json',
  './about/index.html',
];

// אירוחים כמו Cloudflare Pages מפנים מ-x.html אל x. דפדפן לא מקבל מה-SW תשובה שעברה הפניה
// לניווט, ולכן שומרים במטמון עותק "נקי" שלה.
const clean = (r) => (r.redirected ? new Response(r.body, { status: r.status, statusText: r.statusText, headers: r.headers }) : r);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => Promise.all(APP_SHELL.map((u) => fetch(new Request(u, { cache: 'reload' })).then((r) => r.ok && cache.put(u, clean(r)))))).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Network-first רק לקבצי האפליקציה עצמה (כדי שעדכונים יגיעו מהר לטאבלט),
// עם נפילה למטמון בלי אינטרנט. בקשות של Firebase/Google עוברות ישירות לרשת.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((response) => {
        if (response.ok) {
          const copy = clean(response.clone());
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return response;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});

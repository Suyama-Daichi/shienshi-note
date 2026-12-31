// オフラインで開くための控え。/*VERSION*/ と /*FILES*/ は build.mjs が入れる
const VERSION = "/*VERSION*/", FILES = {/*FILES*/};
const BASE = new URL("./", self.location.href), PRE = "shienshi-note:" + BASE.pathname + ":", CACHE = PRE + VERSION;
const abs = f => new URL(f, BASE).href;

// 全部のファイルがそろい、中身がbuildのときと同じ（integrity）場合だけ、新しい版として受け入れる
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(Object.entries(FILES).map(([f, h]) => new Request(abs(f), { cache: "reload", integrity: h })))).catch(async x => { await caches.delete(CACHE); throw x; })));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PRE) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== BASE.origin || !u.pathname.startsWith(BASE.pathname)) return;
  let f = u.pathname.slice(BASE.pathname.length); if (f === "" || f === "index.html") f = "./";
  if (!Object.hasOwn(FILES, f)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(abs(f), { ignoreVary: true })).then(x => x || fetch(r)));
});

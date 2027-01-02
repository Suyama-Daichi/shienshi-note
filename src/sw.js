// オフラインで開くための控え。/*VERSION*/、/*FILES*/、/*IMGS*/ は build.mjs が入れる
const VERSION = "/*VERSION*/", FILES = {/*FILES*/};
const BASE = new URL("./", self.location.href), PRE = "shienshi-note:" + BASE.pathname + ":", CACHE = PRE + VERSION;
// 問題の図と、科目Bのページの画像。数が多いので、版の控えとは分け、見たときか、使っていない間に1枚ずつ取る。版が替わっても、同じ画像は取り直さない
const IMGS = {/*IMGS*/}, IMG = PRE + "img";
const abs = f => new URL(f, BASE).href;

// 全部のファイルがそろい、中身がbuildのときと同じ（integrity）場合だけ、新しい版として受け入れる
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(Object.entries(FILES).map(([f, h]) => new Request(abs(f), { cache: "reload", integrity: h })))).catch(async x => { await caches.delete(CACHE); throw x; })));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PRE) && k !== CACHE && k !== IMG).map(k => caches.delete(k)))).then(prune).then(() => self.clients.claim())));
const prune = async () => { const c = await caches.open(IMG), ok = new Set(Object.keys(IMGS).map(abs)); for (const r of await c.keys()) if (!ok.has(r.url)) await c.delete(r); };
async function image(f) {
  const c = await caches.open(IMG), x = await c.match(abs(f), { ignoreVary: true }); if (x) return x;
  const r = await fetch(new Request(abs(f), { integrity: IMGS[f] })); if (r.ok) await c.put(abs(f), r.clone()).catch(() => {}); return r;
}
self.addEventListener("message", e => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== BASE.origin || !u.pathname.startsWith(BASE.pathname)) return;
  let f = u.pathname.slice(BASE.pathname.length); if (f === "" || f === "index.html") f = "./";
  if (Object.hasOwn(IMGS, f)) return e.respondWith(image(f));
  if (!Object.hasOwn(FILES, f)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(abs(f), { ignoreVary: true })).then(x => x || fetch(r)));
});

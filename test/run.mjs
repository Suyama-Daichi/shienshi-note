// 実際のdist/を手元のサーバーから配り、sw.jsを模擬の環境で動かして確かめる。ブラウザそのものは使っていない
import { JSDOM } from "jsdom"; import { IDBFactory, IDBKeyRange } from "fake-indexeddb"; import vm from "node:vm"; import fs from "node:fs"; import path from "node:path"; import assert from "node:assert"; import { spawn, execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url"; import { webcrypto } from "node:crypto";
const here = path.dirname(fileURLToPath(import.meta.url)), root = "/tmp/pwa-www", site = root + "/apps/shienshi", DATA = process.env.DATA || path.join(here, "../data");
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, m, ms = 6000) => { for (let i = 0; i < ms / 20; i++) { if (await f()) return; await wait(20); } throw new Error("timeout: " + m); };
const build = (d = DATA) => console.log("  " + execFileSync("node", [path.join(here, "../build.mjs"), d], { env: { ...process.env, OUT: site } }).toString().trim());
fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(site, { recursive: true }); build();
const PORT = 18473, ORIGIN = `http://127.0.0.1:${PORT}`, URL0 = ORIGIN + "/apps/shienshi/";
let srv; const up = async () => { srv = spawn("python3", ["-I", "-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", root], { stdio: "ignore" }); await until(() => fetch(URL0).then(r => r.ok, () => false), "server"); }, down = async () => { srv.kill(); await until(() => fetch(URL0).then(() => false, () => true), "down"); };
const ok = m => console.log("ok  " + m);

// ---- service workerの模擬（登録、install、waiting、activate、fetch、控え）
const caches0 = new Map();
const caches = { open: async n => { if (!caches0.has(n)) caches0.set(n, new Map()); const m = caches0.get(n); return { addAll: async rs => { const got = await Promise.all(rs.map(async r => { const x = await fetch(r); if (!x.ok) throw new TypeError("bad " + r.url); return [r.url, x.status, [...x.headers], await x.arrayBuffer(), x.redirected]; })); got.forEach(g => m.set(g[0], g)); }, match: async u => { const g = m.get(String(u)); return g && new Response(g[3], { status: g[1], headers: g[2] }); } }; }, keys: async () => [...caches0.keys()], delete: async n => caches0.delete(n) };
class Reg extends EventTarget { active = null; waiting = null; installing = null; src = null; clients = new Set();
  async update() { const src = await (await fetch(URL0 + "sw.js")).text(); if (src === this.src) return; this.src = src;
    const w = new Worker_(src, this); this.installing = w; this.dispatchEvent(new Event("updatefound"));
    try { await w.fire("install"); } catch (e) { this.src = null; w.set("redundant"); this.installing = null; return "fail"; }
    this.installing = null; this.waiting = w; w.set("installed"); if (!this.active || w.skip) await this.activate(); }
  async activate() { const w = this.waiting; if (!w) return; this.waiting = null; this.active = w; w.set("activating"); await w.fire("activate"); w.set("activated"); }
}
class Worker_ extends EventTarget { state = "installing"; h = {}; skip = false;
  constructor(src, reg) { super(); const self = { location: new URL(URL0 + "sw.js"), addEventListener: (t, f) => this.h[t] = f, skipWaiting: () => { this.skip = true; return reg.activate(); }, clients: { claim: () => { for (const c of reg.clients) c.claim(this); } } }; self.self = self;
    vm.runInNewContext(src, { self, caches, URL, Request, Response, Promise, Object, fetch: (...a) => fetch(...a) }); }
  set(s) { this.state = s; this.dispatchEvent(new Event("statechange")); }
  async fire(t, x = {}) { const ps = []; this.h[t]?.({ ...x, waitUntil: p => ps.push(p) }); await Promise.all(ps); }
  postMessage(d) { setTimeout(() => this.fire("message", { data: d }), 1); }
  async get(url) { let p; this.h.fetch({ request: new Request(url), respondWith: q => p = q }); return p ? p : fetch(url); } }
const reg = new Reg();

// ---- 画面（jsdom）。IndexedDB、sessionStorage、localStorageは「端末」ごとに引き継ぐ
const device = () => ({ idb: new IDBFactory(), ls: {}, bcs: new Set() }); const D1 = device();
async function open(dev, hash = "", tab = {}, sw = true) {
  const ctl = sw ? reg.active : null, get = async u => { const r = await (ctl ? ctl.get(u) : fetch(u)); assert(r.ok, u); return r.text(); };
  const html = await get(URL0), srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]); assert(!/https?:\/\//.test(html), "外部の参照がない");
  const w = new JSDOM(html.replace(/<script src=.*?<\/script>/g, ""), { url: URL0 + hash, runScripts: "outside-only", pretendToBeVisual: true }).window;
  w.errs = []; w.addEventListener("error", e => w.errs.push(e.message)); w.addEventListener("unhandledrejection", e => w.errs.push(String(e.reason))); w.reloads = 0;
  w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {}; w.matchMedia = () => ({ matches: false }); w.indexedDB = dev.idb; w.IDBKeyRange = IDBKeyRange; w.online = true;
  Object.defineProperty(w.navigator, "onLine", { get: () => w.online }); w.URL.createObjectURL = b => { w.blob = b; return "blob:x"; }; w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = function () { w.saved = this.download; };
  w.BroadcastChannel = class { constructor() { dev.bcs.add(this); this.w = w; } postMessage() { for (const b of dev.bcs) if (b !== this && !b.w.gone) setTimeout(() => b.onmessage?.({}), 1); } };
  for (const [k, v] of Object.entries(tab.ss || {})) w.sessionStorage.setItem(k, v); for (const [k, v] of Object.entries(dev.ls)) w.localStorage.setItem(k, v);
  const c = new EventTarget(); c.controller = ctl; c.claim = x => { if (w.gone) return; c.controller = x; c.dispatchEvent(new Event("controllerchange")); };
  c.register = async (u, o) => { assert.equal(new URL(u, URL0).href, URL0 + "sw.js"); assert.equal(o.updateViaCache, "none"); reg.clients.add(c); const p = reg.update(); if (!reg.active && !reg.installing) await wait(1); p.catch(() => {}); return reg; }; c.ready = until(() => reg.active, "active").then(() => reg);
  if (sw) Object.defineProperty(w.navigator, "serviceWorker", { value: c, configurable: true });
  // jsdomのlocation.reloadは差し替えられないので、文字列を置き換えて呼ばれた回数を数える
  for (const s of srcs) w.eval((await get(new URL(s, URL0).href)).replaceAll("location.reload()", "(window.reloads++)"));
  await wait(150); return w;
}
const close = (w, dev) => { w.dispatchEvent(new w.Event("pagehide")); w.gone = true; const ss = {}, l = {}; for (let i = 0; i < w.sessionStorage.length; i++) ss[w.sessionStorage.key(i)] = w.sessionStorage.getItem(w.sessionStorage.key(i)); for (let i = 0; i < w.localStorage.length; i++) l[w.localStorage.key(i)] = w.localStorage.getItem(w.localStorage.key(i)); dev.ls = l; for (const c of reg.clients) if (c === w.navigator.serviceWorker) reg.clients.delete(c); assert.deepEqual(w.errs, []); return { ss }; };
const Q = (w, s) => w.document.querySelector(s), T = w => Q(w, "#view").textContent, go = async (w, h) => { w.location.hash = h; await wait(40); }, docs = w => w.STORE.all(), plain = x => JSON.parse(JSON.stringify(x));

try {
  await up();
  // 1 インストールの条件
  const m = await (await fetch(URL0 + "manifest.json")).json(); assert(m.name && m.short_name && m.display === "standalone" && !m.prefer_related_applications); assert.equal(new URL(m.start_url, URL0 + "manifest.json").href, URL0); assert.equal(new URL(m.scope, URL0 + "manifest.json").href, URL0);
  for (const i of m.icons) { const b = Buffer.from(await (await fetch(new URL(i.src, URL0))).arrayBuffer()); assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, i.sizes); } assert(m.icons.some(i => i.sizes === "192x192") && m.icons.some(i => i.sizes === "512x512"));
  ok("manifestとアイコンが、公式の条件を満たす。サブディレクトリでも住所が合う");

  // 2 初回の表示、保存
  let w = await open(D1); await until(() => reg.active, "sw active"); assert.equal(Q(w, "#save").textContent, "保存済み"); assert(Q(w, "#bar").hidden, "初回は更新のお知らせを出さない"); assert.equal(w.reloads, 0);
  await go(w, "log"); assert(/ブラウザのデータを消すと、記録も消える/.test(T(w))); assert(/オフライン使える/.test(T(w)), T(w));
  await go(w, "set-r07a-a1"); for (const [i, c] of [[0, "イ"], [1, "ウ"], [2, "ア"]]) Q(w, `.sheet [data-i="${i}"][data-c="${c}"]`).click(); const t1 = close(w, D1); await wait(100); // 0.5秒待たずに閉じる
  w = await open(D1, "#set-r07a-a1"); assert.equal((await docs(w))["set-r07a-a1"].ans.slice(0, 4), "イウア-"); assert.equal(Q(w, "#cnt").textContent, "3 / 30問");
  ok("すぐ閉じても、解答欄は残る");

  // 3 全部の画面が、サーバーを止めても開く
  await go(w, "drill"); close(w, D1); await down();
  w = await open(D1); assert.equal(Q(w, "#save").textContent, "保存済み"); w.online = false; w.dispatchEvent(new w.Event("offline")); assert(!Q(w, "#net").hidden); assert(w.document.body.classList.contains("off"));
  const hs = ["notes", "drill", "past", "write", "log", "review", ...w.NOTES.map(n => "note-" + n.id), ...Object.keys(w.SETS).map(s => "set-" + s), ...w.KJ.map(k => "kj-" + k.id), ...w.BQ.map(b => `b-${b[0]}-${b[1]}`)];
  for (const h of hs) { await go(w, h); assert(T(w).length > 12 && !/undefined|NaN|\[object/.test(T(w)), h); }
  await go(w, "set-r07a-a1"); assert.equal(Q(w, "#cnt").textContent, "3 / 30問"); const pdf = Q(w, "a[target=_blank]"), ev = new w.MouseEvent("click", { bubbles: true, cancelable: true }); assert.equal(pdf.dispatchEvent(ev), false); assert(/オフラインなので/.test(Q(w, "#bar").textContent));
  await go(w, "drill"); Q(w, '[data-do=opt][value="5"]').click(); Q(w, "[data-do=start]").click(); await wait(40); for (let i = 0; i < 2; i++) { Q(w, ".opt").click(); Q(w, "[data-do=next]").click(); } await wait(80); assert.equal(Object.keys((await docs(w)).drill.q).length, 2);
  ok(`サーバーを止めた状態で開き直し、${hs.length}画面を表示。解答も保存できる。PDFは開けないと知らせる`);

  // 4 途中で裏で閉じられても、同じ問題から続く
  const q3 = Q(w, ".q").textContent; Q(w, ".opt").click(); const got = Q(w, "#ans h2").textContent; let tab = close(w, D1); w = await open(D1, "#run", tab); assert.equal(Q(w, ".q")?.textContent, q3); assert.equal(Q(w, "#ans h2").textContent, got); assert.equal(Object.keys((await docs(w)).drill.q).length, 3);
  ok("解いている途中で読み直しても、同じ問題と答えから続く");

  // 5 中途半端な配置は受け入れない
  await up(); const D2 = fs.mkdtempSync("/tmp/pwa-data-"); for (const f of fs.readdirSync(DATA)) if (/^data-/.test(f)) fs.copyFileSync(path.join(DATA, f), path.join(D2, f)); const v1 = reg.active, own = path.join(D2, "data-drill-own.js"); fs.writeFileSync(own, fs.readFileSync(own, "utf8") + "\nwindow.NEWVER = 1;\n");
  const keepOwn = fs.readFileSync(site + "/data-drill-own.js"); build(D2); const newOwn = fs.readFileSync(site + "/data-drill-own.js"); fs.writeFileSync(site + "/data-drill-own.js", keepOwn);
  assert.equal(await reg.update(), "fail"); assert.equal(reg.active, v1); assert.equal(caches0.size, 1); assert(Q(w, "#bar").hidden);
  ok("ファイルの置き換えが途中のときは、古い版のまま動く");

  // 6 更新
  fs.writeFileSync(site + "/data-drill-own.js", newOwn); await reg.update(); await until(() => !Q(w, "#bar").hidden, "bar"); assert(/新しい版がある/.test(Q(w, "#bar").textContent)); assert(reg.waiting); assert.equal(w.reloads, 0); assert.equal(Q(w, ".q").textContent, q3);
  const other = await open(D1, "#kj-k1"); assert(!other.NEWVER); const ta = Q(other, "#kj0"); ta.focus(); ta.value = "書いている途中"; ta.dispatchEvent(new other.Event("input", { bubbles: true }));
  Q(w, "#barGo").click(); await until(() => w.reloads === 1, "reload"); assert.equal(reg.waiting, null); assert.deepEqual([...caches0.keys()].length, 1);
  assert.equal(other.reloads, 0, "ほかの画面は勝手に読み直さない"); await until(() => /別の画面で新しい版/.test(Q(other, "#bar").textContent), "other bar"); assert.equal(Q(other, "#kj0").value, "書いている途中"); Q(other, "#barGo").click(); await until(() => other.reloads === 1, "other reload");
  tab = close(w, D1); close(other, D1); w = await open(D1, "#run", tab); assert.equal(w.NEWVER, 1); assert.equal(Q(w, ".q").textContent, q3); assert.equal((await docs(w))["kj-k1"].a[0], "書いている途中"); assert.equal((await docs(w))["set-r07a-a1"].ans.slice(0, 3), "イウア"); assert.equal(Object.keys((await docs(w)).drill.q).length, 3);
  ok("更新は押したときだけ。更新の後も、記録、途中の問題、書きかけの文が残る");

  // 7 保存に失敗しているときは更新しない
  const fake = path.join(D2, "data-plan.js"); fs.appendFileSync(fake, "\nwindow.V3 = 1;\n"); build(D2); await reg.update(); await until(() => !Q(w, "#bar").hidden, "bar3"); const P = w.STORE.patch; w.STORE.patch = async () => { throw new Error("x"); }; await go(w, "kj-k2"); const tb = Q(w, "#kj0"); tb.value = "失敗中"; tb.dispatchEvent(new w.Event("input", { bubbles: true })); Q(w, "#barGo").click(); await until(() => /保存できていないので/.test(Q(w, "#bar").textContent), "refuse", 9000); assert.equal(w.reloads, 0); assert(reg.waiting); w.STORE.patch = P; Q(w, "#barGo").click(); await until(() => w.reloads === 1, "reload2"); assert.equal((await docs(w))["kj-k2"].a[0], "失敗中"); close(w, D1);
  ok("保存できていないときは更新せず、保存できてから更新する");

  // 8 二つの画面で同時に書く
  w = await open(D1, "#week"); let w2 = await open(D1, "#week"); Q(w, "#t0d").click(); Q(w2, "#t0a").click(); await wait(200); const pl = (await docs(w)).plan; assert(pl.done["0d"] && pl.done["0a"]); assert(Q(w, "#t0a").checked && Q(w2, "#t0d").checked); close(w2, D1);
  ok("二つの画面で同時に使っても、両方の記録が残る");

  // 9 書き出しと読み込み（別の端末へ引っ越し）
  await go(w, "log"); Q(w, "[data-do=exp]").click(); await until(() => w.saved, "export"); assert(/^shienshi-kiroku-\d{8}-\d{4}\.json$/.test(w.saved)); const file = await new Promise(r => { const f = new w.FileReader(); f.onload = () => r(f.result); f.readAsText(w.blob); }), src = plain(await docs(w)); await wait(40); assert(/書き出した/.test(T(w))); assert(!/最後の書き出しまだない/.test(T(w)));
  const Dn = device(); w2 = await open(Dn, "#log"); await go(w2, "week"); Q(w2, "#t0b").click(); await wait(80); const mine = plain(await docs(w2)); await go(w2, "log");
  const load = async s => { const i = Q(w2, "#impf"); Object.defineProperty(i, "files", { value: [{ size: s.length, text: async () => s }], configurable: true }); i.dispatchEvent(new w2.Event("change", { bubbles: true })); await wait(80); };
  await load(file); assert(/今の記録を、ファイルの記録に入れ替える/.test(T(w2))); assert.deepEqual(plain(await docs(w2)), mine, "押すまで変えない"); Q(w2, "[data-do=imp]").click(); await until(() => /入れ替えた/.test(T(w2)), "imported"); assert.deepEqual(plain(await docs(w2)), src);
  Q(w2, "[data-do=undo]").click(); await until(() => /戻した/.test(T(w2)), "undo"); assert.deepEqual(plain(await docs(w2)), mine);
  ok("書き出したファイルを別の端末で読み込むと、記録が同じになる。1回分は元に戻せる");
  for (const bad of ["{", "{}", '{"app":"shienshi-note","format":2,"docs":{"plan":{}}}', '{"app":"shienshi-note","format":1,"docs":{"x":{}}}']) { await load(bad); assert.deepEqual(plain(await docs(w2)), mine); assert(!Q(w2, "[data-do=imp]")); assert(Q(w2, "#dmsg").textContent.length > 5); }
  const X = "<img src=x onerror=1>"; await load(JSON.stringify({ app: "shienshi-note", format: 1, exportedAt: X, docs: { drill: { q: { "p-r03h1-1": [1, 0, 1, 20000], "o-1": [X, 1, 1, 1], ["__proto__"]: [1, 1, 1, 1] } }, "set-r07a-a1": { ans: X, done: true, hist: [{ d: "2026-12-31", s: X, n: 30 }, { d: "2026-12-31", s: 20, n: 30, t: X }] }, "b-r05a-1": { s1: X, memo: X } } })); Q(w2, "[data-do=imp]").click(); await until(() => /入れ替えた/.test(T(w2)), "imp2"); const d2 = plain(await docs(w2)); assert.deepEqual(d2, { drill: { q: { "p-r03h1-1": [1, 0, 1, 20000] } }, "set-r07a-a1": { done: true, hist: [{ d: "2026-12-31", s: 20, n: 30, t: null }] }, "b-r05a-1": { memo: X } }); for (const h of ["log", "past", "set-r07a-a1", "b-r05a-1", "write"]) { await go(w2, h); assert(!Q(w2, "#view img"), h); } close(w2, Dn);
  ok("壊れたファイルや、おかしな中身は受け入れない");

  // 10 httpsでない、service workerがない
  w2 = await open(device(), "#log", {}, false); assert(/このブラウザでは使えない/.test(T(w2))); assert.equal(Q(w2, "#save").textContent, "保存済み"); close(w2, device()); close(w, D1);
  ok("service workerが使えない開き方でも、記録は端末に残る");
  console.log("全部通った");
} catch (e) { console.error("FAIL", e); process.exitCode = 1; } finally { srv?.kill(); setTimeout(() => process.exit(), 50); }

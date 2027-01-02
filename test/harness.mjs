// 画面（jsdom）とservice workerの模擬。端末ごとに、IndexedDB、localStorage、控え（caches）、service workerを別に持つ
import { JSDOM } from "jsdom"; import { IDBFactory, IDBKeyRange } from "fake-indexeddb"; import vm from "node:vm"; import assert from "node:assert";
export const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, m, ms = 6000) => { for (let i = 0; i < ms / 20; i++) { if (await f()) return; await wait(20); } throw new Error("timeout: " + m); };
export const ok = m => console.log("ok  " + m), plain = x => JSON.parse(JSON.stringify(x));
export const Q = (w, s) => w.document.querySelector(s), T = w => Q(w, "#view").textContent, go = async (w, h) => { w.location.hash = h; await wait(40); }, docs = w => w.STORE.all();
export function rig(URL0) {
// ---- service workerの模擬（登録、install、waiting、activate、fetch、控え）
class Phone_ { constructor() { const caches0 = this.caches0 = new Map();
const caches = { open: async n => { if (!caches0.has(n)) caches0.set(n, new Map()); const m = caches0.get(n); return { addAll: async rs => { const got = await Promise.all(rs.map(async r => { const x = await fetch(r); if (!x.ok) throw new TypeError("bad " + r.url); return [r.url, x.status, [...x.headers], await x.arrayBuffer(), x.redirected]; })); got.forEach(g => m.set(g[0], g)); }, match: async u => { const g = m.get(String(u)); return g && new Response(g[3], { status: g[1], headers: g[2] }); }, put: async (u, x) => { m.set(String(u.url || u), [String(u.url || u), x.status, [...x.headers], await x.arrayBuffer(), x.redirected]); }, keys: async () => [...m.keys()].map(url => ({ url })), delete: async u => m.delete(String(u.url || u)) }; }, keys: async () => [...caches0.keys()], delete: async n => caches0.delete(n) };
this.caches = caches;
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
this.reg = new Reg(); } }

// ---- 画面（jsdom）。IndexedDB、sessionStorage、localStorageは「端末」ごとに引き継ぐ
const device = () => Object.assign(new Phone_(), { idb: new IDBFactory(), ls: {}, bcs: new Set(), online: true });
async function open(dev, hash = "", tab = {}, sw = true) {
  const reg = dev.reg, ctl = sw ? reg.active : null, get = async u => { const r = await (ctl ? ctl.get(u) : fetch(u)); assert(r.ok, u); return r.text(); };
  const html = await get(URL0), srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]); assert(!/https?:\/\//.test(html), "外部の参照がない");
  const w = new JSDOM(html.replace(/<script src=.*?<\/script>/g, ""), { url: URL0 + hash, runScripts: "outside-only", pretendToBeVisual: true }).window;
  w.errs = []; w.addEventListener("error", e => w.errs.push(e.message)); w.addEventListener("unhandledrejection", e => w.errs.push(String(e.reason))); w.reloads = 0;
  w.scrollTo = () => {}; w.HTMLDialogElement.prototype.showModal = function () { this.open = true; }; w.HTMLDialogElement.prototype.close = function () { if (!this.open) return; this.open = false; this.dispatchEvent(new w.Event("close")); }; w.Element.prototype.scrollIntoView = () => {}; w.matchMedia = () => ({ matches: false }); w.indexedDB = dev.idb; if (dev.pics) w.caches = dev.caches; w.IDBKeyRange = IDBKeyRange; w.online = dev.online; w.calls = [];
  w.fetch = async (u, o) => { const x = new URL(u, URL0).href; w.calls.push(x); if (!w.online || dev.cut) throw new TypeError("Failed to fetch"); const r = ctl && /\/img\//.test(x) ? await ctl.get(x) : await fetch(x, { ...o, signal: undefined }); if (dev.lose) { dev.lose--; throw new TypeError("返事が届かない"); } return r; };
  Object.defineProperty(w.navigator, "onLine", { get: () => w.online }); w.URL.createObjectURL = b => { w.blob = b; return "blob:x"; }; w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = function () { w.saved = this.download; };
  w.BroadcastChannel = class { constructor() { dev.bcs.add(this); this.w = w; } postMessage() { for (const b of dev.bcs) if (b !== this && !b.w.gone) setTimeout(() => b.onmessage?.({}), 1); } };
  for (const [k, v] of Object.entries(tab.ss || {})) w.sessionStorage.setItem(k, v); for (const [k, v] of Object.entries(dev.ls)) w.localStorage.setItem(k, v);
  const c = new EventTarget(); c.controller = ctl; c.claim = x => { if (w.gone) return; c.controller = x; c.dispatchEvent(new Event("controllerchange")); };
  c.register = async (u, o) => { assert.equal(new URL(u, URL0).href, URL0 + "sw.js"); assert.equal(o.updateViaCache, "none"); reg.clients.add(c); const p = reg.update(); if (!reg.active && !reg.installing) await wait(1); p.catch(() => {}); return reg; }; c.ready = sw ? until(() => reg.active, "active", 20000).then(() => reg) : new Promise(() => {});
  if (sw) Object.defineProperty(w.navigator, "serviceWorker", { value: c, configurable: true });
  // jsdomのlocation.reloadは差し替えられないので、文字列を置き換えて呼ばれた回数を数える
  if (dev.skew) w.eval(`{ const D = Date, k = ${dev.skew}; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + k); } static now() { return D.now() + k; } }; }`);
  for (const s of srcs) w.eval((await get(new URL(s, URL0).href)).replaceAll("location.reload()", "(window.reloads++)"));
  await wait(150); return w;
}
const close = (w, dev) => { w.dispatchEvent(new w.Event("pagehide")); w.gone = true; const ss = {}, l = {}; for (let i = 0; i < w.sessionStorage.length; i++) ss[w.sessionStorage.key(i)] = w.sessionStorage.getItem(w.sessionStorage.key(i)); for (let i = 0; i < w.localStorage.length; i++) l[w.localStorage.key(i)] = w.localStorage.getItem(w.localStorage.key(i)); dev.ls = l; for (const c of dev.reg.clients) if (c === w.navigator.serviceWorker) dev.reg.clients.delete(c); w.online = false; assert.deepEqual(w.errs, []); return { ss }; };
return { device, open, close };
}

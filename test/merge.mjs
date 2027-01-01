// 合わせ方の計算と、サーバーを試す。端末は3台、届く順番と回数はでたらめにする
import vm from "node:vm"; import fs from "node:fs"; import path from "node:path"; import assert from "node:assert"; import { spawn, execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url"; import http from "node:http";
const here = path.dirname(fileURLToPath(import.meta.url)), ok = m => console.log("ok  " + m), plain = x => JSON.parse(JSON.stringify(x));
const w = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(here, "../src/merge.js"), "utf8"), w); const M = w.window.MERGE;
let seed = +process.env.SEED || 20261231; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
const D = ["aaaaaa", "bbbbbb", "cccccc"], T = Date.UTC(2027, 0, 5), rowsOf = (m, id) => [...m].filter(([k]) => k.startsWith(id + "|")).map(([k, [t, v]]) => [k.slice(id.length + 1), t, v]);
const put = (m, k, t, v) => { const o = m.get(k); if (!o || t > o[0]) m.set(k, [t, v]); }, view = (m, id) => plain(M.fold(id, rowsOf(m, id)).doc);

// 1 前の版の記録 → 項目 → 記録 で、同じ形に戻る
const V1 = { plan: { done: { "0a": true, "0b": false }, read: { atk: true }, open: { "r05a-a1": true }, examA: "2027-02-21", fixed: true }, drill: { q: { "p-r03h1-1": [3, 1, 2, 20819], "o-5": [1, 1, 0, 20818] } },
  "set-r07a-a1": { ans: "イウア".padEnd(30, "-"), t0: T }, "set-r04h-a2": { ans: "アイウエア".repeat(5), done: true, t0: null, q: { 1: [2, 1, 1, 20800], 25: [2, 0, 2, 20800] }, hist: [{ d: "2026-12-20", s: 10, n: 25, t: 33 }, { d: "2026-12-30", s: 14, n: 25, t: null }] },
  "kj-k1": { a: { 0: "一つ目", 2: "三つ目\n改行" }, k: { "0_0": true, "0_1": false }, open: true }, "b-r05a-1": { memo: "メモ", s1: 30, s2: "", t0: T } };
for (const id in V1) { const m = new Map(); for (const [k, t, v] of M.fromDoc(id, V1[id], D[0])) put(m, k, t, plain(v)); const f = M.fold(id, rowsOf(m, id)); assert(M.same(id, f.doc, V1[id]), id + M.canon(f.doc)); assert.equal(M.absorb(id, V1[id], f.doc, f.aux, () => 0).length, 0); }
ok("前の版の記録を項目に直しても、画面の記録は同じ");

// 2 でたらめな項目を、でたらめな順番と回数で配っても、3台が同じになる。解答は1回も減らない
for (let turn = 0; turn < 60; turn++) {
  const dev = D.map(() => new Map()), log = []; let c = D.map((_, i) => T + i * 36e5 * (rnd(5) - 2)); const made = {};
  for (let n = 0; n < 150; n++) {
    const i = rnd(3), me = dev[i], tick = () => M.stamp(c[i] = Math.max(c[i] + rnd(6e4), ...[0]) + 1, D[i]), t = tick(), q = "o-" + (1 + rnd(4)); let e;
    switch (rnd(6)) {
      case 0: case 1: { const good = rnd(2); e = [`drill|e|${t}`, t, [q, good, 20819]]; (made[q] ||= [0, 0])[0]++; made[q][1] += 1 - good; break; }
      case 2: e = [`plan|l|done.0${"abc"[rnd(3)]}`, t, !!rnd(2)]; break;
      case 3: { const cur = M.fold("set-r07a-a1", rowsOf(me, "set-r07a-a1")).aux?.att || tick(); e = [`set-r07a-a1|c|${cur}|${rnd(30)}`, t, ["アイウエ"[rnd(4)], t]]; break; }
      case 4: { const f = M.fold("set-r07a-a1", rowsOf(me, "set-r07a-a1")); if (!f.aux?.att) continue; e = [`set-r07a-a1|g|${t}`, t, { att: f.aux.att, a: f.doc.ans || "-", ok: "1".repeat(30), d: 20819, h: { d: "2027-01-05", s: 30, n: 30, t: null } }]; break; }
      default: { const x = M.fold("kj-k1", rowsOf(me, "kj-k1")).aux?.txt?.["a.0"], b = x?.b.endsWith(D[i]) ? x.b : tick(), old = me.get(`kj-k1|m|a.0|${b}`)?.[1][1]; e = [`kj-k1|m|a.0|${b}`, t, ["文" + t, { ...old, ...x?.sup }, t]]; }
    }
    put(me, ...e); log.push(e); if (!rnd(4)) { const from = dev[rnd(3)]; for (const [k, [a, v]] of from) if (rnd(3)) put(me, k, a, v); }
    for (const [, [a]] of me) c[i] = Math.max(c[i], M.ms(a));
  }
  for (const m of dev) for (const e of [...log, ...log].sort(() => rnd(3) - 1)) put(m, ...e);
  for (const id of ["plan", "drill", "set-r07a-a1", "kj-k1"]) { const a = M.fold(id, rowsOf(dev[0], id)); for (const m of dev) assert.equal(M.canon(M.fold(id, rowsOf(m, id).reverse())), M.canon(a), id); }
  for (const q in made) assert.deepEqual(view(dev[0], "drill").q[q].slice(0, 2), made[q], q);
  // 見た文の上に書いた文だけが消える。見ていない文は、どれかの欄に必ず残っている
  const ms = rowsOf(dev[0], "kj-k1"), f = M.fold("kj-k1", ms), all = [f.doc?.a?.[0], ...(f.aux?.txt["a.0"].alts || []).map(x => x.text)];
  for (const [k, , v] of ms) { const b = k.split("|")[2]; if (!ms.some(([k2, , y]) => k2 !== k && y[1][b] >= v[2])) assert(all.includes(v[0]), "文が見えない"); }
}
ok("3台の記録を、どの順番で何回合わせても同じ結果になる。解答の回数と、見ていない文は失われない");

// 3 種類ごとの合わせ方
assert(M.fits(["あ".repeat(60000), {}, "x"]) && !M.fits(["あ".repeat(70000)]) && !M.fits([[[[[[[1]]]]]]]) && M.fits(null));
{ const m = new Map(), s = (n, d = 0) => M.stamp(T + n, D[d]), A = s(1), B = s(2, 1), id = "set-r07a-a1", X = "ア".repeat(30);
  put(m, `${id}|c|${A}|0`, s(3), ["ア", s(3)]); put(m, `${id}|c|${B}|0`, s(4, 1), ["ウ", s(4, 1)]); let f = M.fold(id, rowsOf(m, id)); assert.equal(f.doc.ans[0], "ウ"); assert.deepEqual(plain(f.aux.others.map(x => [x.att, x.n])), [[A, 1]]);
  put(m, `${id}|g|${s(9)}`, s(9), { att: A, a: X, ok: "1".repeat(30), d: 20819, h: { d: "2027-01-05", s: 30, n: 30, t: null } }); f = M.fold(id, rowsOf(m, id)); assert(f.doc.done); assert.equal(f.aux.others[0].att, B);
  put(m, `${id}|n|${B}`, s(10, 1), [0, s(10, 1)]); assert.equal(M.fold(id, rowsOf(m, id)).aux, null); put(m, `${id}|c|${B}|1`, s(11, 2), ["イ", s(11, 2)]); f = M.fold(id, rowsOf(m, id)); assert.equal(f.aux.att, B); assert.equal(f.doc.ans.slice(0, 3), "ウイ-"); assert.equal(f.doc.hist.length, 1);
  put(m, `${id}|c|${A}|4`, s(5, 1), ["エ", s(5, 1)]); f = M.fold(id, rowsOf(m, id)); assert(f.aux.others.some(x => x.att === A && x.late)); }
{ const m = new Map(), q = { "o-1": [2, 1, 1, 20800] }; for (const [d, imp] of [[D[0], 0], [D[1], 0]]) for (const [k, t, v] of M.fromDoc("drill", { q }, d, imp)) put(m, k, t, v); assert.deepEqual(view(m, "drill").q["o-1"].slice(0, 2), [4, 2]); for (const [k, t, v] of M.fromDoc("drill", { q }, D[2], 1)) put(m, k, t, v); assert.deepEqual(view(m, "drill").q["o-1"].slice(0, 2), [4, 2], "読み込んだ写しは足さない"); }
for (const bad of [["l|done", "x"], ["l|done.__proto__", true], ["b|__proto__|x", [1, 0, 1, 1]], ["m|__proto__|" + M.stamp(5, D[0]), ["a", {}, M.stamp(5, D[0])]], ["e|" + M.stamp(5, D[0]), "x"], ["g|" + M.stamp(5, D[0]), {}], ["c|x|1", 1], ["z|x", 1], ["l|examA", "<b>"]]) for (const id of ["plan", "drill", "set-r07a-a1", "kj-k1", "b-r05a-1"]) { const f = M.fold(id, [[bad[0], M.stamp(9, D[0]), bad[1]]]); assert(!f.doc || !/<b>/.test(M.canon(f.doc)), bad[0]); }
ok("別々に始めた答案、採点の後に届いた答え、読み込んだ写し、おかしな項目");

// ---- サーバー
const DATA = "/tmp/pwa-sync-data", SITE = "/tmp/pwa-sync-site", PORT = 18475, U = `http://127.0.0.1:${PORT}`, wait = ms => new Promise(r => setTimeout(r, ms));
for (const d of [DATA, SITE]) fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(SITE); fs.mkdirSync(SITE + "/icons"); fs.writeFileSync(SITE + "/index.html", "<p>x"); fs.writeFileSync(SITE + "/.secret", "x");
const args = ["-I", path.join(here, "../server/server.py"), "--data", DATA]; let p;
const up = async () => { p = spawn("python3", [...args, "--site", SITE, "--port", PORT], { stdio: ["ignore", "ignore", "pipe"] }); p.stderr.resume(); for (let i = 0; i < 200; i++) { if (await fetch(U).then(r => r.ok, () => false)) return; await wait(25); } throw new Error("server"); }, down = async (s = "SIGTERM") => { const e = new Promise(r => p.once("exit", r)); p.kill(s); await e; };
const H = { "Content-Type": "application/json", "X-Shienshi-Note": "1" }, post = (b, h = {}, u = "/api/sync") => fetch(U + u, { method: "POST", headers: { ...H, ...h }, body: typeof b === "string" ? b : JSON.stringify(b) }), sync = async (put, since = 0, db = null) => (await post({ v: 1, db, since, put })).json();
const raw = (h, body = '{"v":1,"db":null,"since":0,"put":[]}', method = "POST") => new Promise((r, x) => { const q = http.request({ host: "127.0.0.1", port: PORT, path: "/api/sync", method, headers: { ...H, "Content-Length": Buffer.byteLength(body), ...h } }, s => { s.resume(); r(s); }); q.on("error", x); q.end(body); });
try {
  await up(); const t = n => M.stamp(T + n, D[0]), e1 = ["plan|l|done.0a", t(1), true], e2 = ["plan|l|done.0a", t(2), false];
  let r = await sync([e2]); assert.equal(r.seq, 1); assert.deepEqual(r.put, []); const db = r.db;
  r = await sync([e1], 0); assert.deepEqual(r.put, [e2]); assert.equal(r.seq, 1, "古い方では上書きしない"); r = await sync([e2, e2, e1], 0, db); assert.equal(r.seq, 1, "二重に送っても増えない");
  const txt = ["kj-k1|m|a.0|" + t(3), t(3), ["日本語\"\\\n😀\ud800", {}, t(3)]]; r = await sync([txt], 1, db); r = await sync([], 1, db); assert.deepEqual(r.put, [txt]);
  assert((await sync([], 0, "other")).reset); assert((await sync([], 99, db)).reset); assert((await sync([], 5, null)).reset);
  const many = Array.from({ length: 1900 }, (_, i) => [`drill|e|${t(100 + i)}`, t(100 + i), ["o-1", 1, 20819]]); await sync(many, 0, db); let got = new Map(), s = 0, n = 0; do { r = await sync([], s, db); r.put.forEach(e => got.set(e[0], e)); s = r.seq; n++; } while (r.more); assert.equal(got.size, 1902); assert(n >= 2);
  ok("サーバー：新しい方だけを残し、二重に送っても増えず、多いときは分けて返す");

  for (const b of ["", "{", "[]", "[".repeat(1e5), '{"v":1,"db":null,"since":0,"put":[["plan|l|a","' + t(1) + '",NaN]]}', { v: 2 }, { v: 1, db: null, since: -1, put: [] }, { v: 1, db: null, since: true, put: [] }, ...[["x", t(1), 1], ["plan|l|<b>", t(1), 1], ["plan|l|a\n", t(1), 1], ["plan|l|a", "zz", 1], ["plan|l|a", "zzzzzzzzzaaaaaa", 1], ["plan|l|a", t(1)], ["plan|l|a", t(1), "x".repeat(400001)], ["plan|l|a", t(1), [[[[[[[1]]]]]]]]].map(e => ({ v: 1, db: null, since: 0, put: [e] })), { v: 1, db: null, since: 0, put: Array(2001).fill(e1) }]) { const x = await post(b); assert.equal(x.status, 400, JSON.stringify(b).slice(0, 80)); }
  assert.equal((await raw({ "Content-Length": 3000001 }, "").catch(() => ({ statusCode: 413 }))).statusCode, 413); assert.equal((await sync([], 0, db)).db, db);
  for (const h of [{ "X-Shienshi-Note": "" }, { "Content-Type": "text/plain" }, { "Sec-Fetch-Site": "cross-site" }, { "Sec-Fetch-Site": "same-site" }, { Host: "evil.example" }, { Host: "ts.net.evil.example:8447" }]) assert.equal((await raw(h)).statusCode, 403, JSON.stringify(h)); for (const h of [{ Host: "box.example-net.ts.net:8447" }, { "Sec-Fetch-Site": "same-origin" }, { Host: "localhost:1" }]) assert.equal((await raw(h)).statusCode, 200, JSON.stringify(h));
  const o = await raw({ Origin: "https://evil.example", "Access-Control-Request-Method": "POST" }, "", "OPTIONS"); assert(o.statusCode >= 400 && !o.headers["access-control-allow-origin"]);
  for (const u of ["/.secret", "/icons/", "/api/sync", "/..%2fpwa-sync-data/records.sqlite", "/%2e%2e/pwa-sync-data/records.sqlite", "/%2esecret"]) assert.equal((await fetch(U + u)).status, 404, u); assert.equal((await post({}, {}, "/x")).status, 404);
  const lis = ["tcp", "tcp6"].flatMap(f => fs.existsSync("/proc/net/" + f) ? fs.readFileSync("/proc/net/" + f, "utf8").split("\n") : []).map(l => l.trim().split(/\s+/)).filter(l => l[3] === "0A" && l[1].endsWith(":" + PORT.toString(16).toUpperCase())).map(l => l[1]); assert.deepEqual(lis, ["0100007F:" + PORT.toString(16).toUpperCase()]);
  ok("サーバー：形の違う記録、大きすぎる記録、ほかのサイトからの書き込み、記録のファイルの読み出しを断る。127.0.0.1だけで待つ");

  // 書いている途中で強制終了しても、返事をした分は残り、ファイルは壊れない
  let done = 0; const sure = []; const killer = (async () => { while (done < 12) await wait(3); p.kill("SIGKILL"); })(); const ex = new Promise(r => p.once("exit", r));
  for (let i = 0; i < 400; i++) { const e = [`drill|e|${t(9000 + i)}`, t(9000 + i), ["o-2", 1, 20819]]; try { await sync([e], 0, db); sure.push(e[0]); done++; } catch { break; } } await killer; await ex; await up(); got = new Map(); s = 0; do { r = await sync([], s, db); r.put.forEach(e => got.set(e[0], e)); s = r.seq; } while (r.more); assert(sure.length >= 12 && sure.every(k => got.has(k)));
  assert.equal(fs.statSync(DATA + "/records.sqlite").mode & 0o077, 0); assert.equal(fs.statSync(DATA).mode & 0o077, 0);
  // 世代：次の日の最初の書き込みの前に残る。戻すと、端末は全部を送り直す
  const gen = DATA + "/generations"; let g = fs.readdirSync(gen); assert.equal(g.length, 1); fs.renameSync(`${gen}/${g[0]}`, `${gen}/20260101.sqlite`); const size = got.size; await sync([["plan|l|fixed", t(20000), true]], 0, db); g = fs.readdirSync(gen).sort(); assert.equal(g.length, 2); await down();
  assert.match(execFileSync("python3", [...args, "--restore", `${gen}/${g[1]}`]).toString(), new RegExp(`${size}件`)); await up(); r = await sync([], 5, db); assert(r.reset && r.db !== db); await down();
  for (let i = 1; i <= 40; i++) fs.writeFileSync(`${gen}/202501${String(i).padStart(2, "0")}.sqlite`, ""); for (const f of fs.readdirSync(gen)) if (!/^202501/.test(f)) fs.rmSync(`${gen}/${f}`); await up(); await sync([["plan|l|fixed", t(30000), true]]); assert.equal(fs.readdirSync(gen).filter(f => f.endsWith(".sqlite")).length, 30); await down();
  assert.throws(() => execFileSync("python3", ["-I", args[1], "--data", SITE + "/d", "--site", SITE], { stdio: "pipe" }), /外に置く/);
  ok("サーバー：強制終了しても壊れない。1日1つ、30個まで世代を残し、そこから戻せる");
  console.log("全部通った");
} catch (e) { console.error("FAIL", e); process.exitCode = 1; } finally { p?.kill(); setTimeout(() => process.exit(), 50); }

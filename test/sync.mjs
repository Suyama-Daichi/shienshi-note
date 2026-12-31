// 2台の端末（AndroidとiPhoneの代わり）を、本物のサーバー（server/server.py）につないで試す。前の版（release/のzip）からの更新も通す
import fs from "node:fs"; import path from "node:path"; import assert from "node:assert"; import { spawn, execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url"; import { rig, wait, until, ok, plain, Q, T, go, docs } from "./harness.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = "/tmp/pwa-two", site = ROOT + "/site", data = ROOT + "/data", PORT = 18474, URL0 = `http://127.0.0.1:${PORT}/`, V1 = "shienshi-note-d3113cc045";
fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(ROOT); execFileSync("python3", ["-I", "-m", "zipfile", "-e", path.join(here, `../release/${V1}.zip`), ROOT]);
const v1 = () => { fs.rmSync(site, { recursive: true, force: true }); fs.cpSync(`${ROOT}/${V1}/site`, site, { recursive: true }); }, v2 = () => execFileSync("node", [path.join(here, "../build.mjs")], { env: { ...process.env, OUT: site } });
let srv; process.on("exit", () => srv?.kill()); const up = async (old) => { srv = spawn("python3", old ? ["-I", "-m", "http.server", PORT, "--bind", "127.0.0.1", "--directory", site] : ["-I", path.join(here, "../server/server.py"), "--site", site, "--data", data, "--port", PORT], { stdio: "ignore" }); await until(() => fetch(URL0).then(r => r.ok, () => false), "server"); }, down = async () => { const e = new Promise(r => srv.once("exit", r)); srv.kill(); await e; };
const { device, open, close } = rig(URL0), A = device(), B = device(); B.skew = 2 * 36e5; // Bの時計は2時間進んでいる
const settled = async (...ws) => { for (let i = 0; i < 3; i++) for (const w of ws) { await until(() => !w.SYNC.busy(), "busy", 15000); await w.SYNC.now(); await until(() => !w.SYNC.busy(), "busy", 15000); } }, same = async (a, b) => { assert.deepEqual(plain(await docs(a)), plain(await docs(b))); return plain(await docs(a)); };
const answer = async (w, key, good) => { const q = [...w.PAST, ...w.OWN].find(x => x.id === key); w.sessionStorage.setItem("x", "x"); await w.STORE.ready(); const u = w.STORE.id(); await w.STORE.patch("drill", { $e: { [`drill|e|${u}`]: [key, good ? 1 : 0, 20819] } }); assert(q); }, tap = (w, s) => { const e = Q(w, s); assert(e, s); e.click(); }, type = (w, s, v) => { const e = Q(w, s); e.value = v; e.dispatchEvent(new w.Event("input", { bubbles: true })); };
const fill = (w, list) => { for (const [i, c] of list) tap(w, `.sheet [data-i="${i}"][data-c="${c}"]`); }, cut = (d, w, on) => { d.online = w.online = !on; w.dispatchEvent(new w.Event(on ? "offline" : "online")); };
try {
  // 1 前の版で、2台が別々に使っていた。サーバーも前の配り方
  v1(); await up(true); let a = await open(A, "#set-r07a-a1"), b = await open(B, "#kj-k1");
  await until(() => A.reg.active && B.reg.active, "sw"); fill(a, [[0, "イ"], [1, "ウ"]]); await go(a, "week"); tap(a, "#t0d"); await go(a, "drill"); tap(a, '[data-do=opt][value="5"]'); tap(a, "[data-do=start]"); await wait(60); for (let i = 0; i < 5; i++) { tap(a, ".opt"); tap(a, "[data-do=next]"); }
  type(b, "#kj0", "Bで書いた文"); await go(b, "week"); tap(b, "#t0a"); await wait(1000); const key = Object.keys((await docs(a)).drill.q)[0], a1 = plain(await docs(a)), b1 = plain(await docs(b)); b.eval(`STORE.patch("drill", { q: { "${key}": [2, 2, 0, 20818] } })`); await wait(80); b1.drill = { q: { [key]: [2, 2, 0, 20818] } };
  await down(); v2(); await up(); for (const [d, w] of [[A, a], [B, b]]) { await d.reg.update(); await until(() => !Q(w, "#bar").hidden, "bar"); tap(w, "#barGo"); await until(() => w.reloads === 1, "reload"); }
  close(a, A); close(b, B); B.cut = A.cut = true; a = await open(A, "#log"); b = await open(B, "#log"); await wait(200); assert.deepEqual(plain(await docs(a)), a1); assert.deepEqual(plain(await docs(b)), b1);
  assert.match(Q(a, "#sync").textContent, /未同期 \d+件/); assert.match(T(a), /サーバーにつながらない/); assert.match(T(a), /最後に同期した時刻まだない/);
  ok("前の版から更新しても、2台の記録はそれぞれそのまま。つながらないときは、未同期の件数が出る");

  A.cut = B.cut = false; await settled(a, b); let d = await same(a, b); assert.equal(d.drill.q[key][0], a1.drill.q[key][0] + 2); assert.equal(d.drill.q[key][1], a1.drill.q[key][1] + 2); assert.equal(Object.keys(d.drill.q).length, 5); assert.equal(d["set-r07a-a1"].ans.slice(0, 3), "イウ-"); assert(d.plan.done["0a"] && d.plan.done["0d"]); assert.equal(d["kj-k1"].a[0], "Bで書いた文");
  assert.match(Q(a, "#sync").textContent, /^同期 \d+:\d\d$/); assert.match(T(a), /ほかの端末との同期済んでいる/); assert.match(T(a), /まだ送っていない記録0件/);
  ok("初めて合わせると、2台の記録が足し合わさる。同じ問題は回数が足される。最後に同期した時刻が出る");

  // 2 途中の答案を、もう一方で続ける。画面を開いたままでも変わる
  await go(b, "set-r07a-a1"); assert.equal(Q(b, "#cnt").textContent, "2 / 30問"); fill(b, [[2, "ア"]]); await wait(700); await settled(b); await go(a, "set-r07a-a1"); await settled(a); assert.equal(Q(a, "#cnt").textContent, "3 / 30問"); assert(!/別の答案/.test(T(a)));
  ok("途中の答案を、もう一方の端末で続けられる");

  // 3 両方オフラインで使う。同じ問題、同じ文、別々に始めた過去問
  cut(A, a, true); cut(B, b, true); assert.match(Q(a, "#sync").textContent, /未同期/); const n0 = d.drill.q[key][0];
  for (let i = 0; i < 3; i++) await answer(a, key, true); for (let i = 0; i < 2; i++) await answer(b, key, false); await go(a, "kj-k1"); await go(b, "kj-k1"); type(a, "#kj0", "Aで直した文"); type(b, "#kj0", "Bで書いた文に、続きを足した"); type(a, "#kj1", "Aだけ"); type(b, "#kj2", "Bだけ");
  for (const [w, c] of [[a, "ア"], [b, "イ"]]) { await go(w, "set-r04h-a2"); fill(w, Array.from({ length: 25 }, (_, i) => [i, c])); tap(w, "[data-do=grade]"); await go(w, "set-r04h-a1"); fill(w, [[0, c], [1, c]]); } await wait(1100);
  const an = plain(await docs(a))["set-r04h-a2"].hist[0].s, bn = plain(await docs(b))["set-r04h-a2"].hist[0].s; close(a, A); a = await open(A, "#week"); assert.equal(plain(await docs(a))["kj-k1"].a[0], "Aで直した文"); // オフラインのまま開き直す
  cut(A, a, false); cut(B, b, false); await settled(a, b); d = await same(a, b); assert.equal(d.drill.q[key][0], n0 + 5); assert.deepEqual(d["set-r04h-a2"].hist.map(h => h.s), [an, bn]); assert.equal(d["set-r04h-a2"].q[1][0], 2); assert.deepEqual([d["kj-k1"].a[1], d["kj-k1"].a[2]], ["Aだけ", "Bだけ"]);
  ok("両方オフラインで解いた分が、全部足し合わさる。同じ過去問を両方で採点しても、2回分残る");

  for (const w of [a, b]) { await go(w, "kj-k1"); assert.equal(Q(w, "#kj0").value, "Bで書いた文に、続きを足した"); assert.match(T(w), /別の端末で書いた文Aで直した文/); } tap(a, "[data-do=altadd]"); await wait(300); assert(!/別の端末で書いた文/.test(T(a))); await settled(a, b); assert.equal(Q(b, "#kj0").value, "Bで書いた文に、続きを足した\nAで直した文"); assert(!/別の端末で書いた文/.test(T(b))); type(b, "#kj0", "まとめた"); await wait(1100); await settled(b, a); assert.equal(Q(a, "#kj0").value, "まとめた"); assert(!/別の端末で書いた文/.test(T(a)));
  for (const w of [a, b]) { await go(w, "set-r04h-a1"); assert.match(T(w), /別に始めた、途中の答案がある（2 \/ 30問）/); assert.equal(Q(w, "#cnt").textContent, "2 / 30問"); } const c0 = plain(await docs(a))["set-r04h-a1"].ans[0]; tap(a, "[data-do=sheet]"); await wait(300); assert.notEqual(plain(await docs(a))["set-r04h-a1"].ans[0], c0); await settled(a, b); await same(a, b); tap(b, "[data-do=nosheet]"); await wait(300); await settled(b, a); assert(!/別の答案/.test(T(a)) && !/別の答案/.test(T(b)));
  ok("同じ欄に別々に書いた文は両方残り、足すか捨てるかを選べる。別々に始めた答案も選べる");

  // 4 書いている途中に、ほかの端末の文が届いても、入力欄は変わらず、どちらも残る
  await go(a, "b-r05a-1"); await go(b, "b-r05a-1"); Q(a, "#memo").focus(); type(a, "#memo", "Aのメ"); type(b, "#memo", "Bのメモ"); await wait(1100); await settled(b, a); assert.equal(Q(a, "#memo").value, "Aのメ"); type(a, "#memo", "Aのメモ"); await wait(1100); await settled(a, b); Q(a, "#memo").blur(); await go(a, "week"); await go(a, "b-r05a-1"); for (const w of [a, b]) assert(/Aのメモ/.test(T(w) + Q(w, "#memo").value) && /Bのメモ/.test(T(w) + Q(w, "#memo").value)); tap(a, "[data-do=altno]"); await wait(300); await settled(a, b); assert(!/別の端末/.test(T(b)));
  // 記述を書き直す（全部空にする）と、もう一方も空になる
  await go(a, "kj-k1"); tap(a, "[data-do=kjo]"); await wait(60); tap(a, "#k0_0"); await wait(60); await settled(a, b); await go(b, "kj-k1"); assert(Q(b, "#k0_0").checked); tap(b, "[data-do=kjr]"); await wait(200); await settled(b, a); d = await same(a, b); assert.deepEqual(Object.values(d["kj-k1"].a), ["", "", ""]); assert.equal(d["kj-k1"].open, false); assert(!/別の端末/.test(T(a)));
  // チェックを外す、もう一度解く、時計
  await go(b, "week"); await go(a, "week"); tap(b, "#t0a"); await wait(60); await settled(b, a); assert.equal((await same(a, b)).plan.done["0a"], false); assert(!Q(a, "#t0a").checked);
  await go(a, "set-r04h-a2"); tap(a, "[data-do=redo]"); await wait(60); tap(a, "[data-do=clock]"); await wait(60); fill(a, [[3, "エ"]]); await wait(700); await settled(a, b); d = await same(a, b); assert.equal(d["set-r04h-a2"].done, false); assert.equal(d["set-r04h-a2"].ans, "---エ".padEnd(25, "-")); assert(d["set-r04h-a2"].t0 > 0); assert.equal(d["set-r04h-a2"].hist.length, 2);
  ok("入力中の文、書き直し、チェックを外す、もう一度解く、時計も合う。時計が2時間ずれていても崩れない");

  // 5 返事が届かず、同じ記録を二重に送る。サーバーが止まる。サーバーの記録がなくなる
  await answer(a, key, true); let n = plain(await docs(a)).drill.q[key][0]; A.lose = 1; await a.SYNC.now(); assert.match(a.SYNC.state().why, /net/); await settled(a, b); assert.equal((await same(a, b)).drill.q[key][0], n);
  await down(); await answer(a, key, true); await a.SYNC.now(); assert.equal(a.SYNC.state().why, "net"); await go(a, "log"); assert.match(T(a), /サーバーにつながらない/); assert.equal(Q(a, "#save").textContent, "保存済み"); await go(a, "week"); tap(a, "#t0b"); await wait(80); assert(plain(await docs(a)).plan.done["0b"]);
  fs.renameSync(data, data + "-lost"); await up(); await settled(a, b); d = await same(a, b); assert.equal(d.drill.q[key][0], n + 1); assert(d.plan.done["0b"]); const C = device(); let c = await open(C, "#week"); await settled(c); await same(a, c); close(c, C);
  ok("二重に送っても増えない。サーバーが止まっても使え、サーバーの記録がなくなっても端末から戻る。3台目にも同じ記録が入る");

  // 6 ファイルの読み込みと、元に戻す。もう一方がまだ送っていない解答は消えない
  await go(a, "log"); const save = async w => { w.saved = ""; tap(w, "[data-do=exp]"); await until(() => w.saved, "exp"); return new Promise(r => { const f = new w.FileReader(); f.onload = () => r(f.result); f.readAsText(w.blob); }); }, load = async (w, s) => { const i = Q(w, "#impf"); Object.defineProperty(i, "files", { value: [{ size: s.length, text: async () => s }], configurable: true }); i.dispatchEvent(new w.Event("change", { bubbles: true })); await wait(100); };
  const file = await save(a), src = plain(await docs(a)); assert(!/127\.0\.0\.1|ts\.net/.test(file)); await answer(a, "o-1", true); await answer(a, "o-1", true); await settled(a, b); cut(B, b, true); await answer(b, "o-2", false); await go(a, "log"); await load(a, file); assert.match(T(a), /同期しているほかの端末の記録も/); tap(a, "[data-do=imp]"); await until(() => /入れ替えた/.test(T(a)), "imp"); assert.deepEqual(plain(await docs(a)), src); cut(B, b, false); await settled(a, b); d = await same(a, b); assert.equal(d.drill.q["o-1"]?.[0] || 0, src.drill.q["o-1"]?.[0] || 0); // 前の段で出題が偶然o-1を選ぶことがある
  assert.equal(d.drill.q["o-2"][0], (src.drill.q["o-2"]?.[0] || 0) + 1);
  await answer(b, "o-3", true); await settled(b, a); await go(a, "log"); tap(a, "[data-do=undo]"); await until(() => /戻した/.test(T(a)), "undo"); await settled(a, b); d = await same(a, b); assert.equal(d.drill.q["o-1"][0], (src.drill.q["o-1"]?.[0] || 0) + 2); assert(d.drill.q["o-2"] && d.drill.q["o-3"]);
  const before = d.drill.q[key][0]; await go(b, "log"); const f2 = await save(b); await load(b, f2); tap(b, "[data-do=imp]"); await until(() => /入れ替えた/.test(T(b)), "imp2"); await settled(b, a); assert.equal((await same(a, b)).drill.q[key][0], before, "同じ記録を読み込んでも二重に数えない");
  ok("読み込みと「元に戻す」が2台に伝わる。その間に解いた分は消えず、同じ記録を二重に数えない");

  // 7 service workerは同期の通信に触らず、控えにも残さない
  let hit = 0; for (const m of ["GET", "POST"]) A.reg.active.h.fetch({ request: new Request(URL0 + "api/sync", { method: m, ...m === "POST" && { body: "{}" } }), respondWith: () => hit++ }); assert.equal(hit, 0); for (const m of A.caches0.values()) for (const u of m.keys()) assert(!/api/.test(u), u); assert(a.calls.length > 5 && a.calls.every(u => u === URL0 + "api/sync"));
  ok("service workerは同期の通信を控えない。通信の相手は同じ住所だけ");

  // 8 同じ端末の二つの画面
  const a2 = await open(A, "#week"); await answer(a, key, true); await answer(a2, key, true); await Promise.all([a.SYNC.now(), a2.SYNC.now()]); await settled(a, a2, b); assert.equal((await same(a, b)).drill.q[key][0], before + 2); close(a2, A);

  // 9 前の版に戻して使い、また新しい版にする
  d = plain(await docs(a)); close(a, A); v1(); A.reg.src = null; await A.reg.update(); await A.reg.activate(); a = await open(A, "#week"); assert(!a.SYNC, "前の版"); assert.deepEqual(plain(await docs(a)), d); tap(a, "#t0c"); a.eval(`STORE.patch("drill", { q: { "${key}": ${JSON.stringify([d.drill.q[key][0] + 2, d.drill.q[key][1] + 1, 1, 20820])} } })`); await go(a, "set-r05h-a2"); fill(a, [[0, "ア"]]); await go(a, "kj-k2"); type(a, "#kj0", "前の版で書いた"); await wait(1100); d = plain(await docs(a)); close(a, A);
  v2(); await A.reg.update(); await A.reg.activate(); a = await open(A, "#week"); assert(a.SYNC); await a.STORE.ready(); assert.deepEqual(plain(await docs(a)), d); await settled(a, b); assert.deepEqual(await same(a, b), d);
  ok("前の版に戻しても開け、その間に付けた記録も、新しい版に戻したときに合わさる");

  // 10 解答が多くても、待たせない
  await a.STORE.ready(); const t0 = Date.now(), $e = {}; for (let i = 0; i < 3000; i++) $e[`drill|e|${a.STORE.id()}`] = [`o-${1 + i % 80}`, i % 3 ? 1 : 0, 20821]; await a.STORE.patch("drill", { $e }); const t1 = Date.now(); await settled(a, b); const t2 = Date.now(); await same(a, b); await answer(a, key, true); const t3 = Date.now(); assert(t3 - t2 < 1500); console.log(`  3000件の保存 ${t1 - t0}ms、2台の同期 ${t2 - t1}ms`);
  close(a, A); close(b, B); const kb = fs.statSync(data + "/records.sqlite").size / 1024; assert(kb < 3000); console.log(`  サーバーの記録 ${kb.toFixed(0)}KB`);
  ok("3000回分の解答があっても合わせられる"); console.log("全部通った");
} catch (e) { console.error("FAIL", e); process.exitCode = 1; } finally { srv?.kill(); setTimeout(() => process.exit(), 50); }

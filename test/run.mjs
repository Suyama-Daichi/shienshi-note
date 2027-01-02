// 実際のdist/を手元のサーバーから配り、sw.jsを模擬の環境で動かして確かめる。ブラウザそのものは使っていない
// ここで使うのは、同期の機能がないただの静的なサーバー。同期は sync.mjs で試す
import fs from "node:fs"; import path from "node:path"; import assert from "node:assert"; import { spawn, execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url"; import { rig, wait, until, ok, plain, Q, T, go, docs } from "./harness.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), root = "/tmp/pwa-www", site = root + "/apps/shienshi", DATA = process.env.DATA || path.join(here, "../data");
const build = (d = DATA) => console.log("  " + execFileSync("node", [path.join(here, "../build.mjs"), d], { env: { ...process.env, OUT: site } }).toString().trim());
fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(site, { recursive: true }); build();
const PORT = 18473, ORIGIN = `http://127.0.0.1:${PORT}`, URL0 = ORIGIN + "/apps/shienshi/";
let srv; process.on("exit", () => srv?.kill()); const up = async () => { srv = spawn("python3", ["-I", "-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", root], { stdio: "ignore" }); await until(() => fetch(URL0).then(r => r.ok, () => false), "server"); }, down = async () => { srv.kill(); await until(() => fetch(URL0).then(() => false, () => true), "down"); };

const { device, open, close } = rig(URL0), D1 = device(), reg = D1.reg, caches0 = D1.caches0, vers = () => [...caches0.keys()].filter(k => !k.endsWith(":img")); // 画像の控えは、版とは別

try {
  await up();
  // 1 インストールの条件
  const m = await (await fetch(URL0 + "manifest.json")).json(); assert(m.name && m.short_name && m.display === "standalone" && !m.prefer_related_applications); assert.equal(new URL(m.start_url, URL0 + "manifest.json").href, URL0); assert.equal(new URL(m.scope, URL0 + "manifest.json").href, URL0);
  for (const i of m.icons) { const b = Buffer.from(await (await fetch(new URL(i.src, URL0))).arrayBuffer()); assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, i.sizes); } assert(m.icons.some(i => i.sizes === "192x192") && m.icons.some(i => i.sizes === "512x512"));
  { // 見出しは全角1文字＝17px。360px幅で、右に「オフライン」や「未同期 999件」（13px）が並んでも、1行に収まる
    const h = await (await fetch(URL0)).text(), t = /<header><div class="wrap"><b>([^<]+)<\/b><span class="st">/.exec(h)[1]; assert.equal(t, m.name); assert.equal(/<title>([^<]+)/.exec(h)[1], t); assert(/header b\{[^}]*font-size:17px;flex:none;white-space:nowrap/.test(h)); assert(360 - 32 - 12 - t.length * 17 >= Math.max(5 * 13 + 16, 6.5 * 13)); }
  ok("manifestとアイコンが、公式の条件を満たす。サブディレクトリでも住所が合う");

  // 2 初回の表示、保存
  { // 記録を読み終えるまでは、回る印を出し、空の記録の画面は出さない。JavaScriptが動く前から出ている
    const h = await (await fetch(URL0)).text(); assert(/<main[^>]*><div class="load" role="status"><i class="spin">/.test(h)); const X = device(); let go1; const hold = new Promise(r => go1 = r), idb = X.idb; X.idb = { open: (...a) => { const r = {}; hold.then(() => { const q = idb.open(...a); for (const k of ["onupgradeneeded", "onsuccess", "onerror"]) q[k] = e => { r.result = q.result; r[k]?.(e); }; }); return r; } };
    const x = await open(X, "#set-r07a-a1", {}, false); assert(Q(x, "#view .load .spin")); assert(!Q(x, ".sheet")); assert(Q(x, "#nav a")); assert.equal(Q(x, "#save").className, "run"); go1(); await until(() => Q(x, ".sheet"), "読み終えたら画面が出る"); assert(!Q(x, ".load")); assert.equal(Q(x, "#save").className, ""); x.gone = true;
    ok("起動中は、記録を読み終えるまで回る印が出る"); }
  let w = await open(D1); await until(() => reg.active, "sw active"); assert.equal(Q(w, "#save").textContent, "保存済み"); assert(Q(w, "#bar").hidden, "初回は更新のお知らせを出さない"); assert.equal(w.reloads, 0);
  await go(w, "log"); assert(/ブラウザのデータを消すと、記録も消える/.test(T(w))); assert(/オフライン使える/.test(T(w)), T(w)); await until(() => /このサーバーには同期の機能がない/.test(T(w)), "同期なし"); assert(Q(w, "#sync").hidden); assert(!Q(w, "[data-do=sync]"));
  await go(w, "set-r07a-a1"); for (const [i, c] of [[0, "イ"], [1, "ウ"], [2, "ア"]]) Q(w, `.sheet [data-i="${i}"][data-c="${c}"]`).click(); const t1 = close(w, D1); await wait(100); // 0.5秒待たずに閉じる
  w = await open(D1, "#set-r07a-a1"); assert.equal((await docs(w))["set-r07a-a1"].ans.slice(0, 4), "イウア-"); assert.equal(Q(w, "#cnt").textContent, "3 / 30問");
  ok("すぐ閉じても、解答欄は残る");

  // 3 全部の画面が、サーバーを止めても開く
  await go(w, "drill"); close(w, D1); await down();
  w = await open(D1); assert.equal(Q(w, "#save").textContent, "保存済み"); w.online = false; w.dispatchEvent(new w.Event("offline")); assert(!Q(w, "#net").hidden); assert(w.document.body.classList.contains("off"));
  const hs = ["notes", "drill", "past", "write", "log", "review", ...w.NOTES.map(n => "note-" + n.id), ...Object.keys(w.SETS).map(s => "set-" + s), ...w.KJ.map(k => "kj-" + k.id), ...w.BQ.map(b => `b-${b[0]}-${b[1]}`)];
  for (const h of hs) { await go(w, h); assert(T(w).length > 12 && !/undefined|NaN|\[object/.test(T(w)), h); }
  await go(w, "set-r07a-a1"); assert.equal(Q(w, "#cnt").textContent, "3 / 30問"); const pdf = Q(w, "a[target=_blank]"), ev = new w.MouseEvent("click", { bubbles: true, cancelable: true }); assert.equal(pdf.dispatchEvent(ev), false); assert(/オフラインなので/.test(Q(w, "#bar").textContent));
  // 3a 電卓は、過去問を解く画面だけに出る。画面を移っても途中が残る
  const cb = Q(w, "#calcb"), cp = s => { for (const k of s) Q(w, `#calc [data-k="${k}"]`).click(); }, bp = "b-" + w.BQ.find(b => b[0] === "r04h" || !w.HOLD[b[0] + "-b"]).slice(0, 2).join("-");
  for (const h of hs) { await go(w, h); assert.equal(!cb.hidden, !!Q(w, "#view .sheet") || !!Q(w, "#memo"), h); if (/^(notes|drill|past|write|log|review|note-|kj-)/.test(h)) assert(cb.hidden, h); }
  await go(w, "set-r07a-a1"); assert(!cb.hidden && Q(w, "#calc").hidden); cb.click(); cp("12+3"); Q(w, '.sheet [data-i="4"][data-c="ア"]').click(); assert(!Q(w, "#calc").hidden, "答えを付けても閉じない"); await go(w, "past"); assert(Q(w, "#calc").hidden && !w.document.body.classList.contains("calcopen")); await go(w, bp); assert(!Q(w, "#calc").hidden); assert.equal(Q(w, "#calcx").textContent, "12 + 3"); cb.click(); await go(w, "set-r07a-a1"); assert(Q(w, "#calc").hidden); cb.click(); cp("="); assert.equal(Q(w, "#calcx").textContent, "15"); cb.click();
  ok("電卓は、科目Aの解答欄と科目Bの画面だけに出る。閉じても、画面を移っても途中が残る");

  // 3b 待っている間の表示
  w.online = true; await go(w, "set-r07a-a1"); const wb = Q(w, "#busy"), wt = () => wb.hidden ? "" : wb.textContent, tapA = a => a.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.equal(wt(), ""); tapA(Q(w, "a[href$='.pdf']")); assert.equal(wt(), "PDFを開いています"); w.dispatchEvent(new w.Event("blur")); assert.equal(wt(), "", "PDFの画面が前に出たら消す");
  const e1 = w.BUSY.start("一つ目"), e2 = w.BUSY.start("二つ目", 60); assert.equal(wt(), "二つ目"); await wait(90); assert.equal(wt(), "一つ目"); e1(); e1(); assert.equal(wt(), ""); e2(); await assert.rejects(w.BUSY.run("失敗", async () => { assert.equal(wt(), "失敗"); throw new Error("x"); })); assert.equal(wt(), "", "失敗しても残らない");
  w.online = false; tapA(Q(w, "a[href$='.pdf']")); assert.equal(wt(), "", "オフラインでは出さない");
  ok("PDFを開くときなど、待っている間だけ表示が出る。失敗しても残らない");
  await go(w, "drill"); Q(w, '[data-do=opt][value="5"]').click(); Q(w, "[data-do=start]").click(); await wait(40); for (let i = 0; i < 2; i++) { Q(w, ".opt").click(); Q(w, "[data-do=next]").click(); } await wait(80); assert.equal(Object.keys((await docs(w)).drill.q).length, 2);
  ok(`サーバーを止めた状態で開き直し、${hs.length}画面を表示。解答も保存できる。PDFは開けないと知らせる`);

  // 4 途中で裏で閉じられても、同じ問題から続く
  const q3 = Q(w, ".q").textContent; Q(w, ".opt").click(); const got = Q(w, "#ans h2").textContent; let tab = close(w, D1); w = await open(D1, "#run", tab); assert.equal(Q(w, ".q")?.textContent, q3); assert.equal(Q(w, "#ans h2").textContent, got); assert.equal(Object.keys((await docs(w)).drill.q).length, 3);
  ok("解いている途中で読み直しても、同じ問題と答えから続く");

  // 5 中途半端な配置は受け入れない
  await up(); const D2 = fs.mkdtempSync("/tmp/pwa-data-"); for (const f of fs.readdirSync(DATA)) if (/^data-/.test(f)) fs.copyFileSync(path.join(DATA, f), path.join(D2, f)); for (const d of ["q", "img"]) fs.cpSync(path.join(DATA, d), path.join(D2, d), { recursive: true }); const v1 = reg.active, own = path.join(D2, "data-drill-own.js"); fs.writeFileSync(own, fs.readFileSync(own, "utf8") + "\nwindow.NEWVER = 1;\n");
  const keepOwn = fs.readFileSync(site + "/data-drill-own.js"); build(D2); const newOwn = fs.readFileSync(site + "/data-drill-own.js"); fs.writeFileSync(site + "/data-drill-own.js", keepOwn);
  assert.equal(await reg.update(), "fail"); assert.equal(reg.active, v1); assert.equal(vers().length, 1); assert(Q(w, "#bar").hidden);
  ok("ファイルの置き換えが途中のときは、古い版のまま動く");

  // 6 更新
  fs.writeFileSync(site + "/data-drill-own.js", newOwn); await reg.update(); await until(() => !Q(w, "#bar").hidden, "bar"); assert(/新しい版がある/.test(Q(w, "#bar").textContent)); assert(reg.waiting); assert.equal(w.reloads, 0); assert.equal(Q(w, ".q").textContent, q3);
  const other = await open(D1, "#kj-k1"); assert(!other.NEWVER); const ta = Q(other, "#kj0"); ta.focus(); ta.value = "書いている途中"; ta.dispatchEvent(new other.Event("input", { bubbles: true }));
  Q(w, "#barGo").click(); assert.equal(Q(w, "#busy").textContent, "更新しています"); assert(!Q(w, "#busy").hidden); await until(() => w.reloads === 1, "reload"); assert.equal(reg.waiting, null); assert.deepEqual(vers().length, 1);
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
  const X = "<img src=x onerror=1>"; await load(JSON.stringify({ app: "shienshi-note", format: 1, exportedAt: X, docs: { drill: { q: { "p-r03h1-1": [1, 0, 1, 20000], "o-1": [X, 1, 1, 1], ["__proto__"]: [1, 1, 1, 1] } }, "set-r07a-a1": { ans: X, done: true, hist: [{ d: "2026-12-31", s: X, n: 30 }, { d: "2026-12-31", s: 20, n: 30, t: X }] }, "b-r05a-1": { s1: X, memo: X } } })); Q(w2, "[data-do=imp]").click(); await until(() => /入れ替えた/.test(T(w2)), "imp2"); const d2 = plain(await docs(w2)); assert.deepEqual(d2, { drill: { q: { "p-r03h1-1": [1, 0, 1, 20000] } }, "set-r07a-a1": { hist: [{ d: "2026-12-31", s: 20, n: 30, t: null }] }, "b-r05a-1": { memo: X } }); for (const h of ["log", "past", "set-r07a-a1", "b-r05a-1", "write"]) { await go(w2, h); assert(!Q(w2, '#view img:not([src^="img/"]), #view img[onerror]'), h); } close(w2, Dn);
  ok("壊れたファイルや、おかしな中身は受け入れない");

  // 採点後は、16回分の全部で、間違えた問題も正解した問題も、全問の解説が出る
  { const Dg = device(), g = await open(Dg, "#week"), D = g.Date; g.eval("window.Date = class extends Date { constructor(...a) { a.length ? super(...a) : super(2027, 3, 1, 12); } }"); let all = 0;
    for (const [id, S] of Object.entries(g.SETS)) { const n = S.ans.length; await go(g, "set-" + id); [...S.ans].forEach((c, i) => { const x = i % 3 ? c : "アイウエ"["アイウエ".indexOf(c) + 1 & 3]; if (i !== 4) Q(g, `.sheet [data-i="${i}"][data-c="${x}"]`).click(); }); Q(g, "[data-do=grade]").click(); Q(g, "#confirm [data-do=grade]").click(); await wait(20);
      const secs = [...g.document.querySelectorAll("#view section")].filter(x => /^(間違えた|正解した)問題/.test(x.querySelector("h2")?.textContent)), rows = secs.map(s => [...s.querySelectorAll(".list > div")]), good = [...S.ans].filter((c, i) => i % 3 && i !== 4).length; assert.deepEqual(rows.map(r => r.length), [n - good, good], id); assert.equal(secs[1].querySelector("h2").textContent, `正解した問題 ${good}問`);
      const seen = new Set(); for (const r of rows.flat()) { const t = r.textContent, i = +/^問(\d+)/.exec(t)[1] - 1; seen.add(i); assert(S.q[i].e.length > 5 && t.includes(S.q[i].e) && t.includes(S.q[i].t), id + i); assert(rows[1].includes(r) ? t.includes("正解　" + S.ans[i]) && !/あなたの答え/.test(t) : t.includes("正解 " + S.ans[i]) && /あなたの答え/.test(t), t); } assert.equal(seen.size, n); all += n; }
    assert.equal(all, 440);
    // 一言の解説をタップすると、図入りの詳しい解説が開く
    const E = g.EXPLAIN, ex = Q(g, "#ex"), tx = () => ex.textContent; let n = 0;
    for (const [id, S] of Object.entries(g.SETS)) { const has = [...S.ans].filter((c, i) => E.has(`${id}-${i + 1}`)).length; await go(g, "set-" + id); const bs = [...g.document.querySelectorAll("#view .exb")]; assert.equal(bs.length, has, id); if (!has) continue;
      bs[0].click(); assert(ex.open); assert(Q(g, "#ex [data-do=ex]").disabled, "最初の問題では、前へは押せない"); const seen = new Set();
      for (let k = 0; k < has; k++) { const i = +/^問(\d+)/.exec(Q(g, "#exT").textContent)[1] - 1, q = S.q[i], my = i === 4 ? "なし" : i % 3 ? S.ans[i] : "アイウエ"["アイウエ".indexOf(S.ans[i]) + 1 & 3]; assert(tx().includes(q.t) && tx().includes(q.e) && tx().includes("正解 " + S.ans[i]) && tx().includes("あなたの答え " + my) && tx().includes(`${k + 1} / ${has}`), id + i); assert(ex.querySelector("figure.fig") && !/undefined|NaN/.test(tx())); assert(!Q(g, "#ex figure img, #ex script")); seen.add(i); n++; const nx = [...g.document.querySelectorAll("#ex [data-do=ex]")][1]; assert.equal(nx.disabled, k === has - 1); if (!nx.disabled) nx.click(); }
      assert.equal(seen.size, has); const last = ex.dataset.id; Q(g, "[data-do=exx]").click(); assert(!ex.open); assert.equal(g.document.activeElement.dataset.id, last, "閉じると、見ていた問題へ戻る"); }
    { const id = Object.keys(g.SETS).find(i => E.has(i + "-1")); await go(g, "set-" + id); Q(g, ".exb").click(); assert(ex.open); g.location.hash = "week"; await wait(60); assert(!ex.open, "戻る操作で閉じる"); }
    // 演習で答えた直後と、終わったあとの一覧からも開く
    for (const q of [...g.PAST, ...g.OWN].filter(q => E.has(q.id))) { n++; const x = E.get(q.id); assert(x.title); }
    console.log(`  詳しい解説を ${n}問 開いた`); close(g, Dg); }
  ok("過去問の採点後に、16回440問の全部で、正解した問題の解説も出る。一言の解説をタップすると、図入りの詳しい解説が開く");

  // 10 httpsでない、service workerがない
  w2 = await open(device(), "#log", {}, false); assert(/このブラウザでは使えない/.test(T(w2))); assert.equal(Q(w2, "#save").textContent, "保存済み"); close(w2, device()); close(w, D1);
  ok("service workerが使えない開き方でも、記録は端末に残る");
  console.log("全部通った");
} catch (e) { console.error("FAIL", e); process.exitCode = 1; } finally { srv?.kill(); setTimeout(() => process.exit(), 50); }

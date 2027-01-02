// ホーム画面への追加、オフライン、更新、記録の書き出しと読み込み
window.PWA = (() => {
  "use strict";
  const VERSION = document.querySelector('meta[name="version"]')?.content || "", $ = s => document.querySelector(s);
  const barEl = $("#bar"), netEl = $("#net"), KEY = "shienshi-note:", ls = { get: k => { try { return localStorage.getItem(KEY + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(KEY + k, v); } catch {} } };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const S = { app: null, sw: "wait", kept: null, prompt: null, load: null, msg: "", before: false, asked: false };
  let reg = null, seen = 0;

  // ---- 画面の上のお知らせ
  function bar(text, label, fn) {
    barEl.replaceChildren(); barEl.hidden = !text; if (!text) return;
    const p = document.createElement("span"); p.textContent = text; barEl.append(p);
    const row = document.createElement("div"); row.className = "row"; barEl.append(row);
    if (label) { const b = document.createElement("button"); b.className = "btn main"; b.id = "barGo"; b.textContent = label; b.onclick = fn; row.append(b); }
    const x = document.createElement("button"); x.className = "btn"; x.textContent = label ? "あとで" : "閉じる"; x.onclick = () => bar(); row.append(x);
  }

  // ---- 更新。本人が押したときだけ入れ替える。押したら、記録を書き終えてから読み直す
  const offer = () => bar("新しい版がある。解いている途中の答えと入力は残る。", "更新する", update);
  async function leave(go) {
    const b = $("#barGo"), end = BUSY.start("更新しています", 20000); if (b) b.disabled = true; // 読み直すと、画面ごと新しくなる
    if (!await S.app.flush()) { end(); bar("記録を保存できていないので、更新していない。少し待って、もう一度押す。", "更新する", () => leave(go)); return; }
    S.app.stash(); go();
  }
  const update = () => leave(() => { const w = reg?.waiting; if (!w) { location.reload(); return; } S.asked = true; w.postMessage("SKIP_WAITING"); });
  async function register() {
    if (!("serviceWorker" in navigator)) { S.sw = window.isSecureContext === false ? "http" : "none"; S.app.refresh(); return; }
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (S.asked) { S.asked = false; location.reload(); }
      else if (had) bar("別の画面で新しい版に替わった。この画面も読み直すとそろう。", "読み直す", () => leave(() => location.reload()));
    });
    const watch = w => w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(); });
    try {
      reg = await navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }); seen = Date.now();
      if (reg.waiting && navigator.serviceWorker.controller) offer();
      watch(reg.installing); reg.addEventListener("updatefound", () => watch(reg.installing));
      navigator.serviceWorker.ready.then(() => { S.sw = "ok"; S.app.refresh(); setTimeout(pics, 2000); });
    } catch { S.sw = navigator.serviceWorker.controller ? "ok" : "ng"; S.app.refresh(); }
  }
  addEventListener("visibilitychange", () => { if (!document.hidden && reg && Date.now() - seen > 30 * 6e4) { seen = Date.now(); reg.update().catch(() => {}); } });

  // ---- 問題の図と科目Bのページ。控えに無いものを、使っている間に1枚ずつ取っておく（取るのも置くのも sw.js の仕事）。隠れたり、つながらなくなったりしたら止まり、次に開いたときに続ける
  let pulling = false;
  async function pics() {
    if (pulling || !navigator.serviceWorker?.controller || !window.caches || document.hidden || navigator.onLine === false) return; pulling = true;
    try {
      const all = QTEXT.files(), c = await caches.open(KEY + new URL("./", location.href).pathname + ":img"), got = new Set((await c.keys()).map(r => r.url)), miss = all.filter(f => !got.has(new URL(f, location.href).href)); let bad = 0;
      S.pics = [all.length - miss.length, all.length]; S.app.refresh();
      if (!navigator.connection?.saveData) for (const f of miss) { if (document.hidden || navigator.onLine === false || bad > 2) break; try { const r = await fetch(f); if (!r.ok) throw 0; await r.arrayBuffer(); if (++S.pics[0] % 20 === 0) S.app.refresh(); } catch { bad++; } }
    } catch {} pulling = false; S.app.refresh();
  }
  addEventListener("online", pics); addEventListener("visibilitychange", pics);

  // ---- オフライン
  const net = () => { const off = navigator.onLine === false; netEl.hidden = !off; document.body.classList.toggle("off", off); };
  addEventListener("online", net); addEventListener("offline", net); net();
  document.addEventListener("click", ev => { const a = ev.target.closest?.('a[target="_blank"]'); if (a && navigator.onLine === false) { ev.preventDefault(); bar("オフラインなので、PDFや外部の資料は開けない。ネットにつながってから開く。"); } });
  // PDFや外部の資料は、開くまで間がある。その画面が前に出るか、4秒たつまで表示する
  let opening = () => {}; const opened = () => opening();
  document.addEventListener("click", ev => { const a = ev.target.closest?.('a[target="_blank"]'); if (!a || ev.defaultPrevented) return; opening(); opening = BUSY.start(/\.pdf$/.test(a.href) ? "PDFを開いています" : "資料を開いています", 4000); });
  addEventListener("visibilitychange", opened); addEventListener("pagehide", opened); addEventListener("blur", opened);

  // ---- ホーム画面に追加
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); S.prompt = e; S.app?.refresh(); });
  addEventListener("appinstalled", () => { S.prompt = null; keep(true); });
  const standalone = () => matchMedia("(display-mode: standalone)").matches === true || navigator.standalone === true;
  async function keep(ask) { try { S.kept = await navigator.storage?.persisted?.() || (ask && await navigator.storage?.persist?.()) || false; } catch { S.kept = false; } S.app?.refresh(); }

  // ---- 書き出しと読み込み
  const pad = n => String(n).padStart(2, "0"), stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const when = t => { const d = new Date(t); return isNaN(d) ? "不明" : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${pad(d.getMinutes())}`; };
  const obj = x => x && typeof x === "object" && !Array.isArray(x);
  const clean = MERGE.clean;
  const cleanAll = docs => { const r = {}; for (const id of Object.keys(docs)) { const c = clean(id, docs[id]); if (c) r[id] = c; } return r; };
  const sum = docs => { let n = 0, h = 0, w = 0; for (const id in docs) { for (const k in docs[id].q || {}) n += docs[id].q[k][0]; h += (docs[id].hist || []).length; if (/^(kj|b)-/.test(id)) w++; } return `解答 ${n}回、過去問の採点 ${h}回、記述 ${w}件`; };
  // ents: 同期のための項目。これがあれば、別の端末で読み込んでも、同じ解答を二重に数えない
  const pack = ({ docs, ents }) => JSON.stringify({ app: "shienshi-note", format: 1, exportedAt: new Date().toISOString(), version: VERSION, docs, ents });
  function unpack(s) {
    let j; try { j = JSON.parse(s); } catch { throw new Error("ファイルを読めない。書き出したファイルを、そのまま選ぶ。"); }
    if (j?.app !== "shienshi-note" || !obj(j.docs)) throw new Error("このアプリが書き出したファイルではない。");
    if (j.format !== 1) throw new Error("新しい版で書き出したファイル。先にアプリを更新する。");
    const docs = cleanAll(j.docs); if (!Object.keys(docs).length) throw new Error("記録が入っていない。");
    return { at: j.exportedAt, docs, ents: obj(j.ents) ? j.ents : null };
  }
  const say = m => { S.msg = m; S.app.refresh(); };
  const ACT = {
    exp: () => BUSY.run("書き出しています", async () => {
      if (!await S.app.flush()) return say("まだ保存できていない記録がある。少し待って、もう一度押す。");
      const d = await STORE.dump(), docs = d.docs, a = document.createElement("a"), u = URL.createObjectURL(new Blob([pack(d)], { type: "application/json" }));
      a.href = u; a.download = `shienshi-kiroku-${stamp()}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4);
      ls.set("exp", String(Date.now())); keep(true); say(`書き出した（${sum(docs)}）。端末の「ダウンロード」にある。`);
    }),
    file: async e => { const f = e.files[0]; if (!f) return; await BUSY.run("ファイルを読み込んでいます", async () => { try { if (f.size > 8e6) throw new Error("ファイルが大きすぎる。"); S.load = unpack(await f.text()); S.now = sum(await STORE.all()); say(""); } catch (x) { S.load = null; say(x.message); } }); },
    impno: () => { S.load = null; say(""); },
    imp: async () => { const l = S.load; if (!l) return; await BUSY.run("記録を入れ替えています", async () => { if (!await S.app.flush()) return say("まだ保存できていない記録がある。少し待って、もう一度押す。"); try { await STORE.replace(l); S.load = null; S.before = true; await S.app.reload(); SYNC.poke(); say("記録を入れ替えた。"); } catch { say("入れ替えられなかった。今の記録はそのまま残っている。"); } }); },
    undo: () => BUSY.run("前の記録に戻しています", async () => { const b = await STORE.before(); if (!b || !await S.app.flush()) return; try { await STORE.replace(b); await S.app.reload(); SYNC.poke(); say("入れ替える前の記録に戻した。もう一度押すと、戻す前に返る。"); } catch { say("戻せなかった。"); } }),
    sync: () => BUSY.run("同期しています", SYNC.now),
    inst: async () => { const p = S.prompt; if (!p) return; S.prompt = null; await p.prompt(); S.app.refresh(); }
  };
  function card() {
    const off = { ok: "使える", wait: "準備している", http: "使えない（httpsのアドレスで開くと使える）", none: "このブラウザでは使えない", ng: "準備できなかった。ネットにつながっているときに開き直す" }[S.sw], ex = +ls.get("exp");
    return `<section class="card" id="device"><h2>この端末の記録</h2>
      <p>記録は、この端末のブラウザの中に保存している。${SYNC.can() ? "ほかの端末とは、このアプリを配っているサーバーを通して合わせる。オフラインで解いた分は、次につながったときに合わさる。" : "ブラウザのデータを消すと、記録も消える。"}ときどき書き出しておく。</p>
      <div class="list">${SYNC.rows()}<div><span>最後の書き出し</span><span class="small">${ex ? when(ex) : "まだない"}</span></div><div><span>オフライン</span><span class="small">${off}</span></div>${S.pics ? `<div><span>問題の図と科目Bのページ</span><span class="small">${S.pics[0] < S.pics[1] ? `${S.pics[1]}枚のうち${S.pics[0]}枚をオフラインで見られる` : "全部オフラインで見られる"}</span></div>` : ""}<div><span>空き容量が減ったときの自動の削除</span><span class="small">${S.kept ? "されない" : "されることがある"}</span></div></div>
      ${S.load ? `<div class="box"><b>読み込むファイル</b>${esc(when(S.load.at))}に書き出し。${sum(S.load.docs)}<br><b style="margin-top:8px">今のこの端末</b>${esc(S.now)}</div><p>今の記録を、ファイルの記録に入れ替える。二つを足し合わせることはしない。${SYNC.can() ? "同期しているほかの端末の記録も、同じように入れ替わる。" : ""}</p><div class="row"><button class="btn main" data-do="imp">入れ替える</button><button class="btn" data-do="impno">やめる</button></div>`
        : `<div class="row"><button class="btn main" data-do="exp">記録を書き出す</button><label class="btn" for="impf">記録を読み込む</label><input class="vh" type="file" id="impf" accept=".json,application/json" data-do="file">${S.before ? `<button class="btn" data-do="undo">入れ替える前に戻す</button>` : ""}${SYNC.can() ? `<button class="btn" data-do="sync" ${SYNC.busy() ? "disabled" : ""}>今すぐ同期</button>` : ""}</div>`}
      <p role="status" id="dmsg">${esc(S.msg)}</p>
      ${standalone() ? "" : S.prompt ? `<button class="btn" data-do="inst">ホーム画面に追加</button>` : `<p class="small">ホーム画面に置くには、AndroidのChromeはメニューの「ホーム画面に追加」、iPhoneのSafariは共有の「ホーム画面に追加」を選ぶ。</p>`}
      <p class="small">IPAのPDFと外部の資料は、ネットにつながっているときだけ開ける。${VERSION ? `版 ${esc(VERSION)}` : ""}</p></section>`;
  }
  return { card, ACT, unpack, pack, attach(app) { S.app = app; SYNC.attach(app); register(); keep(standalone()); STORE.before().then(b => { S.before = !!b; app.refresh(); }).catch(() => {}); } };
})();

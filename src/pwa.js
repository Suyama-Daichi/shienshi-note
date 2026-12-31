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
    const b = $("#barGo"); if (b) b.disabled = true;
    if (!await S.app.flush()) { bar("記録を保存できていないので、更新していない。少し待って、もう一度押す。", "更新する", () => leave(go)); return; }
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
      navigator.serviceWorker.ready.then(() => { S.sw = "ok"; S.app.refresh(); });
    } catch { S.sw = navigator.serviceWorker.controller ? "ok" : "ng"; S.app.refresh(); }
  }
  addEventListener("visibilitychange", () => { if (!document.hidden && reg && Date.now() - seen > 30 * 6e4) { seen = Date.now(); reg.update().catch(() => {}); } });

  // ---- オフライン
  const net = () => { const off = navigator.onLine === false; netEl.hidden = !off; document.body.classList.toggle("off", off); };
  addEventListener("online", net); addEventListener("offline", net); net();
  document.addEventListener("click", ev => { const a = ev.target.closest?.('a[target="_blank"]'); if (a && navigator.onLine === false) { ev.preventDefault(); bar("オフラインなので、PDFや外部の資料は開けない。ネットにつながってから開く。"); } });

  // ---- ホーム画面に追加
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); S.prompt = e; S.app?.refresh(); });
  addEventListener("appinstalled", () => { S.prompt = null; keep(true); });
  const standalone = () => matchMedia("(display-mode: standalone)").matches === true || navigator.standalone === true;
  async function keep(ask) { try { S.kept = await navigator.storage?.persisted?.() || (ask && await navigator.storage?.persist?.()) || false; } catch { S.kept = false; } S.app?.refresh(); }

  // ---- 書き出しと読み込み
  const pad = n => String(n).padStart(2, "0"), stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const when = t => { const d = new Date(t); return isNaN(d) ? "不明" : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${pad(d.getMinutes())}`; };
  const obj = x => x && typeof x === "object" && !Array.isArray(x);
  const map = (o, key, val) => { const r = {}; if (obj(o)) for (const k of Object.keys(o)) if (key.test(k)) { const v = val(o[k]); if (v !== undefined) r[k] = v; } return r; };
  const bool = v => typeof v === "boolean" ? v : undefined, int = v => Number.isFinite(v) ? Math.round(v) : undefined, date = v => /^\d{4}-\d\d-\d\d$/.test(v) ? v : undefined, text = v => typeof v === "string" ? v.slice(0, 60000) : undefined;
  const stat = v => Array.isArray(v) && v.length === 4 && v.every(n => Number.isInteger(n) && n >= 0) ? v : undefined;
  const pt = v => v === "" ? "" : Number.isFinite(v) ? Math.max(0, Math.min(50, Math.round(v))) : undefined;
  const put = (r, k, v) => { if (v !== undefined) r[k] = v; };
  // 決まった形だけを通す。知らない項目は捨てる
  function clean(id, d) {
    if (!obj(d)) return; const r = {}, t0 = v => v === null ? null : int(v);
    if (id === "plan") { for (const k of ["done", "read", "open"]) if (k in d) r[k] = map(d[k], /^[\w-]{1,24}$/, bool); put(r, "examA", date(d.examA)); put(r, "examB", date(d.examB)); put(r, "fixed", bool(d.fixed)); return r; }
    if (id === "drill") { r.q = map(d.q, /^[po]-[\w-]{1,24}$/, stat); return r; }
    if (/^set-r\d\d[ah]-a[12]$/.test(id)) { if (/^[アイウエ-]{0,30}$/.test(d.ans ?? "x")) r.ans = d.ans; put(r, "done", bool(d.done)); if ("t0" in d) put(r, "t0", t0(d.t0)); if (obj(d.q)) r.q = map(d.q, /^\d\d?$/, stat);
      if (Array.isArray(d.hist)) r.hist = d.hist.filter(h => obj(h) && date(h.d) && Number.isInteger(h.s) && Number.isInteger(h.n)).slice(-10).map(h => ({ d: h.d, s: h.s, n: h.n, t: int(h.t) ?? null })); return r; }
    if (/^kj-\w{1,12}$/.test(id)) { if (obj(d.a)) r.a = map(d.a, /^\d$/, text); if (obj(d.k)) r.k = map(d.k, /^\d_\d$/, bool); put(r, "open", bool(d.open)); return r; }
    if (/^b-\w{1,8}-\d$/.test(id)) { put(r, "memo", text(d.memo)); put(r, "s1", pt(d.s1)); put(r, "s2", pt(d.s2)); if ("t0" in d) put(r, "t0", t0(d.t0)); return r; }
  }
  const cleanAll = docs => { const r = {}; for (const id of Object.keys(docs)) { const c = clean(id, docs[id]); if (c) r[id] = c; } return r; };
  const sum = docs => { let n = 0, h = 0, w = 0; for (const id in docs) { for (const k in docs[id].q || {}) n += docs[id].q[k][0]; h += (docs[id].hist || []).length; if (/^(kj|b)-/.test(id)) w++; } return `解答 ${n}回、過去問の採点 ${h}回、記述 ${w}件`; };
  const pack = docs => JSON.stringify({ app: "shienshi-note", format: 1, exportedAt: new Date().toISOString(), version: VERSION, docs });
  function unpack(s) {
    let j; try { j = JSON.parse(s); } catch { throw new Error("ファイルを読めない。書き出したファイルを、そのまま選ぶ。"); }
    if (j?.app !== "shienshi-note" || !obj(j.docs)) throw new Error("このアプリが書き出したファイルではない。");
    if (j.format !== 1) throw new Error("新しい版で書き出したファイル。先にアプリを更新する。");
    const docs = cleanAll(j.docs); if (!Object.keys(docs).length) throw new Error("記録が入っていない。");
    return { at: j.exportedAt, docs };
  }
  const say = m => { S.msg = m; S.app.refresh(); };
  const ACT = {
    exp: async () => {
      if (!await S.app.flush()) return say("まだ保存できていない記録がある。少し待って、もう一度押す。");
      const docs = await STORE.all(), a = document.createElement("a"), u = URL.createObjectURL(new Blob([pack(docs)], { type: "application/json" }));
      a.href = u; a.download = `shienshi-kiroku-${stamp()}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4);
      ls.set("exp", String(Date.now())); keep(true); say(`書き出した（${sum(docs)}）。端末の「ダウンロード」にある。`);
    },
    file: async e => { const f = e.files[0]; if (!f) return; try { if (f.size > 8e6) throw new Error("ファイルが大きすぎる。"); S.load = unpack(await f.text()); S.now = sum(await STORE.all()); say(""); } catch (x) { S.load = null; say(x.message); } },
    impno: () => { S.load = null; say(""); },
    imp: async () => { const l = S.load; if (!l) return; if (!await S.app.flush()) return say("まだ保存できていない記録がある。少し待って、もう一度押す。"); try { await STORE.replace(l.docs); S.load = null; S.before = true; await S.app.reload(); say("記録を入れ替えた。"); } catch { say("入れ替えられなかった。今の記録はそのまま残っている。"); } },
    undo: async () => { const b = await STORE.before(); if (!b || !await S.app.flush()) return; try { await STORE.replace(b.docs); await S.app.reload(); say("入れ替える前の記録に戻した。もう一度押すと、戻す前に返る。"); } catch { say("戻せなかった。"); } },
    inst: async () => { const p = S.prompt; if (!p) return; S.prompt = null; await p.prompt(); S.app.refresh(); }
  };
  function card() {
    const off = { ok: "使える", wait: "準備している", http: "使えない（httpsのアドレスで開くと使える）", none: "このブラウザでは使えない", ng: "準備できなかった。ネットにつながっているときに開き直す" }[S.sw], ex = +ls.get("exp");
    return `<section class="card" id="device"><h2>この端末の記録</h2>
      <p>記録は、この端末のブラウザの中だけに保存している。ブラウザのデータを消すと、記録も消える。ときどき書き出しておく。</p>
      <div class="list"><div><span>最後の書き出し</span><span class="small">${ex ? when(ex) : "まだない"}</span></div><div><span>オフライン</span><span class="small">${off}</span></div><div><span>空き容量が減ったときの自動の削除</span><span class="small">${S.kept ? "されない" : "されることがある"}</span></div></div>
      ${S.load ? `<div class="box"><b>読み込むファイル</b>${esc(when(S.load.at))}に書き出し。${sum(S.load.docs)}<br><b style="margin-top:8px">今のこの端末</b>${esc(S.now)}</div><p>今の記録を、ファイルの記録に入れ替える。二つを足し合わせることはしない。</p><div class="row"><button class="btn main" data-do="imp">入れ替える</button><button class="btn" data-do="impno">やめる</button></div>`
        : `<div class="row"><button class="btn main" data-do="exp">記録を書き出す</button><label class="btn" for="impf">記録を読み込む</label><input class="vh" type="file" id="impf" accept=".json,application/json" data-do="file">${S.before ? `<button class="btn" data-do="undo">入れ替える前に戻す</button>` : ""}</div>`}
      <p role="status" id="dmsg">${esc(S.msg)}</p>
      ${standalone() ? "" : S.prompt ? `<button class="btn" data-do="inst">ホーム画面に追加</button>` : `<p class="small">ホーム画面に置くには、AndroidのChromeはメニューの「ホーム画面に追加」、iPhoneのSafariは共有の「ホーム画面に追加」を選ぶ。</p>`}
      <p class="small">IPAのPDFと外部の資料は、ネットにつながっているときだけ開ける。${VERSION ? `版 ${esc(VERSION)}` : ""}</p></section>`;
  }
  return { card, ACT, unpack, pack, attach(app) { S.app = app; register(); keep(standalone()); STORE.before().then(b => { S.before = !!b; app.refresh(); }).catch(() => {}); } };
})();

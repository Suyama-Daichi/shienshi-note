// ほかの端末と記録を合わせる。同じ住所の api/sync とだけやり取りする。つながらなくても、アプリはそのまま使える
window.SYNC = (() => {
  "use strict";
  const el = document.querySelector("#sync"), KEY = "shienshi-note:synced", pad = n => String(n).padStart(2, "0");
  const get = () => { try { return +localStorage.getItem(KEY) || 0; } catch { return 0; } }, keep = t => { try { localStorage.setItem(KEY, String(t)); } catch {} };
  const S = { app: null, has: null, busy: false, again: false, at: get(), left: 0, why: "", tries: 0, timer: 0 };
  const hm = t => { const d = new Date(t), n = new Date(), c = `${d.getHours()}:${pad(d.getMinutes())}`; return d.toDateString() === n.toDateString() ? c : `${d.getMonth() + 1}/${d.getDate()} ${c}`; };
  const WHY = { off: "オフライン。つながったら自動で同期する", net: "サーバーにつながらない。つながったら自動で同期する", srv: "サーバーが受け付けなかった。時間をおいて自動でやり直す", big: "サーバーの保存の容量がいっぱい", dev: "この端末の記録を読み書きできなかった。自動でやり直す" };
  // 画面の上：短く。記録の画面：詳しく
  function show() {
    el.hidden = S.has === false || (!S.at && !S.busy && !S.why);
    el.className = (S.why || S.left ? "wait" : "") + (S.busy ? " run" : ""); el.textContent = S.busy && !S.at ? "同期しています" : S.left ? `未同期 ${S.left}件` : S.why ? "未同期" : S.at ? `同期 ${hm(S.at)}` : "";
    // 記録の画面は、書き換わる所だけを直す（1分ごとに全体を描き直さない）
    const put = (i, t) => { const e = document.getElementById(i); if (e) e.textContent = t; }; put("syst", state()); put("syat", when()); put("sylf", S.left + "件");
    const b = document.querySelector("[data-do=sync]"); if (b) b.disabled = S.busy; if (was !== S.has) { was = S.has; S.app?.refresh(); }
  }
  let was = null; const when = () => S.at ? hm(S.at) : "まだない";
  const state = () => S.has === false ? "このサーバーには同期の機能がない" : S.busy ? "同期している" : S.why ? WHY[S.why] : S.left ? "これから送る" : S.at ? "済んでいる" : "準備している";
  const rows = () => `<div><span>ほかの端末との同期</span><span class="small" id="syst">${state()}</span></div>` + (S.has === false ? "" : `<div><span>最後に同期した時刻</span><span class="small" id="syat">${when()}</span></div><div><span>まだ送っていない記録</span><span class="small" id="sylf">${S.left}件</span></div>`);

  async function call(q) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
    try {
      const r = await fetch("api/sync", { method: "POST", headers: { "Content-Type": "application/json", "X-Shienshi-Note": "1" }, body: JSON.stringify(q), cache: "no-store", credentials: "same-origin", redirect: "error", signal: c.signal });
      if ([404, 405, 501].includes(r.status)) throw Object.assign(new Error(), { why: "none" });
      if (!r.ok) throw Object.assign(new Error(), { why: r.status === 507 ? "big" : r.status === 502 || r.status === 504 ? "net" : "srv" });
      let j; try { j = await r.json(); } catch { throw Object.assign(new Error(), { why: c.signal.aborted ? "net" : "srv" }); }
      if (j?.v !== 1 || typeof j.db !== "string" || !j.reset && !(Array.isArray(j.put) && j.put.every(e => Array.isArray(e) && e.length === 3) && Number.isInteger(j.seq) && Number.isInteger(j.from))) throw Object.assign(new Error(), { why: "srv" });
      return j;
    } catch (e) { throw e.why ? e : Object.assign(new Error(), { why: "net" }); } finally { clearTimeout(t); }
  }
  async function round() {
    let changed = false, resets = 0;
    try {
      if (!await S.app.flush()) throw Object.assign(new Error(), { why: "dev" });
      for (let i = 0; i < 500; i++) {
        const o = await STORE.outbox(), r = await call({ v: 1, db: o.db, since: o.since, put: o.put });
        if (r.reset && ++resets > 2) throw Object.assign(new Error(), { why: "srv" });
        changed = await STORE.inbox(r, o.put) || changed;
        if (!r.reset && !r.more && !o.more) break;
      }
      S.has = true; S.why = ""; S.tries = 0; S.at = Date.now(); keep(S.at);
    } catch (e) {
      if (e.why === "none") { S.has = false; S.why = ""; } else S.why = navigator.onLine === false ? "off" : e.why || "dev";
      S.tries++;
    } finally { if (changed) await S.app.merged().catch(() => {}); S.left = await STORE.left().catch(() => S.left); }
  }
  async function now() {
    clearTimeout(S.timer); if (!S.app) return; if (S.busy) { S.again = true; return; }
    S.busy = true; show();
    do { S.again = false; await round(); } while (S.again && !S.why && S.has);
    S.busy = false; show(); plan();
  }
  // 次に合わせる時刻。画面を開いている間だけ、1分ごとに見に行く。失敗が続いたら、間を5分まで空ける
  function plan(ms) { clearTimeout(S.timer); if (S.has === false || document.hidden) return; S.timer = setTimeout(now, ms ?? (S.why ? Math.min(3e5, 5000 * 3 ** Math.min(S.tries - 1, 5)) : 6e4)); }
  // 記録を保存したとき：2秒待って、まとめて送る
  const poke = async () => { if (!S.app || S.has === false) return; S.left = await STORE.left().catch(() => S.left); if (S.busy) { S.again = true; show(); return; } show(); if (!S.why) plan(2000); };
  addEventListener("online", () => { S.tries = 0; now(); }); addEventListener("offline", () => { if (S.has) { S.why = "off"; show(); } });
  addEventListener("visibilitychange", () => { S.tries = 0; if (S.app && (S.has || !document.hidden)) now(); });
  return { rows, poke, now, can: () => S.has !== false, busy: () => S.busy, state: () => ({ ...S, app: undefined, timer: undefined }), attach(app) { S.app = app; show(); now(); } };
})();

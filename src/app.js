{
"use strict";
const { SETS, PAST, OWN, FIELDS, NOTES, SRC, PLAN, TERM, HOLD, BQ, KJ, EXAM, pdf } = window;
const $ = s => document.querySelector(s), view = $("#view"), saveEl = $("#save");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const K = "アイウエ", PASS = { a1: 18, a2: 15 }, CHECKED = "2026年12月31日";
const DRILL = [...PAST, ...OWN], BYID = Object.fromEntries(DRILL.map(q => [q.id, q]));
const TNAME = { r03h1: "令和3年度 春期 午前Ⅰ", r03a1: "令和3年度 秋期 午前Ⅰ", r03h2: "令和3年度 春期 情報処理安全確保支援士試験 午前Ⅱ", r03a2: "令和3年度 秋期 情報処理安全確保支援士試験 午前Ⅱ",
  r01a2: "令和元年度 秋期 情報処理安全確保支援士試験 午前Ⅱ", h31h2: "平成31年度 春期 情報処理安全確保支援士試験 午前Ⅱ", h30h2: "平成30年度 春期 情報処理安全確保支援士試験 午前Ⅱ", h29h2: "平成29年度 春期 情報処理安全確保支援士試験 午前Ⅱ",
  h28a2: "平成28年度 秋期 情報セキュリティスペシャリスト試験 午前Ⅱ", h28h2: "平成28年度 春期 情報セキュリティスペシャリスト試験 午前Ⅱ", h27h2: "平成27年度 春期 情報セキュリティスペシャリスト試験 午前Ⅱ", h26a2: "平成26年度 秋期 情報セキュリティスペシャリスト試験 午前Ⅱ", h26h2: "平成26年度 春期 情報セキュリティスペシャリスト試験 午前Ⅱ" };
const SETIDS = ["r07a", "r04h", "r04a", "r05h", "r05a", "r06h", "r06a", "r07h"];

// ---------- 日付（端末の現地時間）
const now = () => new Date();
const ymd = (d = now()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const day = s => { const [y, m, d] = s.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const today = () => day(ymd());
const md = s => { const [, m, d] = s.split("-").map(Number); return m + "/" + d; };
const wd = s => "日月火水木金土"[(day(s) + 4) % 7];

// ---------- 記録（1人分のドキュメントの集まり）
const st = { docs: {}, aux: {}, ready: false, pend: {}, busy: {}, timers: {}, early: [], fail: "" };
const obj = x => x && typeof x === "object" && !Array.isArray(x);
const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = obj(b[k]) && obj(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
const canon = x => JSON.stringify(x, (k, v) => obj(v) ? Object.fromEntries(Object.keys(v).sort().map(i => [i, v[i]])) : v);
const doc = id => st.docs[id] || {};
function say() {
  const busy = Object.keys(st.pend).length || Object.values(st.busy).some(Boolean);
  saveEl.className = st.fail ? "bad" : !st.ready || busy ? "run" : "";
  saveEl.textContent = st.fail || (!st.ready ? (st.early.length ? "記録の読み込み待ち" : "読み込み中") : busy ? "保存しています" : "保存済み");
}
const aux = id => st.aux[id] || {};
const shown = ({ $e, ...p }) => p; // $e は同期のための項目（鍵 → 値）。画面には使わない
// fn(今のドキュメント) が返した差分を、画面にすぐ反映し、後で保存する
function act(id, fn, wait = 0) {
  const p = fn(doc(id)); if (!p) return;
  st.docs[id] = merge(doc(id), shown(p));
  if (!st.ready) { st.early.push([id, fn]); say(); return; }
  st.pend[id] = merge(st.pend[id] || {}, p); say();
  clearTimeout(st.timers[id]); st.timers[id] = setTimeout(() => pump(id), wait);
}
async function pump(id, tries = 0) {
  if (!st.ready || st.busy[id] || !st.pend[id]) return;
  const p = st.busy[id] = st.pend[id]; delete st.pend[id]; say();
  try {
    await STORE.patch(id, p);
    st.busy[id] = null; if (!Object.keys(st.pend).length) st.fail = ""; SYNC.poke();
    if (st.again && !dirty()) { st.again = false; reload().catch(() => {}); }
  } catch (e) {
    st.busy[id] = null; st.pend[id] = merge(p, st.pend[id] || {});
    const c = e && e.code;
    st.fail = c === "quota_exceeded" ? "保存の容量がいっぱいです" : "まだ保存できていません";
    say();
    if (tries < 6 && c !== "quota_exceeded") setTimeout(() => pump(id, tries + 1), 1500 * 2 ** tries * (.7 + Math.random() * .6));
    return;
  }
  say(); if (st.pend[id]) pump(id);
}
// 端末の中の記録を読み、まだ書いていない分を上に重ねる。別の画面（タブ）で書かれたときも同じ
async function connect() {
  STORE.ready().catch(() => {}); // 前の版の記録を、同期できる形に直しておく。失敗しても、次に書くときにやり直す
  const slow = setTimeout(() => { if (!st.ready) { st.fail = "記録を読み込めていません"; say(); render(); } }, 12000);
  STORE.onOther(() => { if (st.ready) reload().catch(() => {}); });
  try { await reload(); } catch { st.fail = "記録を読めません。開き直してください"; say(); render(); }
  clearTimeout(slow);
}
async function reload() {
  const [next, more] = await STORE.both(), first = !st.ready, before = canon([st.docs, st.aux]);
  for (const src of [st.busy, st.pend]) for (const id in src) if (src[id]) { next[id] = merge(next[id] || {}, shown(src[id])); if (st.aux[id]) more[id] = st.aux[id]; st.again = true; } // 書き終えたら、もう一度読む
  st.docs = next; st.aux = more;
  if (first) { st.ready = true; st.fail = ""; const e = st.early; st.early = []; e.forEach(([id, fn]) => act(id, fn)); }
  say();
  if (first || (canon([st.docs, st.aux]) !== before && !typing() && !run.on)) render();
}
// 書いていない分を全部書き終えるまで待つ（最長5秒）。書き終えたらtrue
const push = () => { for (const id in st.pend) { clearTimeout(st.timers[id]); pump(id); } };
const dirty = () => !st.ready ? st.early.length > 0 : Object.keys(st.pend).length > 0 || Object.values(st.busy).some(Boolean);
async function flush() { push(); for (let i = 0; i < 100 && dirty(); i++) await new Promise(r => setTimeout(r, 50)); return !dirty(); }
const typing = () => /TEXTAREA|INPUT|SELECT/.test(document.activeElement?.tagName || "") && view.contains(document.activeElement) && !/checkbox|radio|file/.test(document.activeElement.type);
addEventListener("visibilitychange", () => { if (document.hidden) { push(); stash(); } });
addEventListener("pagehide", () => { push(); stash(); });

// ---------- 問題ごとの成績 [解いた回数, 間違えた回数, 続けて正解した回数, 最後の日]
const REVISIT = 3; // 1回正解した後、次に出すまでの日数
const mark = (old, ok) => { const [n = 0, ng = 0, s = 0] = old || []; return [n + 1, ng + (ok ? 0 : 1), ok ? s + 1 : 0, today()]; };
const statOf = (d, key) => doc(d).q?.[key];
const needs = r => r && r[1] > 0 && r[2] < 2;                                  // 間違えたことがあり、2回続けて正解していない
const due = r => needs(r) && (r[2] === 0 || today() - r[3] >= REVISIT);
function allStats() {
  const out = [];
  for (const id in doc("drill").q || {}) if (BYID[id]) out.push({ d: "drill", key: id, f: BYID[id].f, r: doc("drill").q[id], q: BYID[id] });
  for (const id in SETS) { const q = doc("set-" + id).q || {}; for (const n in q) if (SETS[id].q[n - 1]) out.push({ d: "set-" + id, key: n, f: SETS[id].q[n - 1].f, r: q[n], set: id }); }
  return out;
}
const record = (d, key, ok) => { const u = STORE.id(), t = today(); act(d, o => ({ q: { [key]: mark(o.q?.[key], ok) }, $e: { [`${d}|e|${u}`]: [key, ok ? 1 : 0, t] } })); };
// 過去問の答案の名前。採点が済むまで同じ名前を使う。別々の端末で始めた答案は、混ぜずに別々に残る
const sheetOf = id => { const a = st.aux[id] ||= {}; return a.att ||= STORE.id(); };
// 文。ほかの端末で書いた文を知らずに消さないよう、「どの文を見て書き直したか」を一緒に残す。eは入力欄
const field = (id, f) => { const x = aux(id).txt?.[f]; return x ? ` data-b="${esc(x.b)}" data-sup="${esc(JSON.stringify(x.sup))}"` : ""; };
function words(id, f, v, e) {
  const x = aux(id).txt?.[f], b = e ? e.dataset.w || e.dataset.b : x?.b, sup = e?.dataset.sup ? JSON.parse(e.dataset.sup) : !e && x ? x.sup : {};
  const w = b && STORE.isMine(b) ? b : STORE.bid(); if (e) e.dataset.w = w;
  if (x && x.b !== w) st.again = true; // 見える文と、別の端末の文の組が変わるので、書き終えたら読み直す
  ((st.aux[id] ||= {}).txt ||= {})[f] = { alts: [], ...x, b: w, sup };
  return { [`${id}|m|${f}|${w}`]: [v, sup] };
}
const other = (id, f) => (aux(id).txt?.[f]?.alts || []).map(a => `<div class="box"><b>別の端末で書いた文</b><span style="white-space:pre-wrap">${esc(a.text)}</span><div class="row" style="margin-top:8px"><button class="btn" data-do="altadd" data-id="${id}" data-f="${f}" data-b="${esc(a.b)}">今の文の下に足す</button><button class="btn" data-do="altno" data-id="${id}" data-f="${f}" data-b="${esc(a.b)}">この文は使わない</button></div></div>`).join("");
const saved = () => BUSY.run("保存しています", async () => { await flush(); await reload(); render(); });

// ---------- 日程と、取ってある回
const examA = () => doc("plan").examA || EXAM.a, examB = () => doc("plan").examB || EXAM.b;
const held = id => HOLD[id] && today() < day(HOLD[id][0]) && !doc("plan").open?.[id] ? HOLD[id] : null;
const setName = id => { const [t, k] = id.split("-"); return TERM[t] + " " + (k === "a1" ? "科目A-1（午前Ⅰ）" : "科目A-2（午前Ⅱ）"); };
const setShort = id => { const [t, k] = id.split("-"); return TERM[t] + " " + (k === "a1" ? "A-1" : "A-2"); };
const ext = (u, t, c = "") => `<a class="${c}" href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const fname = f => FIELDS[f][0];
const HEAD = (t, back, bt) => (back ? `<a class="go" href="#${back}">${esc(bt || "戻る")}</a>` : "") + `<h1>${esc(t)}</h1>`;

// ---------- 今週
let wk = null;
const curWeek = () => { const t = today(); if (t < day(PLAN[0].s)) return 0; const i = PLAN.findIndex(w => t <= day(w.e)); return i < 0 ? PLAN.length - 1 : i; };
function week() {
  const w = PLAN[wk ?? curWeek()], t = today(), s0 = day(PLAN[0].s), span = 86, pos = x => Math.max(0, Math.min(100, (x - s0) / span * 100));
  const a = day(examA()), b = day(examB()), done = doc("plan").done || {}, p = pos(t);
  const rev = allStats().filter(x => due(x.r)).length;
  const left = (n) => n > 0 ? `${n}<small>日</small>` : n === 0 ? "今日" : "終了";
  const note = (v, d) => `${md(v)}（${wd(v)}）${v === d && !doc("plan").fixed ? " 案" : ""}`;
  const names = { progress: "記録を見る", review: "復習を始める" };
  return `<section class="read" aria-label="試験日までの日数">
    <div><big>${left(a - t)}</big><span>科目A${a - t > 0 ? "まで" : ""}</span> <span class="mute">${note(examA(), EXAM.a)}</span></div>
    <div><big>${left(b - t)}</big><span>科目B${b - t > 0 ? "まで" : ""}</span> <span class="mute">${note(examB(), EXAM.b)}</span></div>
  </section>
  <div class="scale" role="img" aria-label="12月31日から3月27日までの目盛り。今日は${md(ymd())}">
    <span style="left:${pos(a)}%"></span><em style="right:${100 - pos(a)}%;padding-right:6px">科目A</em>
    <span style="left:calc(${pos(b)}% - 2px)"></span><em style="right:${100 - pos(b)}%;padding-right:6px">科目B</em>
    <i style="left:${p}%"></i><em class="now" style="${p < 60 ? `left:${p}%;padding-left:6px` : `right:${100 - p}%;padding-right:6px`}">今日 ${md(ymd())}</em>
  </div>
  <div class="cols"><section class="card">
    <div class="row sp"><h2>${w.n === 0 ? "第0週（準備）" : `第${w.n}週`}</h2><span class="mute">${md(w.s)}〜${md(w.e)}　目安 ${esc(w.h)}</span></div>
    <p>${esc(w.goal)}</p>
    <ul class="todo">${w.t.map(x => { const lock = x.go && held(x.go.replace(/^set-/, "").replace(/^b-(\w+)-\d$/, "$1-b"));
      return `<li class="${done[x.id] ? "done" : ""}"><input type="checkbox" id="t${x.id}" data-do="task" data-id="${x.id}" ${done[x.id] ? "checked" : ""} aria-label="${esc(x.x)} を済みにする">${x.go ? `<a class="go" href="#${x.go}">${esc(x.x)}${lock ? "（まだ開かない）" : ""}</a>` : `<label for="t${x.id}">${esc(x.x)}</label>`}</li>`; }).join("")}</ul>
    <div class="row sp"><button class="btn" data-do="wk" data-v="${w.n - 1}" ${w.n === 0 ? "disabled" : ""}>前の週</button>${w.n !== curWeek() ? `<button class="link" data-do="wk" data-v="now">今週に戻る</button>` : ""}<button class="btn" data-do="wk" data-v="${w.n + 1}" ${w.n === PLAN.length - 1 ? "disabled" : ""}>次の週</button></div>
  </section>
  <section class="card"><h2>すき間時間に</h2>
    <p>${rev ? `復習の順番が来た問題が <b>${rev}問</b> ある。` : "復習の順番が来た問題はない。間違えた問題は、自動でここに出る。"}</p>
    ${rev ? `<a class="btn main" href="#review">復習する</a>` : `<button class="btn main" data-do="quick">5問だけ解く</button>`}
    ${rev ? `<button class="btn" data-do="quick">新しい問題を5問</button>` : ""}
    <details><summary>試験日を変える</summary><div class="cols">
      <label>科目A<br><input type="date" id="exA" data-do="exam" data-k="examA" value="${examA()}" min="2027-02-20" max="2027-03-02"></label>
      <label>科目B<br><input type="date" id="exB" data-do="exam" data-k="examB" value="${examB()}" min="2027-03-16" max="2027-03-28"></label></div>
      <label class="chk"><input type="checkbox" id="exF" data-do="fixed" ${doc("plan").fixed ? "checked" : ""}><span>予約が済んだ（「案」の表示を消す）</span></label>
      <p class="small">科目Aは2/20〜3/2、科目Bは3/16〜3/28の間に受ける。申込みは2/3 10時から2/27 17時まで。</p></details>
  </section></div>`;
}

// ---------- 教材
const acc = f => { const x = allStats().filter(s => s.f === f); const n = x.reduce((a, s) => a + s.r[0], 0), ng = x.reduce((a, s) => a + s.r[1], 0); return n ? { n, p: Math.round((n - ng) / n * 100) } : null; };
const G = [["科目B", ["kijutsu"]], ["セキュリティ（科目A-2・科目B）", ["atk", "web", "auth", "crypt", "netsec", "ir", "mgmt"]], ["科目A-1の法務・経営・マネジメント", ["law", "biz", "sys", "corp", "pm", "sm", "audit"]], ["科目A-1・A-2の技術", ["nw", "db", "sec", "kiso", "comp", "dev"]]];
const readN = () => doc("plan").read || {};
const notes = () => HEAD("教材") + `<p>1項目は3〜5分。読んだら、同じ分野の問題を5問解くと残りやすい。</p>` + G.map(([h, ids]) => `<section><h2>${h}</h2><div class="list two" style="margin-top:10px">${ids.map(id => { const n = NOTES.find(x => x.id === id), a = FIELDS[id] && acc(id); return `<a href="#note-${id}"><span>${esc(n.title)}</span><span class="small">${readN()[id] ? "読んだ" : ""}${a ? `　${a.p}%` : ""}</span></a>`; }).join("")}</div></section>`).join("");
function note(id) {
  const n = NOTES.find(x => x.id === id); if (!n) return notes();
  const c = DRILL.filter(q => q.f === id).length;
  return HEAD(n.title, "notes", "教材の一覧") + `<p>${esc(n.lead)}</p><section class="card"><dl>${n.pts.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl></section>
  <div class="cols"><div class="box"><b>実務とのつながり</b>${esc(n.tie)}</div><div class="box"><b>ひっかけ</b>${esc(n.trap)}</div></div>
  <div class="row">${c ? `<button class="btn main" data-do="field" data-f="${id}">この分野の問題を解く（${c}問）</button>` : id === "kijutsu" ? `<a class="btn main" href="#write">記述の練習へ</a>` : id === "sec" ? `<a class="btn main" href="#note-atk">A-2の要点へ</a>` : ""}<button class="btn" data-do="read" data-id="${id}">${readN()[id] ? "まだ読んでいない印に戻す" : "読んだ"}</button></div>
  ${n.src ? `<p class="small">確かめた公式資料（確認日 ${CHECKED}）：${n.src.map(s => ext(SRC[s][1], SRC[s][0])).join("、")}</p>` : ""}`;
}

// ---------- 演習と復習
const run = { on: false, ids: [], i: 0, got: null, res: [], title: "" };
const opt = { f: "all", s: "all", n: 10 };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function pickDrill(f, s, n) {
  const pool = DRILL.filter(q => (f === "all" || q.f === f) && (s === "all" || (s === "own") === !!q.own));
  const w = q => { const r = statOf("drill", q.id); return !r ? 0 : needs(r) ? 1 : 2 + r[3] / 1e6; }; // 未回答→間違えた→古い順
  return shuffle(pool).sort((a, b) => w(a) - w(b)).slice(0, n).map(q => ({ d: "drill", key: q.id }));
}
function begin(ids, title) { if (!ids.length) return; Object.assign(run, { on: true, ids, i: 0, got: null, res: [], title }); location.hash === "#run" ? render() : location.hash = "run"; scrollTo(0, 0); }
function drill() {
  const cnt = (f, s = opt.s) => DRILL.filter(q => (f === "all" || q.f === f) && (s === "all" || (s === "own") === !!q.own)).length;
  const c = cnt(opt.f), fs = Object.keys(FIELDS).filter(f => cnt(f, "all"));
  const seen = Object.keys(doc("drill").q || {}).filter(i => BYID[i]).length, rev = allStats().filter(x => due(x.r)).length, wait = allStats().filter(x => needs(x.r)).length;
  const seg = (name, vals) => `<div class="seg">${vals.map(([v, t]) => `<label><input type="radio" name="${name}" id="${name}-${v}" data-do="opt" data-k="${name}" value="${v}" ${String(opt[name]) === String(v) ? "checked" : ""}><span>${t}</span></label>`).join("")}</div>`;
  return HEAD("演習") + `<div class="cols"><section class="card"><h2>四肢択一</h2>
    <label>分野<br><select id="fsel" data-do="opt" data-k="f" style="width:100%"><option value="all">全ての分野（${cnt("all")}問）</option>${fs.map(f => `<option value="${f}" ${opt.f === f ? "selected" : ""}>${esc(fname(f))}（${cnt(f)}問）</option>`).join("")}</select></label>
    <fieldset><legend>問題の種類</legend>${seg("s", [["all", "全て"], ["past", "過去問"], ["own", "自作"]])}</fieldset>
    <fieldset><legend>問題の数</legend>${seg("n", [[5, "5問"], [10, "10問"], [20, "20問"]])}</fieldset>
    <button class="btn main" data-do="start" ${c ? "" : "disabled"}>${c ? "始める" : "この組合せの問題はない"}</button>
    <p class="small">まだ解いていない問題から出る。${DRILL.length}問中 ${seen}問を解いた。</p></section>
  <section class="card"><h2>間違えた問題</h2><p class="big">${rev}<span style="font-size:18px"> 問</span></p>
    <p>${wait > rev ? `ほかに ${wait - rev}問が、間を空けて待っている。` : wait ? "今日の分は全てここにある。" : "演習や過去問で間違えた問題が、ここにたまる。"}</p>
    ${rev ? `<a class="btn main" href="#review">復習する</a>` : ""}
    <p class="small">1回正解すると${REVISIT}日後にもう一度出る。2回続けて正解すると、ここから消える。</p></section></div>`;
}
function review() {
  const x = allStats().filter(s => due(s.r)).sort((a, b) => b.r[1] - a.r[1] || a.r[3] - b.r[3]), two = x.filter(s => s.r[1] >= 2);
  const by = {}; x.forEach(s => by[s.f] = (by[s.f] || 0) + 1);
  return HEAD("復習", "drill", "演習へ") + (x.length ? `<section class="card"><p class="big">${x.length}<span style="font-size:18px"> 問</span></p>
    <div class="row"><button class="btn main" data-do="rev" data-v="10">${x.length > 10 ? "間違いの多い順に10問" : "全部解く"}</button>${two.length ? `<button class="btn" data-do="rev" data-v="two">2回以上間違えた${two.length}問だけ</button>` : ""}</div></section>
    <section><h2>分野で選ぶ</h2><div class="row" style="margin-top:10px">${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([f, n]) => `<button class="btn" data-do="revf" data-f="${f}">${esc(fname(f))} ${n}</button>`).join("")}</div></section>` : `<section class="card"><p>今日復習する問題はない。</p><a class="btn main" href="#drill">演習へ</a></section>`);
}
const srcLine = q => q.own ? `自作の問題${q.ref ? `。根拠：${ext(q.ref[1], q.ref[0])}（確認日 ${CHECKED}）` : ""}` : `出典：${TNAME[q.t]} 問${q.n}（IPA）${q.m ? `。一部改変（${esc(q.m)}）` : ""}。解説は自作`;
// 過去問の回の問題の出典。PDFから文字に起こし、図を切り出しているので、そのことも書く
const TYPE = k => k === "a1" ? "午前Ⅰ" : k === "a2" ? "午前Ⅱ" : "午後";
const qsrc = (id, n) => { const [t, k] = id.split("-"); return `出典：${TERM[t]} ${k === "a1" ? "" : "情報処理安全確保支援士試験 "}${TYPE(k)}${n ? ` 問${n}` : ""}（IPA）${k === "b" ? "。PDFのページの余白を切り取って載せている" : "。PDFから文字に起こし、図は切り出して載せている"}`; };
const curQ = () => { const x = run.ids[run.i]; if (!x) return null; if (x.d === "drill") { const q = BYID[x.key]; return { ...x, f: q.f, a: q.a, q }; } const id = x.d.slice(4), m = SETS[id].q[x.key - 1]; return { ...x, f: m.f, a: K.indexOf(SETS[id].ans[x.key - 1]), set: id, m }; };
function runView() {
  if (!run.on) return drill();
  const c = curQ();
  if (!c) {
    const ok = run.res.filter(Boolean).length;
    return HEAD("結果") + `<section class="card"><p class="big">${ok}<span style="font-size:20px"> / ${run.res.length}問 正解</span></p><p>${ok === run.res.length ? "全問正解。" : "間違えた問題は、復習に入れた。"}</p>
      <div class="list">${run.ids.map((x, i) => { run.i = i; const q = curQ(); run.i = run.ids.length; return `<div><span>${q.q ? esc(q.q.q.split("\n")[0].slice(0, 46)) + "…" : esc(setShort(q.set) + " 問" + q.key + "　" + q.m.t)}${EXPLAIN.has(exId(x)) ? `<button class="exb" data-do="ex" data-id="${esc(exId(x))}"><u>図で詳しく見る</u></button>` : ""}</span><b class="${run.res[i] ? "okc" : "ngc"}">${run.res[i] ? "正解" : "不正解"}</b></div>`; }).join("")}</div>
      <div class="row"><button class="btn main" data-do="again">続けて解く</button><a class="btn" href="#week">今週に戻る</a></div></section>`;
  }
  const g = run.got, done = g !== null, ok = done && g === c.a;
  const top = `<div class="row sp"><span>${esc(run.title)}　${run.i + 1} / ${run.ids.length}</span><button class="link" data-do="quit">やめる</button></div>`;
  const tail = done ? `<section class="card" id="ans" tabindex="-1"><h2 class="${ok ? "okc" : "ngc"}">${ok ? "正解" : g < 0 ? "正解は " + K[c.a] : "不正解。正解は " + K[c.a]}</h2>${brief(exId(c), c.q ? c.q.e : c.m.t + "。" + c.m.e)}${c.q ? `<p class="small">${srcLine(c.q)}</p>` : `<p class="small">${qsrc(c.set, c.key)}。正解はIPAの解答例による。解説は自作</p>`}
    <div class="row"><button class="btn main" data-do="next">${run.i + 1 < run.ids.length ? "次の問題" : "結果を見る"}</button><a class="link" href="#note-${c.f}">要点を読む：${esc(fname(c.f))}</a></div></section>` : "";
  if (c.q) return top + `<div class="row"><span class="tag">${esc(fname(c.f))}</span><span class="tag ${c.q.own ? "own" : ""}">${c.q.own ? "自作" : "過去問"}</span></div><p class="q">${esc(c.q.q)}</p>
    <div class="opts">${c.q.o.map((o, i) => `<button class="opt ${done ? (i === c.a ? "ok" : i === g ? "ng" : "") : ""}" data-do="ans" data-v="${i}" ${done ? "disabled" : ""}><b>${K[i]}</b><span>${esc(o)}</span>${done && i === c.a ? "<u>正解</u>" : done && i === g ? "<u>選んだ答え</u>" : ""}</button>`).join("")}</div>
    ${done ? "" : `<button class="link" data-do="ans" data-v="-1">分からない</button>`}` + tail;
  const [t, k] = c.set.split("-"), q = QTEXT.get(c.set, c.key);
  return top + `<div class="row"><span class="tag">${esc(fname(c.f))}</span><span class="tag">過去問の復習</span></div><h2>${esc(setName(c.set))} 問${c.key}</h2>
    <div class="qa"><div class="qt">${q.html}</div>${QTEXT.opts(q, i => `data-do="ans" data-v="${i}" ${done ? "disabled" : ""}`, i => done ? (i === c.a ? "ok" : i === g ? "ng" : "") : "", i => done && i === c.a ? "<u>正解</u>" : done && i === g ? "<u>選んだ答え</u>" : "")}</div>
    <div class="row sp">${done ? "<span></span>" : `<button class="link" data-do="ans" data-v="-1">分からない</button>`}${ext(pdf(t, k, "qs"), "IPAのPDFで開く", "small")}</div>` + tail;
}

// ---------- 詳しい解説（一言の解説をタップすると開く）
const exEl = $("#ex"), exId = x => x.d === "drill" ? x.key : x.d.slice(4) + "-" + x.key;
const brief = (id, e) => EXPLAIN.has(id) ? `<button class="exb" data-do="ex" data-id="${esc(id)}">${esc(e)}<br><u>図で詳しく見る</u></button>` : `<p>${esc(e)}</p>`;
let exList = [];
function explain(id) {
  const q = BYID[id], [, s, n] = /^(\w+-a[12])-(\d+)$/.exec(id) || [], m = !q && SETS[s].q[n - 1], x = EXPLAIN.get(id), i = exList.indexOf(id), [t, k] = (s || "").split("-"), qx = s && QTEXT.get(s, n);
  const mine = s && doc("set-" + s).done && doc("set-" + s).ans?.[n - 1], a = q ? K[q.a] : SETS[s].ans[n - 1];
  exEl.innerHTML = `<div class="exh"><div><h2 id="exT" tabindex="-1">${esc(q ? x.title : `問${n}　${m.t}`)}</h2><p class="small">${esc(q ? fname(q.f) + "　" + (q.own ? "自作の問題" : `${TNAME[q.t]} 問${q.n}`) : setShort(s) + "　" + fname(m.f))}　正解 <b>${a}</b>${mine ? `　あなたの答え ${mine === "-" ? "なし" : mine}` : ""}</p></div><button class="btn" data-do="exx">閉じる</button></div>
    <div class="exc">${q ? `<details><summary>問題文を見る</summary><p class="q">${esc(q.q)}</p><p>${q.o.map((o, j) => `<b>${K[j]}</b>　${esc(o)}`).join("<br>")}</p></details>` : `<details class="qd"><summary>問題文を見る</summary><div class="qa"><div class="qt">${qx.html}</div>${QTEXT.list(qx)}</div></details>`}<p><b>${esc(q ? q.e : m.e)}</b></p>${x.html}
    <p class="small">${q ? srcLine(q) : `${qsrc(s, n)}（${ext(pdf(t, k, "qs"), "IPAのPDF")}）。正解はIPAの解答例による。図と解説は自作で、IPAが確認したものではない`}</p></div>
    <div class="exf"><button class="btn" data-do="ex" data-id="${esc(exList[i - 1])}" ${i > 0 ? "" : "disabled"}>前の問題</button><span class="small">${i + 1} / ${exList.length}</span><button class="btn" data-do="ex" data-id="${esc(exList[i + 1])}" ${i + 1 < exList.length ? "" : "disabled"}>次の問題</button></div>`;
  exEl.dataset.id = id; if (!exEl.open) exEl.showModal(); $("#exT").focus({ preventScroll: true });
}
exEl.addEventListener("click", ev => { if (ev.target === exEl) return exEl.close(); const e = ev.target.closest("button[data-do]"); if (e && !e.disabled) e.dataset.do === "exx" ? exEl.close() : explain(e.dataset.id); });
// 閉じたら、最後に見ていた問題の所へ戻る
exEl.addEventListener("close", () => { const b = [...view.querySelectorAll(".exb")].find(b => b.dataset.id === exEl.dataset.id); exEl.innerHTML = ""; if (b) { b.scrollIntoView({ block: "nearest" }); b.focus({ preventScroll: true }); } });

// ---------- 過去問（採点シート）
const score = id => { const h = doc("set-" + id).hist; return h && h.length ? h[h.length - 1] : null; };
function past() {
  const item = id => { const h = held(id), s = score(id), a = doc("set-" + id), k = id.slice(5), w = PLAN.find(w => w.t.some(t => t.go === "set-" + id)); const prog = !s && a.ans && /[アイウエ]/.test(a.ans);
    return `<a href="#set-${id}"><span>${TERM[id.slice(0, 4)]}</span><span class="small">${s ? `${s.s}/${s.n}問 ${s.s >= PASS[k] ? "合格点" : "あと" + (PASS[k] - s.s) + "問"}` : h ? `${md(h[0])}まで取っておく` : prog ? "途中" : `第${w.n}週`}</span></a>`; };
  const order = ["r07a", "r04h", "r04a", "r05h", "r05a", "r06h", "r06a", "r07h"];
  return HEAD("過去問") + `<p>問題を読んで、答えを選ぶ。採点、分野ごとの集計、間違いの復習は自動でできる。IPAの公式PDFも、各回の画面から開ける。</p>
  <div class="cols"><section><h2>科目A-1　50分・30問</h2><p class="mute">18問で合格点</p><div class="list" style="margin-top:8px">${order.map(t => item(t + "-a1")).join("")}</div></section>
  <section><h2>科目A-2　40分・25問</h2><p class="mute">15問で合格点</p><div class="list" style="margin-top:8px">${order.map(t => item(t + "-a2")).join("")}</div></section></div>
  <section class="card"><h2>科目B</h2><p>問題、時間の計測、自己採点は「記述」にある。</p><a class="btn" href="#write">記述を開く</a></section>
  <p class="small">出典：IPA 情報処理安全確保支援士試験（科目A-1は高度試験と共通の午前Ⅰ）。正解はIPAの解答例による。分野と一言の解説は自作。</p>`;
}
const lockCard = (id, back) => `<section class="card"><h2>まだ開かない回</h2><p>${esc(held(id)[1])}。${md(held(id)[0])}になると開く。</p><div class="row"><a class="btn main" href="#${back}">一覧に戻る</a><button class="btn" data-do="unlock" data-id="${id}">予定を変えて、今開く</button></div></section>`;
let ask = null;
const at = {}, VIEW = "shienshi-note:setview"; // 今見ている問の番号。問題を出すか、解答欄だけにするか
let shd = false, only = false; try { only = localStorage.getItem(VIEW) === "sheet"; } catch {}
const here = id => { const n = SETS[id].ans.length, a = doc("set-" + id).ans || "", f = [...a.padEnd(n, "-")].indexOf("-"); return at[id] ??= f < 0 ? 0 : f; };
const sheet = (id, a) => `<div class="sheet" data-set="${id}">${[...a].map((x, i) => `<div role="group" aria-label="問${i + 1}">${only ? `<span>${i + 1}</span>` : `<button class="no" data-do="goq" data-v="${i}" aria-label="問${i + 1}を出す" ${i === here(id) ? 'aria-current="true"' : ""}>${i + 1}</button>`}${[...K].map(c => `<button data-do="fill" data-i="${i}" data-c="${c}" aria-pressed="${x === c}">${c}</button>`).join("")}</div>`).join("")}</div>`;
function question(id, a) {
  const i = here(id), n = a.length, q = QTEXT.get(id, i + 1);
  return `<section class="qa" id="qa" data-set="${id}"><h2 id="qh" tabindex="-1">問${i + 1}</h2><div class="qt">${q.html}</div>${QTEXT.opts(q, j => `data-do="fill" data-i="${i}" data-c="${K[j]}" aria-pressed="${a[i] === K[j]}"`)}
    <div class="row sp"><button class="btn" data-do="goq" data-v="${i - 1}" ${i ? "" : "disabled"}>前の問題</button><button class="btn main" data-do="goq" data-v="${i + 1}" ${i + 1 < n ? "" : "disabled"}>次の問題</button></div></section>`;
}
function set(id) {
  if (!SETS[id]) return past();
  if (held(id)) return HEAD(setName(id), "past", "過去問の一覧") + lockCard(id, "past");
  const S = SETS[id], n = S.ans.length, d = doc("set-" + id), a = (d.ans || "").padEnd(n, "-"), [t, k] = id.split("-"), min = k === "a1" ? 50 : 40;
  const links = ext(pdf(t, k, "qs"), "IPAのPDFを開く", "btn");
  const more = (aux("set-" + id).others || []).map(o => `<div class="box"><b>別の答案</b>${o.late ? "採点の後に、別の端末から届いた答えがある" : "別に始めた、途中の答案がある"}（${o.n} / ${n}問）<div class="row" style="margin-top:8px"><button class="btn" data-do="sheet" data-id="${id}" data-a="${esc(o.att)}">この答案の続きを解く</button><button class="btn" data-do="nosheet" data-id="${id}" data-a="${esc(o.att)}">使わない</button></div></div>`).join("");
  if (d.done) {
    const wrong = [...a].map((x, i) => i).filter(i => a[i] !== S.ans[i]), s = n - wrong.length, by = {};
    S.q.forEach((q, i) => { const b = by[q.f] ||= [0, 0]; b[1]++; if (a[i] === S.ans[i]) b[0]++; });
    const last = score(id);
    const one = i => `<div style="display:block"><b>問${i + 1}　${esc(S.q[i].t)}</b><br><span class="small">${a[i] === S.ans[i] ? `<b class="okc">正解</b>　${S.ans[i]}` : `あなたの答え ${a[i] === "-" ? "なし" : a[i]}　正解 ${S.ans[i]}`}　${esc(fname(S.q[i].f))}</span>${brief(id + "-" + (i + 1), S.q[i].e)}</div>`;
    const list = (h, x, none) => `<section><h2>${h} ${x.length}問</h2><div class="list" style="margin-top:10px">${x.map(one).join("") || `<div>${none}</div>`}</div></section>`;
    return HEAD(setName(id), "past", "過去問の一覧") + more + `<div class="cols"><section class="card"><p class="big">${s}<span style="font-size:20px"> / ${n}問</span></p><p><b class="${s >= PASS[k] ? "okc" : "ngc"}">${s >= PASS[k] ? "合格点に届いた" : `合格点まであと${PASS[k] - s}問`}</b>　<span class="mute">合格点は${PASS[k]}問${last ? `、${md(last.d)}に採点` : ""}${last && last.t ? `、${last.t}分` : ""}</span></p>
      ${(d.hist || []).length > 1 ? `<p class="mute">これまで：${d.hist.map(h => `${md(h.d)} ${h.s}問`).join("、")}</p>` : ""}
      <div class="row">${links}${ext(pdf(t, k, "ans"), "IPAの解答例", "btn")}<button class="btn" data-do="redo" data-id="${id}">もう一度解く</button></div></section>
    <section class="card"><h2>分野ごと</h2>${Object.entries(by).sort((x, y) => x[1][0] / x[1][1] - y[1][0] / y[1][1]).map(([f, [o, m]]) => bar(f, o, m)).join("")}</section></div>
    ${list("間違えた問題", wrong, "なし。全問正解。")}${list("正解した問題", [...a].map((x, i) => i).filter(i => a[i] === S.ans[i]), "なし。")}`;
  }
  const cnt = [...a].filter(x => x !== "-").length;
  const seg = `<div class="seg" role="group" aria-label="画面の出し方">${[[0, "問題を出す"], [1, "解答欄だけ"]].map(([v, x]) => `<label><input type="radio" name="only" id="only-${v}" data-do="only" value="${v}" ${+only === v ? "checked" : ""}><span>${x}</span></label>`).join("")}</div>`;
  return HEAD(setName(id), "past", "過去問の一覧") + `<p>${only ? "PDFを見ながら、答えをここで付ける。" : "問題を読んで、答えを選ぶ。"}途中で閉じても、続きから始められる。</p><div class="row sp">${seg}${links}</div>${more}
    <div class="tbar row sp"><span class="clock" data-t0="${d.t0 || ""}" data-min="${min}">${d.t0 ? "" : min + ":00"}</span><span id="cnt">${cnt} / ${n}問</span>${d.t0 ? "" : `<button class="btn" data-do="clock" data-id="set-${id}">時間を計る</button>`}</div>
    ${only ? sheet(id, a) : question(id, a) + `<details id="shd" ${shd || ask === id ? "open" : ""}><summary>解答欄の一覧（番号を押すと、その問題へ移る）</summary>${sheet(id, a)}</details><p class="small">${qsrc(id)}</p>`}
    ${ask === id ? `<section class="card" id="confirm" tabindex="-1"><p>まだ答えていない問題が${n - cnt}問ある。不正解として採点する。</p><div class="row"><button class="btn main" data-do="grade" data-id="${id}" data-v="1">採点する</button><button class="btn" data-do="noask">戻って答える</button></div></section>` : `<button class="btn main" data-do="grade" data-id="${id}">採点する</button>`}`;
}
const bar = (f, o, m) => `<div class="bar ${o / m < .6 ? "low" : ""}"><span>${esc(fname(f))}</span><span>${o}/${m}　${Math.round(o / m * 100)}%</span><p><i style="width:${o / m * 100}%"></i></p></div>`;

// ---------- 記述
const bKey = (t, n) => `b-${t}-${n}`;
function write() {
  return HEAD("記述") + `<section><h2>短い練習（自作）</h2><p class="mute">場面を読んで、字数の中で書く。採点は、要点と見比べて自分で行う。</p><div class="list two" style="margin-top:10px">${KJ.map(k => { const d = doc("kj-" + k.id), m = k.q.reduce((a, q) => a + q.k.length, 0), g = Object.values(d.k || {}).filter(Boolean).length; return `<a href="#kj-${k.id}"><span>${esc(k.title)}</span><span class="small">${d.open ? `要点 ${g}/${m}` : Object.values(d.a || {}).some(Boolean) ? "途中" : esc(fname(k.f))}</span></a>`; }).join("")}</div></section>
  <section><h2>科目Bの過去問</h2><p class="mute">1問75分、通しは150分。問題はこの中で読める。</p><div class="list two" style="margin-top:10px">${BQ.map(([t, n, x]) => { const h = held(t + "-b"), d = doc(bKey(t, n)); return `<a href="#${bKey(t, n)}"><span>${TERM[t]}${n ? ` 問${n}` : ""}<br><span class="small">${esc(x)}</span></span><span class="small">${h ? `${md(h[0])}まで取っておく` : d.s1 != null && d.s1 !== "" ? `自己採点 ${(+d.s1 || 0) + (+d.s2 || 0)}点` : d.memo ? "途中" : ""}</span></a>`; }).join("")}</div></section>`;
}
function kj(id) {
  const k = KJ.find(x => x.id === id); if (!k) return write();
  const d = doc("kj-" + id);
  return HEAD(k.title, "write", "記述の一覧") + `<div class="row"><span class="tag own">自作</span><span class="tag">${esc(fname(k.f))}</span></div><section class="card"><p>${esc(k.s)}</p></section>
  ${k.q.map((q, i) => `<section class="card"><label for="kj${i}"><b>設問${i + 1}</b>　${esc(q.x)}</label><textarea id="kj${i}" data-do="kja" data-id="${id}" data-i="${i}" data-n="${q.n}"${field("kj-" + id, "a." + i)}>${esc(d.a?.[i])}</textarea>${other("kj-" + id, "a." + i)}<p class="small" id="kjc${i}">${count(d.a?.[i], q.n)}</p>
    ${d.open ? `<div class="box"><b>解答の例</b>${esc(q.m)}</div><fieldset><legend>書けた要点に印を付ける</legend>${q.k.map((c, j) => `<label class="chk"><input type="checkbox" id="k${i}_${j}" data-do="kjk" data-id="${id}" data-k="${i}_${j}" ${d.k?.[i + "_" + j] ? "checked" : ""}><span>${esc(c)}</span></label>`).join("")}</fieldset>` : ""}</section>`).join("")}
  <div class="row">${d.open ? `<button class="btn" data-do="kjr" data-id="${id}">書き直す</button>` : `<button class="btn main" data-do="kjo" data-id="${id}">解答の例と要点を見る</button>`}</div><p class="small">自動の採点ではない。例と違う書き方でも、要点が入っていれば印を付けてよい。</p>`;
}
const bv = {}; // 科目Bの画面で、問題と解答のどちらを見ているかと、それぞれの見ていた位置
const count = (s, n) => { const l = [...String(s || "").replace(/\s/g, "")].length; return `${l} / ${n}字${l > n ? "　超えている" : ""}`; };
function bq(t, n) {
  const x = BQ.find(b => b[0] === t && b[1] === n); if (!x) return write();
  const name = TERM[t] + " 科目B（午後）" + (n ? ` 問${n}` : ""), id = bKey(t, n), d = doc(id), min = n ? 75 : 150;
  if (held(t + "-b")) return HEAD(name, "write", "記述の一覧") + lockCard(t + "-b", "write");
  const sc = (k, l) => `<label>${l}<br><input type="number" inputmode="numeric" id="${id + k}" min="0" max="50" data-do="bs" data-id="${id}" data-k="${k}" value="${esc(d[k])}"> 点</label>`;
  const v = bv[id] ||= { p: "q", n: n || 1, y: {} }, m = n || v.n, er = QTEXT.err(t, m), pg = QTEXT.pages(t, m);
  const tab = (p, l) => `<button class="btn" data-do="bpane" data-id="${id}" data-v="${p}" aria-pressed="${v.p === p}">${l}</button>`;
  return HEAD(name, "write", "記述の一覧") + `<p>${esc(x[2])}</p><div class="row">${ext(pdf(t, "b", "qs"), "IPAのPDFを開く", "btn")}</div><div class="tbar row sp"><span class="clock" data-t0="${d.t0 || ""}" data-min="${min}">${d.t0 ? "" : min + ":00"}</span>${d.t0 ? `<button class="btn" data-do="unclock" data-id="${id}">時計を戻す</button>` : `<button class="btn" data-do="clock" data-id="${id}">時間を計る</button>`}<div class="pn" role="group" aria-label="問題と解答の切替え">${tab("q", "問題")}${tab("a", "解答")}</div></div>
  <div class="bw"><section class="bp" ${v.p === "q" ? "" : "hidden"} aria-label="問題">${n ? "" : `<div class="seg" role="group" aria-label="問の切替え">${[1, 2, 3, 4].map(j => `<label><input type="radio" name="bn" id="bn-${j}" data-do="bno" data-id="${id}" value="${j}" ${m === j ? "checked" : ""}><span>問${j}</span></label>`).join("")}</div>`}
    ${er ? `<div class="box"><b>IPAの正誤表</b>${esc(er)}</div>` : ""}<p class="small">ページを押すと、大きくなる。もう一度押すと戻る。</p>
    ${pg.map(p => `<div class="pg"><button data-do="zoom" aria-label="${p[3]}ページ。押すと大きくなる">${QTEXT.img(p, `${name} 問${m}の${p[3]}ページ`)}</button></div>`).join("")}
    <p class="small">${qsrc(t + "-b", m)}</p><button class="btn main bn" data-do="bpane" data-id="${id}" data-v="a">解答を書く</button></section>
  <section class="card ba" ${v.p === "a" ? "" : "hidden"}><label for="memo"><b>解答とメモ</b></label><textarea id="memo" style="min-height:280px" data-do="memo" data-id="${id}"${field(id, "memo")} placeholder="設問1 (1) …">${esc(d.memo)}</textarea>${other(id, "memo")}</section></div>
  <section class="card"><h2>答え合わせ</h2><p>解答例で採点し、採点講評で「何が書けていない人が多かったか」を読む。</p><div class="row">${ext(pdf(t, "b", "ans"), "IPAの解答例", "btn")}${ext(pdf(t, "b", "cmnt"), "IPAの採点講評", "btn")}</div>
  <div class="row">${n ? sc("s1", "自己採点（50点満点）") : sc("s1", "1問目（50点満点）") + sc("s2", "2問目（50点満点）")}</div><p class="small">IPAは設問ごとの配点を公表していない。解答例の要点が6割書けたら30点、を目安に付ける。</p></section>`;
}

// ---------- 記録
function log() {
  const by = {}; allStats().forEach(s => { const b = by[s.f] ||= [0, 0]; b[1] += s.r[0]; b[0] += s.r[0] - s.r[1]; });
  const tot = Object.values(by).reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);
  const sets = Object.keys(SETS).map(id => [id, doc("set-" + id).hist || []]).filter(x => x[1].length), bs = BQ.filter(([t, n]) => doc(bKey(t, n)).s1 != null && doc(bKey(t, n)).s1 !== "");
  const none = Object.keys(FIELDS).filter(f => !by[f] && f !== "sec"), tasks = PLAN.flatMap(w => w.t), dn = tasks.filter(t => doc("plan").done?.[t.id]).length;
  const cf = {}; DRILL.forEach(q => { const c = cf[q.f] ||= [0, 0]; c[q.own ? 1 : 0]++; });
  const few = Object.keys(FIELDS).filter(f => cf[f] && cf[f][0] + cf[f][1] <= 5);
  return HEAD("記録") + `<div class="cols"><section class="card"><h2>分野ごとの正答率</h2>${tot[1] ? `<p>全体 ${tot[0]}/${tot[1]}回　<b>${Math.round(tot[0] / tot[1] * 100)}%</b></p>` + Object.entries(by).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]).map(([f, [o, m]]) => `<a href="#note-${f}" style="color:inherit;text-decoration:none;display:block">${bar(f, o, m)}</a>`).join("") + `<p class="small">演習と過去問の全ての解答を数えている。低い順。6割に届かない分野は、目立つ色の棒で示す。</p>` : `<p>まだ記録がない。1回解くと、ここに分野ごとの棒が出る。</p><a class="btn main" href="#set-r07a-a1">最初の過去問へ</a>`}${tot[1] && none.length ? `<p class="small">まだ解いていない分野：${none.map(fname).join("、")}</p>` : ""}</section>
  <div class="cols" style="grid-template-columns:1fr"><section class="card"><h2>過去問の点</h2>${sets.length || bs.length ? `<div class="list">${sets.map(([id, h]) => { const l = h[h.length - 1]; return `<a href="#set-${id}"><span>${esc(setShort(id))}</span><span>${h.map(x => x.s).join(" → ")} / ${l.n}問</span></a>`; }).join("")}${bs.map(([t, n]) => { const d = doc(bKey(t, n)); return `<a href="#${bKey(t, n)}"><span>${TERM[t]} 科目B${n ? ` 問${n}` : ""}</span><span>${(+d.s1 || 0) + (+d.s2 || 0)}点（自己採点）</span></a>`; }).join("")}</div>` : `<p>まだ採点した回がない。</p>`}</section>
  <section class="card"><h2>計画</h2><p>${tasks.length}項目のうち ${dn}項目が済み。</p></section></div></div>
  ${PWA.card()}
  <section class="card"><h2>収録しているもの</h2>
    <p>採点できる過去問は、令和4〜7年度の科目A-1とA-2の16回、440問。演習は${DRILL.length}問で、過去問が${PAST.length}問、自作が${OWN.length}問。記述の練習は自作が${KJ.length}題（${KJ.reduce((a, k) => a + k.q.length, 0)}設問）。</p>
    <details><summary>演習の問題数（分野ごと）</summary><div class="list">${Object.keys(FIELDS).filter(f => cf[f]).map(f => `<div><span>${esc(fname(f))}</span><span class="small">過去問 ${cf[f][0]}　自作 ${cf[f][1]}</span></div>`).join("")}</div></details>
    <h3>足りないところ</h3><p>${few.length ? `演習は、${few.map(f => esc(fname(f))).join("、")}が各5問以下と少ない。` : ""}演習には、図や回路を使う問題を入れていない。科目Bの過去問は、自作の解説を付けておらず、IPAの解答例と採点講評へのリンクだけにしている。</p>
    <h3>出典と利用条件</h3><p>科目Aの過去問の回は、IPAのPDFから問題文を文字に起こし、図を切り出して載せた。科目Bは、PDFのページの余白を切り取って、画像で載せた。元のPDFは、各回の画面から開ける。起こした文字に誤りを見つけたら、PDFの方が正しい。過去問はIPAが公表したもので、出典を示せば許諾なしで使える（${ext("https://www.ipa.go.jp/shiken/faq.html", "IPAのよくある質問")}、確認日 ${CHECKED}）。演習の過去問は、本番練習に使う回とかぶらないように、令和3年度から選んだ。インシデント対応、暗号、認証、ネットワークの防御とメールは、平成26〜令和元年度（情報セキュリティスペシャリスト試験を含む）からも選んだ。解説、分野の分類、要点は自作で、IPAが確認したものではない。</p>
    <h3>制度の変更</h3><p>IPAは2026年12月22日に、2027年度からの新しい試験制度を発表した。支援士試験は2027年秋以降に、科目Bが120分・12問になるなど形が変わる予定。このアプリは、今の形で行われる令和8年度後期に合わせている（${ext("https://www.ipa.go.jp/shiken/syllabus/henkou/2026/20261222.html", "IPAの発表")}）。</p></section>`;
}

// ---------- 画面の切替え
const NAV = [["week", "今週"], ["notes", "教材"], ["drill", "演習"], ["past", "過去問"], ["write", "記述"], ["log", "記録"]];
function route() {
  const h = decodeURIComponent(location.hash.slice(1)) || "week"; let m;
  if (m = /^note-(\w+)$/.exec(h)) return ["notes", () => note(m[1])];
  if (m = /^set-(\w+-a[12])$/.exec(h)) return ["past", () => set(m[1])];
  if (m = /^kj-(\w+)$/.exec(h)) return ["write", () => kj(m[1])];
  if (m = /^b-(\w+)-(\d)$/.exec(h)) return ["write", () => bq(m[1], +m[2])];
  return { notes: ["notes", notes], drill: ["drill", drill], review: ["drill", review], run: ["drill", runView], past: ["past", past], write: ["write", write], log: ["log", log], progress: ["log", log] }[h] || ["week", week];
}
function render() {
  const [tab, fn] = route();
  $("#nav").innerHTML = NAV.map(([k, t]) => `<a href="#${k}" ${k === tab ? 'aria-current="page"' : ""}>${t}</a>`).join("");
  if (!st.ready && !st.fail) return; // 読み終えるまでは、空の記録で画面を作らず、index.htmlの読み込み中の表示のままにする
  view.innerHTML = fn(); tick(); CALC.show(!!$("#view .sheet,#view #memo")); // 電卓は、過去問を解く画面（解答欄か、科目Bの解答とメモ）だけ
}
function tick() {
  for (const c of document.querySelectorAll(".clock[data-t0]")) {
    if (!c.dataset.t0) continue;
    const s = Math.round(c.dataset.min * 60 - (Date.now() - c.dataset.t0) / 1000), a = Math.abs(s);
    c.textContent = s < -7200 ? "時間切れ" : (s < 0 ? "+" : "") + Math.floor(a / 60) + ":" + String(a % 60).padStart(2, "0"); c.classList.toggle("over", s < 0);
  }
}
setInterval(tick, 1000);
addEventListener("hashchange", () => { if (exEl.open) exEl.close(); ask = null; if (!/^#(run|note-)/.test(location.hash)) run.on = false; render(); scrollTo(0, 0); });

// ---------- 操作
const top = s => { const e = $(s), b = $(".tbar"); if (e) scrollTo(0, e.getBoundingClientRect().top + scrollY - (b ? b.offsetHeight : 0) - 12); };
const DO = {
  task: e => act("plan", () => ({ done: { [e.dataset.id]: e.checked } })) || render(),
  wk: e => { wk = e.dataset.v === "now" ? null : +e.dataset.v; render(); },
  exam: e => { if (e.value) { act("plan", () => ({ [e.dataset.k]: e.value })); render(); } },
  fixed: e => act("plan", () => ({ fixed: e.checked })) || render(),
  read: e => { const v = !readN()[e.dataset.id]; act("plan", () => ({ read: { [e.dataset.id]: v } })); render(); },
  quick: () => begin(pickDrill("all", "all", 5), "すき間の5問"),
  field: e => begin(pickDrill(e.dataset.f, "all", 10), fname(e.dataset.f)),
  opt: e => { opt[e.dataset.k] = e.dataset.k === "n" ? +e.value : e.value; const id = e.id; render(); document.getElementById(id)?.focus(); },
  start: () => begin(pickDrill(opt.f, opt.s, opt.n), opt.f === "all" ? "演習" : fname(opt.f)),
  rev: e => { let x = allStats().filter(s => due(s.r)).sort((a, b) => b.r[1] - a.r[1] || a.r[3] - b.r[3]); if (e.dataset.v === "two") x = x.filter(s => s.r[1] >= 2); begin(x.slice(0, 10).map(({ d, key }) => ({ d, key })), "復習"); },
  revf: e => begin(allStats().filter(s => due(s.r) && s.f === e.dataset.f).slice(0, 10).map(({ d, key }) => ({ d, key })), "復習"),
  ans: e => { if (run.got !== null) return; const c = curQ(); run.got = +e.dataset.v; run.res[run.i] = run.got === c.a; record(c.d, c.key, run.res[run.i]); render(); const a = $("#ans"); a.focus({ preventScroll: true }); a.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); },
  next: () => { run.i++; run.got = null; render(); scrollTo(0, 0); },
  quit: () => { run.on = false; location.hash = "drill"; },
  again: () => { const rev = run.title === "復習"; run.on = false; if (rev) location.hash = "review"; else { const f = Object.keys(FIELDS).find(k => fname(k) === run.title); begin(pickDrill(f || "all", f ? "all" : opt.s, run.ids.length), run.title); } },
  unlock: e => { act("plan", () => ({ open: { [e.dataset.id]: true } })); render(); },
  fill: e => { const id = e.closest("[data-set]").dataset.set, n = SETS[id].ans.length, i = +e.dataset.i, off = e.getAttribute("aria-pressed") === "true", c = off ? "-" : e.dataset.c;
    const s = sheetOf("set-" + id); act("set-" + id, o => { const a = [...(o.ans || "").padEnd(n, "-")]; a[i] = c; return { ans: a.join(""), $e: { [`set-${id}|c|${s}|${i}`]: c } }; }, 500);
    view.querySelectorAll(`[data-do=fill][data-i="${i}"]`).forEach(b => b.setAttribute("aria-pressed", b.dataset.c === c)); $("#cnt").textContent = [...doc("set-" + id).ans].filter(x => x !== "-").length + " / " + n + "問"; },
  // 問を移る。問題の先頭を、上に貼り付いた時計のすぐ下に合わせる
  goq: e => { const id = e.closest("[data-set]").dataset.set; at[id] = +e.dataset.v; render(); $("#qh").focus({ preventScroll: true }); top("#qa"); },
  only: e => { only = e.value === "1"; try { localStorage.setItem(VIEW, only ? "sheet" : "q"); } catch {} render(); $("#only-" + e.value).focus(); },
  bno: e => { bv[e.dataset.id].n = +e.value; render(); $("#bn-" + e.value).focus({ preventScroll: true }); top(".bw"); },
  bpane: e => { const v = bv[e.dataset.id], p = e.dataset.v; if (v.p === p) return; v.y[v.p] = scrollY; v.p = p; $(".bp").hidden = p !== "q"; $(".ba").hidden = p !== "a"; view.querySelectorAll(".pn button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === p)); if (v.y[p] != null) scrollTo(0, v.y[p]); else top(".bw"); },
  // 押した所が、指の下に残るように大きくする
  zoom: (e, ev) => { const box = e.parentNode, r = e.getBoundingClientRect(), b = box.getBoundingClientRect(), x = r.width ? (ev.clientX - r.left) / r.width : 0, y = r.height ? (ev.clientY - r.top) / r.height : 0;
    box.classList.toggle("z"); const q = e.getBoundingClientRect(); box.scrollLeft = x * q.width - (ev.clientX - b.left); if (ev.clientY) scrollBy(0, q.top + y * q.height - ev.clientY); },
  clock: e => { const t = Date.now(), id = e.dataset.id, s = id.startsWith("set-") && sheetOf(id); act(id, () => ({ t0: t, ...s && { $e: { [`${id}|t|${s}`]: t } } })); render(); },
  unclock: e => { act(e.dataset.id, () => ({ t0: null })); render(); },
  // 別の答案に切り替える。採点済みの答案なら、写しを作って続ける
  sheet: e => { const id = "set-" + e.dataset.id, a = e.dataset.a, o = (aux(id).others || []).find(x => x.att === a); if (!o) return; const s = STORE.id(), $e = {}; if (o.late) { $e[`${id}|n|${a}`] = 0; [...o.ans].forEach((c, i) => { if (c !== "-") $e[`${id}|c|${s}|${i}`] = c; }); } else $e[`${id}|n|${a}`] = 1; act(id, () => ({ done: false, ans: o.ans, t0: o.t0, $e })); saved(); },
  nosheet: e => { const id = "set-" + e.dataset.id, a = e.dataset.a; act(id, () => ({ $e: { [`${id}|n|${a}`]: 0 } })); saved(); },
  altadd: e => { const { id, f, b } = e.dataset, x = aux(id).txt?.[f], a = x?.alts.find(y => y.b === b); if (!a) return; const v = ((f === "memo" ? doc(id).memo : doc(id).a?.[f.slice(2)]) + "\n" + a.text).slice(0, 60000); x.sup = { ...x.sup, [a.b]: a.w }; const $e = words(id, f, v); act(id, () => ({ ...f === "memo" ? { memo: v } : { a: { [f.slice(2)]: v } }, $e })); saved(); },
  altno: e => { const { id, f, b } = e.dataset, x = aux(id).txt?.[f], a = x?.alts.find(y => y.b === b); if (!a) return; const v = f === "memo" ? doc(id).memo : doc(id).a?.[f.slice(2)]; x.sup = { ...x.sup, [a.b]: a.w }; const $e = words(id, f, v); act(id, () => ({ $e })); saved(); },
  ex: e => { exList = [...view.querySelectorAll(".exb")].map(b => b.dataset.id); explain(e.dataset.id); },
  noask: () => { const id = ask; ask = null; if (id && !only) { const i = (doc("set-" + id).ans || "").padEnd(SETS[id].ans.length, "-").indexOf("-"); if (i >= 0) at[id] = i; } render(); if (id && !only) top("#qa"); },
  grade: e => { const id = e.dataset.id, S = SETS[id], n = S.ans.length, a = (doc("set-" + id).ans || "").padEnd(n, "-");
    if (a.includes("-") && !e.dataset.v) { ask = id; render(); $("#confirm").focus(); return; }
    ask = null; const d = ymd(), t = Date.now(), D = "set-" + id, s0 = sheetOf(D), u = STORE.id(), dn = today();
    act("set-" + id, o => { const b = (o.ans || a).padEnd(n, "-"), q = {}; let s = 0, oks = ""; for (let i = 0; i < n; i++) { const ok = b[i] === S.ans[i]; s += ok; oks += +ok; q[i + 1] = mark(o.q?.[i + 1], ok); }
      const min = o.t0 ? Math.round((t - o.t0) / 6e4) : 0; const h = { d, s, n, t: min > 0 && min < 240 ? min : null }; return { ans: b, done: true, t0: null, q, hist: [...(o.hist || []), h].slice(-10), $e: { [`${D}|g|${u}`]: { att: s0, a: b, ok: oks, d: dn, h } } }; });
    delete st.aux[D].att;
    const w = PLAN.flatMap(w => w.t).find(x => x.go === "set-" + id); if (w) act("plan", () => ({ done: { [w.id]: true } }));
    render(); scrollTo(0, 0); },
  redo: e => { const id = "set-" + e.dataset.id; at[e.dataset.id] = 0; delete (st.aux[id] ||= {}).att; const s = sheetOf(id); act(id, () => ({ done: false, ans: "", t0: null, $e: { [`${id}|n|${s}`]: 1 } })); render(); scrollTo(0, 0); },
  kja: e => { $("#kjc" + e.dataset.i).textContent = count(e.value, +e.dataset.n); const v = e.value, $e = words("kj-" + e.dataset.id, "a." + e.dataset.i, v, e); act("kj-" + e.dataset.id, () => ({ a: { [e.dataset.i]: v }, $e }), 900); },
  kjk: e => { const v = e.checked; act("kj-" + e.dataset.id, () => ({ k: { [e.dataset.k]: v } })); },
  kjo: e => { act("kj-" + e.dataset.id, () => ({ open: true })); render(); },
  kjr: e => { const k = KJ.find(x => x.id === e.dataset.id), a = {}, c = {}, $e = {}; k.q.forEach((q, i) => { a[i] = ""; if (doc("kj-" + e.dataset.id).a?.[i]) Object.assign($e, words("kj-" + e.dataset.id, "a." + i, "")); q.k.forEach((_, j) => c[i + "_" + j] = false); }); act("kj-" + e.dataset.id, () => ({ open: false, a, k: c, $e })); render(); scrollTo(0, 0); },
  memo: e => { const v = e.value.slice(0, 60000), $e = words(e.dataset.id, "memo", v, e); act(e.dataset.id, () => ({ memo: v, $e }), 900); },
  bs: e => { const v = e.value === "" ? "" : Math.max(0, Math.min(50, Math.round(+e.value) || 0)); act(e.dataset.id, () => ({ [e.dataset.k]: v }), 600); }
};
view.addEventListener("click", ev => { const e = ev.target.closest("button[data-do]"); if (e && !e.disabled) DO[e.dataset.do](e, ev); });
view.addEventListener("toggle", ev => { if (ev.target.id === "shd") shd = ev.target.open; }, true);
view.addEventListener("change", ev => { const e = ev.target.closest("input[data-do],select[data-do]"); if (e && e.type !== "number") DO[e.dataset.do](e); });
view.addEventListener("input", ev => { const e = ev.target.closest("textarea[data-do],input[type=number][data-do]"); if (e) DO[e.dataset.do](e); });

// ---------- 起動（更新や、アプリが裏で閉じられた後も、解いている途中から続ける）
Object.assign(DO, PWA.ACT);
const RES = "shienshi-note:resume";
function stash() { try { sessionStorage.setItem(RES, JSON.stringify({ hash: location.hash, y: scrollY, run, opt, wk, at, bv })); } catch {} }
function start() {
  let s = null; try { s = JSON.parse(sessionStorage.getItem(RES)); sessionStorage.removeItem(RES); } catch {}
  if (s && s.hash === location.hash) {
    if (s.run?.on && Array.isArray(s.run.ids) && s.run.ids.every(x => x.d === "drill" ? BYID[x.key] : SETS[x.d.slice(4)])) Object.assign(run, s.run);
    Object.assign(opt, s.opt); wk = s.wk ?? null; for (const i in s.at) if (SETS[i]?.q[s.at[i]]) at[i] = s.at[i]; Object.assign(bv, s.bv);
  } else s = null;
  render(); say(); connect().then(() => { if (s?.y) scrollTo(0, s.y); });
  PWA.attach({ flush, stash, merged: reload, reload: async () => { await reload(); render(); }, refresh: () => { if (location.hash === "#log" && !typing()) render(); } });
}
start();
}

// 記録の合わせ方。画面にも通信にも触れない計算だけを置く
// 画面が使う記録（docs）の形は変えず、そのもとになる「項目」を別に持つ。項目 = 鍵 → [時刻印, 値]。同じ鍵は、時刻印の大きい方だけが残る
// 鍵は「記録のid|種類|残り」。値がnullなら、消した項目
//   l 設定やチェック：最後に変えた方　　　　　　e 1回の解答 [問題, 正誤, 日]：全部を残して足し合わせる　　b 同期を始める前の成績 [回数, 間違い, 連続, 日, 読み込んだ記録か]
//   m 文の枝 [文, 取り込み済みの枝, 時刻]：別々に書いた文は両方残す　　h 前からある採点の結果
//   過去問の答案は1枚ごとに名前（att）を付ける：c 解答欄 [記号, 時刻]　t 時計 [開始, 時刻]　n 開いた・しまった [1か0, 時刻]　g 採点の結果
window.MERGE = (() => {
  "use strict";
  const obj = x => x && typeof x === "object" && !Array.isArray(x);
  const canon = x => JSON.stringify(x, (k, v) => obj(v) ? Object.fromEntries(Object.keys(v).sort().map(i => [i, v[i]])) : v);
  const isStamp = s => typeof s === "string" && /^[0-9a-z]{15}$/.test(s), ms = s => parseInt(s.slice(0, 9), 36), stamp = (t, dev) => Math.max(1, Math.floor(t)).toString(36).padStart(9, "0") + dev;
  const DOC = /^(plan|drill|set-r\d\d[ah]-a[12]|kj-\w{1,12}|b-\w{1,8}-\d)$/, kindOf = id => !DOC.test(id) ? "" : /^set-/.test(id) ? "set" : /^kj-/.test(id) ? "kj" : /^b-/.test(id) ? "b" : id;
  const size = id => id.endsWith("a1") ? 30 : 25;

  // ---- 記録の形。決まった形だけを通し、知らない項目は捨てる
  const map = (o, key, val) => { const r = {}; if (obj(o)) for (const k of Object.keys(o)) if (key.test(k)) { const v = val(o[k]); if (v !== undefined) r[k] = v; } return r; };
  const bool = v => typeof v === "boolean" ? v : undefined, int = v => Number.isFinite(v) ? Math.round(v) : undefined, date = v => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) ? v : undefined, text = v => typeof v === "string" ? v.slice(0, 60000) : undefined;
  const nat = n => Number.isInteger(n) && n >= 0, stat = v => Array.isArray(v) && v.length === 4 && v.every(nat) ? v : undefined, sheet = v => typeof v === "string" && /^[アイウエ-]{0,30}$/.test(v) ? v : undefined;
  const pt = v => v === "" ? "" : Number.isFinite(v) ? Math.max(0, Math.min(50, Math.round(v))) : undefined;
  const hist = h => obj(h) && date(h.d) && nat(h.s) && nat(h.n) ? { d: h.d, s: h.s, n: h.n, t: int(h.t) ?? null } : undefined;
  const put = (r, k, v) => { if (v !== undefined) r[k] = v; };
  const QID = /^[po]-[\w-]{1,24}$/, QNO = /^\d\d?$/, TID = /^[\w-]{1,24}$/;
  function clean(id, d) {
    if (!obj(d)) return; const r = {}, k = kindOf(id), t0 = v => v === null ? null : int(v);
    if (k === "plan") { for (const x of ["done", "read", "open"]) if (x in d) r[x] = map(d[x], TID, bool); put(r, "examA", date(d.examA)); put(r, "examB", date(d.examB)); put(r, "fixed", bool(d.fixed)); return r; }
    if (k === "drill") { r.q = map(d.q, QID, stat); return r; }
    if (k === "set") { put(r, "ans", sheet(d.ans)); put(r, "done", bool(d.done)); if ("t0" in d) put(r, "t0", t0(d.t0)); if (obj(d.q)) r.q = map(d.q, QNO, stat); if (Array.isArray(d.hist)) r.hist = d.hist.map(hist).filter(Boolean).slice(-10); return r; }
    if (k === "kj") { if (obj(d.a)) r.a = map(d.a, /^\d$/, text); if (obj(d.k)) r.k = map(d.k, /^\d_\d$/, bool); put(r, "open", bool(d.open)); return r; }
    if (k === "b") { put(r, "memo", text(d.memo)); put(r, "s1", pt(d.s1)); put(r, "s2", pt(d.s2)); if ("t0" in d) put(r, "t0", t0(d.t0)); return r; }
  }

  // ---- 最後に変えた方を採る項目
  const LEAF = { plan: { done: 1, read: 1, open: 1, examA: 0, examB: 0, fixed: 0 }, kj: { k: 1, open: 0 }, b: { s1: 0, s2: 0, t0: 0 } };
  function leaves(id, d) { const r = {}, L = LEAF[kindOf(id)] || {}; for (const k in L) if (L[k]) for (const j in d?.[k] || {}) r[k + "." + j] = d[k][j]; else if (d && k in d) r[k] = d[k]; return r; }
  const flat = (id, p) => Object.entries(leaves(id, p)).map(([k, v]) => [`${id}|l|${k}`, v]);
  const texts = (id, d) => kindOf(id) === "kj" ? Object.fromEntries(Object.entries(d?.a || {}).map(([i, v]) => ["a." + i, v])) : kindOf(id) === "b" && typeof d?.memo === "string" ? { memo: d.memo } : {};
  const set = (o, path, v) => { const [a, b] = path.split("."); if (b === undefined) o[a] = v; else (o[a] ||= {})[b] = v; };

  // ---- 成績。[解いた回数, 間違えた回数, 続けて正解した回数, 最後の日]
  const mark = (old, ok, day) => { const [n = 0, ng = 0, s = 0] = old || []; return [n + 1, ng + (ok ? 0 : 1), ok ? s + 1 : 0, day]; };
  function stats(bases, marks) { // bases: 問題 → [[回数, 間違い, 連続, 日, 読み込んだか]…]、marks: [問題, 正誤, 日, 時刻印]
    const by = {}, get = k => by[k] ||= { b: [], m: [] };
    for (const k in bases) get(k).b = bases[k];
    for (const x of marks) get(x[0]).m.push(x);
    const out = {};
    for (const k in by) {
      // ファイルから読み込んだ成績は、ほかの端末の成績の写しであることがある。足さずに、回数の多い方を使う
      let { b, m } = by[k]; const own = b.filter(x => !x[4]), imp = b.filter(x => x[4]).sort((x, y) => y[0] - x[0])[0];
      if (imp) b = imp[0] > own.reduce((a, x) => a + x[0], 0) ? [imp] : own;
      const seq = [...b.map(x => [x[3] * 864e5 - 504e5, "", x]), ...m.map(x => [ms(x[3]), x[3], x])].sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1));
      let r = null; for (const [, u, x] of seq) r = u ? mark(r, x[1], x[2]) : r ? [r[0] + x[0], r[1] + x[1], x[2] < x[0] ? x[2] : r[2] + x[2], x[3]] : x.slice(0, 4);
      out[k] = r;
    }
    return out;
  }

  // ---- 項目から、画面が使う記録（doc）と、画面に添える情報（aux）を作る。ents は [残りの鍵, 時刻印, 値] の並び
  function fold(id, ents) {
    const k = kindOf(id), none = () => Object.create(null), L = none(), bases = none(), marks = [], M = none(), H = [], G = [], A = {}; let any = false;
    const att = a => A[a] ||= { c: {}, act: "", n: [1, ""], t: [null, ""] };
    for (const [key, t, v] of ents) {
      if (v === null || !isStamp(t)) continue; const [x, a, b] = key.split("|");
      if (x === "l") { const [p, j] = a.split("."); if (LEAF[k] && Object.hasOwn(LEAF[k], p) && LEAF[k][p] === (j === undefined ? 0 : 1)) L[a] = v; }
      else if (x === "b" && Array.isArray(v) && v.length === 5 && v.every(nat) && v[1] <= v[0]) (bases[a] ||= []).push(v);
      else if (x === "e" && isStamp(a) && Array.isArray(v) && typeof v[0] === "string" && nat(v[2])) marks.push([v[0], v[1] ? 1 : 0, v[2], a]);
      else if (x === "m" && isStamp(b) && Array.isArray(v) && text(v[0]) !== undefined && obj(v[1]) && isStamp(v[2])) (M[a] ||= []).push({ b, text: text(v[0]), sup: v[1], w: v[2] });
      else if (x === "h" && isStamp(a) && obj(v) && hist(v.h)) H.push([a, hist(v.h), v.imp ? 1 : 0]);
      else if (x === "g" && isStamp(a) && obj(v) && isStamp(v.att) && sheet(v.a) && nat(v.d)) G.push({ u: a, att: v.att, a: v.a, ok: typeof v.ok === "string" && /^[01]{0,30}$/.test(v.ok) ? v.ok : "", d: v.d, h: hist(v.h) });
      else if ((x === "c" || x === "t" || x === "n") && isStamp(a) && Array.isArray(v) && isStamp(v[1])) {
        if (x === "c") { if (!(b < size(id)) || !/^[アイウエ-]$/.test(v[0])) continue; att(a).c[b] = v; } else if (x === "n") att(a).n = [v[0] ? 1 : 0, v[1]]; else att(a).t = [int(v[0] ?? undefined) ?? null, v[1]];
        if (v[1] > att(a).act) att(a).act = v[1];
      }
    }
    const doc = {}, aux = {};
    if (k === "drill") { for (const m in bases) if (!QID.test(m)) delete bases[m]; const q = stats(bases, marks.filter(x => QID.test(x[0]))); if (Object.keys(q).length) doc.q = q; }
    if (LEAF[k]) { for (const p in L) set(doc, p, L[p]); const c = clean(id, doc); for (const x in doc) delete doc[x]; Object.assign(doc, c); for (const x in doc) if (obj(doc[x]) && !Object.keys(doc[x]).length) delete doc[x]; }
    if (k === "kj" || k === "b") for (const f in M) {
      if (!(k === "b" ? f === "memo" : /^a\.\d$/.test(f))) continue;
      const live = M[f].filter(x => !M[f].some(y => y !== x && y.sup[x.b] >= x.w)).sort((x, y) => x.w < y.w ? 1 : -1), top = live[0] || M[f].sort((x, y) => x.w < y.w ? 1 : -1)[0];
      set(doc, f, top.text); const seen = new Set();
      const alts = live.slice(1).filter(x => x.text.trim() && !top.text.includes(x.text.trim()) && !seen.has(x.text) && seen.add(x.text));
      (aux.txt ||= {})[f] = { b: top.b, w: top.w, alts: alts.map(x => ({ b: x.b, w: x.w, text: x.text })), sup: Object.fromEntries(live.filter(x => !alts.some(y => y.text === x.text)).map(x => [x.b, x.w])) }; // sup: いま見えている文に含まれている枝
    }
    if (k === "set") {
      G.sort((x, y) => x.u < y.u ? -1 : 1); const one = new Set(), g = G.filter(x => { const s = x.att + x.a; return !one.has(s) && one.add(s); }), last = {}; // 同じ答案を同じ答えで2回採点したら、1回と数える
      for (const x of g) last[x.att] = x;
      for (const m in bases) if (!QNO.test(m)) delete bases[m];
      const q = stats(bases, [...marks.filter(x => QNO.test(x[0])), ...g.flatMap(x => [...x.ok].map((o, i) => [String(i + 1), +o, x.d, x.u]))]);
      const own = H.filter(x => !x[2]), dup = own.map(x => canon(x[1])), hs = [...own, ...H.filter(x => { if (!x[2]) return false; const i = dup.indexOf(canon(x[1])); if (i >= 0) { dup.splice(i, 1); return false; } return true; })];
      const all = [...hs.map(x => [Date.parse(x[1].d) - 504e5, x[0], x[1]]), ...g.filter(x => x.h).map(x => [ms(x.u), x.u, x.h])].sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1)).map(x => x[2]);
      const N = size(id), row = a => Array.from({ length: N }, (_, i) => a.c[i]?.[0] || "-").join(""), cnt = s => s.replaceAll("-", "").length;
      const shut = a => a.n[0] === 0 && !Object.values(a.c).some(c => c[1] > a.n[1]);
      const open = Object.entries(A).filter(([n, a]) => !last[n] && !shut(a)).sort((x, y) => x[1].act < y[1].act ? 1 : -1), cur = open[0], end = g[g.length - 1], done = !!end && (!cur || end.u > cur[1].act);
      const others = open.filter(x => done || x !== cur).map(([n, a]) => ({ att: n, ans: row(a), t0: a.t[0], late: 0 }));
      // 採点した答案に、採点のときには届いていなかった答えがある
      for (const n in last) if (A[n] && !shut(A[n])) { const s = row(A[n]); if ([...s].some((c, i) => c !== "-" && c !== (last[n].a[i] || "-"))) others.push({ att: n, ans: s, t0: null, late: 1 }); }
      aux.others = others.filter(x => cnt(x.ans)).map(x => ({ ...x, n: cnt(x.ans) })); if (!aux.others.length) delete aux.others;
      if (!done && cur) aux.att = cur[0];
      if (done) { doc.ans = end.a; doc.done = true; doc.t0 = null; } else if (cur) { const s = row(cur[1]); doc.ans = cnt(s) ? s : ""; if (end) doc.done = false; if (cur[1].t[0] !== null) doc.t0 = cur[1].t[0]; }
      if (Object.keys(q).length) doc.q = q; if (all.length) doc.hist = all.slice(-10);
    }
    any = Object.keys(doc).length > 0;
    return { doc: any ? doc : null, aux: Object.keys(aux).length ? aux : null };
  }

  // ---- 項目を持たない記録（同期のない版で書いたもの、前の版で書き出したファイル）を、項目に直す
  // いつ書いたか分からないので、時刻印は一番小さくし、端末どうしで違うときは「済み」の方を残す
  function fromDoc(id, raw, dev, imp) {
    const d = clean(id, raw), k = kindOf(id), out = []; if (!d) return out; let n = 9; const at = t => stamp(t, dev), next = () => at(n++), dayMs = s => Math.max(100, Date.parse(s) || 100);
    for (const [key, v] of flat(id, d)) if (v !== null) out.push([key, at(v === false || v === "" ? 1 : 2), v]);
    const tx = texts(id, d); for (const f in tx) if (tx[f]) { const b = next(); out.push([`${id}|m|${f}|${b}`, b, [tx[f], {}, b]]); }
    if (k === "drill" || k === "set") for (const q in d.q || {}) out.push([`${id}|b|${q}|${dev}`, at(2), [d.q[q][0], Math.min(d.q[q][1], d.q[q][0]), d.q[q][2], d.q[q][3], imp ? 1 : 0]]);
    if (k === "set") {
      (d.hist || []).forEach(h => { const u = next(); out.push([`${id}|h|${u}`, u, { h, imp: imp ? 1 : 0 }]); });
      const a = d.ans || "", some = /[アイウエ]/.test(a), last = d.hist?.[d.hist.length - 1], A = next();
      if (d.done && a) { const u = stamp(dayMs(last?.d) + n++, dev); out.push([`${id}|g|${u}`, u, { att: A, a, ok: "", d: 0 }]); }
      else if (some || d.t0) { const w = at(d.t0 > 100 ? d.t0 : 9); [...a].forEach((c, i) => { if (c !== "-" && i < size(id)) out.push([`${id}|c|${A}|${i}`, w, [c, w]]); }); if (d.t0) out.push([`${id}|t|${A}`, w, [d.t0, w]]); }
    }
    return out;
  }
  // 同期のない版がdocsだけを書き換えていたら、増えた分を項目に直す。id() は新しい時刻印を返す
  const norm = (id, d) => { const c = clean(id, d) || {}, r = {}; for (const k in c) { let v = c[k]; if (k === "ans") v = v.replace(/-+$/, ""); if (v === null || v === "" && k === "ans" || k === "done" && v === false && kindOf(id) === "set" || obj(v) && !Object.keys(v).length || Array.isArray(v) && !v.length) continue; r[k] = v; } return r; };
  const same = (id, a, b) => canon(norm(id, a)) === canon(norm(id, b));
  function absorb(id, now, was, aux, mint) {
    if (same(id, now, was)) return []; const n = norm(id, now), w = norm(id, was), out = [], add = (k, v) => out.push([`${id}|${k}`, v]);
    const a = leaves(id, n), b = leaves(id, w); for (const k in a) if (canon(a[k]) !== canon(b[k])) add("l|" + k, a[k]);
    const x = texts(id, n), y = texts(id, w); for (const f in x) if (x[f] !== (y[f] ?? "")) { const o = aux?.txt?.[f]; add(`m|${f}|${mint()}`, [x[f], o ? { [o.b]: o.w } : {}]); }
    for (const q in n.q || {}) { const [c, ng, , d] = n.q[q], [c0 = 0, ng0 = 0] = w.q?.[q] || [], k = Math.min(c - c0, 500); if (k > 0) { const bad = Math.max(0, Math.min(k, ng - ng0)); for (let i = 0; i < k; i++) add("e|" + mint(), [q, i < bad ? 0 : 1, d]); } }
    if (kindOf(id) === "set") {
      const old = (w.hist || []).map(canon); for (const h of n.hist || []) { const i = old.indexOf(canon(h)); if (i >= 0) old.splice(i, 1); else add("h|" + mint(), { h, imp: 0 }); }
      const s = n.ans || "", s0 = w.ans || "", A = !w.done && aux?.att || mint();
      if (n.done) { if (!w.done || s !== s0) add("g|" + mint(), { att: A, a: s || "-", ok: "", d: 0 }); }
      else if (w.done || s !== s0 || n.t0 !== w.t0) { const base = w.done ? "" : s0; if (w.done) add("n|" + A, 1); for (let i = 0; i < size(id); i++) if ((s[i] || "-") !== (base[i] || "-")) add(`c|${A}|${i}`, s[i] || "-"); if ((n.t0 ?? null) !== (w.done ? null : w.t0 ?? null)) add("t|" + A, n.t0 ?? null); }
    }
    return out;
  }
  // サーバーが受け取れる値か（深さと大きさ）。1つでも断られると同期が進まないので、読み込むファイルの値を先に確かめる
  const deep = (v, n = 0) => n > 5 || v !== null && typeof v === "object" && Object.values(v).some(x => deep(x, n + 1)), fits = v => !deep(v) && JSON.stringify(v).replace(/[^\x20-\x7e]/g, "xxxxxx").length < 390000;
  return { fits, canon, isStamp, ms, stamp, kindOf, clean, flat, fold, fromDoc, absorb, same, mark, DOC, KEY: /^[a-z][\w-]{0,31}\|[a-z]\|[\w.|-]{1,80}$/ };
})();

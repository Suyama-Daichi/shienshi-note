// 過去問の問題文。data/q/ の書き方（build.mjs が QRAW に、図とページの画像の一覧を QIMG に入れる）
//   @3            問3の始まり            空の行  段落の区切り     >文  そのままの字下げで出す行（プログラムなど）
//   |a|!b|        表の1行（!は見出し）    [[説明]]  図（説明は、画像の代わりに読み上げる文）
//   ##ア | イ | ウ | エ   短い選択肢       #文  選択肢（4行）       #T見出し|見出し  と続く4行  表の形の選択肢（見出しは2つ以上）      #F  選択肢は図の中
//   文の中：~{上線} __{下線} X_{下付き} X^{上付き} {分子//分母}。重ねてよい
window.QTEXT = (() => {
  "use strict";
  const RAW = window.QRAW || {}, IMG = window.QIMG || { fig: {}, b: {}, err: {} }, K = "アイウエ", memo = {};
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TAG = { "~{": ["<span class=ov>", "</span>"], "_{": ["<sub>", "</sub>"], "^{": ["<sup>", "</sup>"] };
  function inline(s) {
    let i = 0;
    const end = () => { let d = 1, j = i; for (; j < s.length && d; j++) { if (s[j] === "{") d++; else if (s[j] === "}") d--; } if (d) throw new Error("かっこが閉じていない：" + s); const t = s.slice(i, j - 1); i = j; return t; };
    let out = "";
    while (i < s.length) {
      if (s.startsWith("__{", i)) { i += 3; out += "<u>" + inline(end()) + "</u>"; continue; }
      const t = TAG[s.substr(i, 2)]; if (t) { i += 2; out += t[0] + inline(end()) + t[1]; continue; }
      if (s[i] === "{") { const j = i; i++; const x = end(); let d = 0, c = -1; for (let k = 0; k < x.length - 1; k++) { if (x[k] === "{") d++; else if (x[k] === "}") d--; else if (!d && x[k] === "/" && x[k + 1] === "/") { c = k; break; } } if (c < 0) { out += "{"; i = j + 1; continue; } out += `<span class=fn><span>${inline(x.slice(0, c))}</span><span class=vh>／</span><span>${inline(x.slice(c + 2))}</span></span>`; continue; }
      out += esc(s[i++]);
    }
    return out;
  }
  const cells = l => l.split("|");
  function one(id, L) {
    const out = [], q = { html: "", kind: "", opts: null, head: null }; let p = [], tb = [], pre = [], o = null, n = 0;
    const flush = () => { if (p.length) out.push(`<p>${p.join("<br>")}</p>`); if (tb.length) out.push(`<div class="ft"><table>${tb.join("")}</table></div>`); if (pre.length) out.push(`<pre>${pre.join("\n")}</pre>`); p = []; tb = []; pre = []; };
    for (const l of L) {
      if (o) { if (!l) continue; if (q.kind === "table") o.push(cells(l).map(inline)); else if (l[0] === "#") o.push(inline(l.slice(1))); else throw new Error(id + " 選択肢の後に文がある：" + l); continue; }
      if (l.startsWith("##")) { flush(); q.kind = "short"; o = l.slice(2).split(" | ").map(x => inline(x.trim())); continue; }
      if (l.startsWith("#T") && l.includes("|")) { flush(); q.kind = "table"; q.head = cells(l.slice(2).trim()).map(inline); o = []; continue; }
      if (l === "#F") { flush(); q.kind = "fig"; o = []; continue; }
      if (l[0] === "#") { flush(); q.kind = "long"; o = [inline(l.slice(1))]; continue; }
      const f = /^\[\[(.*)\]\]$/.exec(l);
      if (f) { flush(); const m = IMG.fig[id + (n ? "-" + (n + 1) : "")]; n++; if (!m) throw new Error(id + " 図がない"); out.push(`<div class="qf">${img(m, f[1], m[1] > 520 ? ` style="min-width:${Math.round(m[1] * .62)}px"` : "")}</div>`); continue; }
      if (l[0] === "|") { if (p.length || pre.length) flush(); const c = l.slice(1).replace(/\|$/, "").split("|"); tb.push(`<tr>${c.map(x => x[0] === "!" ? `<th>${inline(x.slice(1))}</th>` : `<td>${inline(x)}</td>`).join("")}</tr>`); continue; }
      if (l[0] === ">") { if (p.length || tb.length) flush(); pre.push(esc(l.slice(1))); continue; }
      if (tb.length || pre.length) flush();
      if (!l) { flush(); continue; }
      p.push(inline(l));
    }
    flush();
    if (!o || q.kind !== "fig" && (o.length !== 4 || o.some(x => !x.length)) || q.kind === "table" && o.some(x => x.length !== q.head.length)) throw new Error(id + " 選択肢が4つそろっていない");
    q.opts = o; q.html = out.join(""); return q;
  }
  const img = ([f, w, h], alt, more = "") => `<img${more} src="${esc(f)}" width="${w}" height="${h}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
  const load = s => memo[s] ||= (() => { const r = {}; let n = 0, b = []; const put = () => { if (n) r[n] = one(s + "-" + n, b); }; for (const l of (RAW[s] || "").split("\n")) { const m = /^@(\d+)$/.exec(l); if (m) { put(); n = +m[1]; b = []; } else b.push(l.trimEnd()); } put(); return r; })();
  const get = (s, n) => load(s)[n] || null;
  // 選択肢の並び。atr(i) はボタンの属性、cls(i) は色分け、note(i) は「正解」などの印
  function opts(q, atr, cls = () => "", note = () => "") {
    const c = q.kind === "table" ? q.head.length : 0, b = (i, x) => `<button class="opt ${cls(i)}" ${atr(i)}><b>${K[i]}</b>${x}${note(i)}</button>`;
    if (q.kind === "fig") return `<div class="opts pk">${[0, 1, 2, 3].map(i => b(i, "")).join("")}</div>`;
    if (c) return `<div class="opts ot" style="--c:${c}"><div class="oh" aria-hidden="true"><span></span><span class="oc">${q.head.map(h => `<span>${h}</span>`).join("")}</span></div>${q.opts.map((x, i) => b(i, `<span class="oc">${x.map((v, j) => `<span><span class="vh">${q.head[j]}：</span>${v}</span>`).join("")}</span>`)).join("")}</div>`;
    return `<div class="opts">${q.opts.map((x, i) => b(i, `<span>${x}</span>`)).join("")}</div>`;
  }
  // 押せない形の選択肢（解説の中で見返すとき）
  const list = q => q.kind === "fig" ? "" : q.kind === "table" ? `<div class="ft"><table><tr><th></th>${q.head.map(h => `<th>${h}</th>`).join("")}</tr>${q.opts.map((x, i) => `<tr><th>${K[i]}</th>${x.map(v => `<td>${v}</td>`).join("")}</tr>`).join("")}</table></div>` : `<ul class="ol">${q.opts.map((x, i) => `<li><b>${K[i]}</b><span>${x}</span></li>`).join("")}</ul>`;
  // 科目Bのページ。t は回、n は問の番号
  const pages = (t, n) => IMG.b[t]?.[n - 1] || [], err = (t, n) => IMG.err[t + "-" + n] || "";
  return { get, load, opts, list, img, pages, err, files: () => [...Object.values(IMG.fig), ...Object.values(IMG.b).flat(2)].map(x => x[0]).filter(x => typeof x === "string") };
})();

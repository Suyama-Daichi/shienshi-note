// 図入りの詳しい解説。文と図は、下の決まりで書いた文字データ（data-ex-*.js）から組み立てる。画像は使わない
//   ## 番号 正解 見出し    1問の始まり（過去問は見出しを省く）
//   ふつうの行            本文（**太字**）
//   @図の種類 題|設定      図。空行まで。行の頭の * は目立たせる印、x は「だめ」の印
//   ア 説明               選択肢ごとの説明
//   ! 文                  覚えておくこと
window.EXPLAIN = (() => {
  "use strict";
  const RAW = {}, K = "アイウエ", esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const txt = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"), num = s => { const n = parseFloat(s); if (!Number.isFinite(n)) throw new Error("数ではない: " + s); return n; };
  // 行の頭の印を外す
  const flag = s => { const m = /^(\*|x )\s*/.exec(s); return m ? [s.slice(m[0].length), m[1] === "*" ? " hi" : " no"] : [s, ""]; };
  const pair = s => { const i = s.indexOf(" / "); return i < 0 ? [s.trim(), ""] : [s.slice(0, i).trim(), s.slice(i + 3).trim()]; };
  const box = (s, tag = "div") => { const [a, c] = flag(s), [t, n] = pair(a); return `<${tag} class="fb${c}">${txt(t)}${n ? `<small>${txt(n)}</small>` : ""}</${tag}>`; };
  const W = 320, T = (x, y, s, o = "") => `<text x="${x}" y="${y}" ${o}>${esc(s)}</text>`, svg = (h, body, t) => `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(t)}">${body}</svg>`;
  const wide = s => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 0x2e80 ? .56 : 1), 0); // 全角1文字を1とした長さ
  const near = (x, w) => x - w / 2 < 2 ? [2, "start"] : x + w / 2 > W - 2 ? [W - 2, "end"] : [x, "middle"];
  const label = (x, y, s, c = "") => { const [a, k] = near(x, wide(s) * 11.5); return T(a, y, s, `text-anchor="${k}" class="${c}"`); };
  const tick = max => { const p = 10 ** Math.floor(Math.log10(max)); return [1, 2, 2.5, 5, 10].map(k => k * p / 5).find(s => max / s <= 5) || max; };

  const FIG = {
    // 上から下への流れ。「> 文字」は矢印に添える言葉、「| a ; b」は横に並べる
    flow: ls => { let o = "", arrow = null; ls.forEach((l, i) => { if (l.startsWith(">")) { arrow = l.slice(1).trim(); return; } if (i) o += `<div class="fa"><i></i>${arrow ? `<span>${txt(arrow)}</span>` : ""}</div>`; arrow = null; o += l.startsWith("|") ? `<div class="fr">${l.slice(1).split(" ; ").map(x => box(x.trim())).join("")}</div>` : box(l); }); return `<div class="ff">${o}</div>`; },
    // やり取り。A>B 要求、A>>B 応答、A: その場の処理、-- 区切り
    seq: (ls, [, ...who]) => {
      const n = who.length, at = s => { const i = who.findIndex(w => w === s.trim()); if (i < 0) throw new Error("登場しない人: " + s); return i; };
      const rows = ls.map(l0 => { const [l, c] = flag(l0); if (l.startsWith("--")) return `<div class="sl" style="grid-column:1/-1">${txt(l.slice(2).trim())}</div>`;
        const m = /^([^>:]+?)(>>?)([^\s]+)\s+(.*)$/.exec(l); if (m && who.includes(m[1].trim()) && who.includes(m[3])) { const a = at(m[1]), b = at(m[3]); return `<div class="sm${c}${m[2] === ">>" ? " re" : ""}${b < a ? " lt" : ""}" style="grid-column:${Math.min(a, b) + 1}/${Math.max(a, b) + 2};--n:${Math.abs(a - b) + 1}"><span>${txt(m[4])}</span><i></i></div>`; }
        const k = l.indexOf(":"); if (k < 0) throw new Error("読めない行: " + l); const a = at(l.slice(0, k)), s = l.slice(k + 1).trim(), lo = Math.max(0, Math.min(n - 2, a - (a === n - 1 ? 1 : 0))); return `<div class="sn${c}" style="grid-column:${n > 2 ? `${lo + 1}/${lo + 3}` : a + 1}">${n > 2 ? `<b>${esc(who[a])}</b>　` : ""}${txt(s)}</div>`; });
      return `<div class="fs" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${who.map(w => `<div class="sw">${esc(w)}</div>`).join("")}${rows.join("")}</div>`;
    },
    table: ls => { const r = ls.map(l => l.split("|").map(x => x.trim())), n = r[0].length; if (r.some(x => x.length !== n)) throw new Error("表の列の数が違う"); return `<div class="ft"><table>${r.map((x, i) => `<tr>${x.map(c => { const [s, k] = flag(c), t = i ? "td" : "th"; return `<${t} class="${k.trim()}">${txt(s)}</${t}>`; }).join("")}</tr>`).join("")}</table></div>`; },
    layers: ls => `<div class="fl">${ls.map(l => box(l)).join("")}</div>`,
    // 領域。[名前] 中身 ; 中身。「> 文字」は境目に置くもの
    zones: ls => `<div class="fz">${ls.map(l => { if (l.startsWith(">")) return `<div class="zb"><span>${txt(l.slice(1).trim())}</span></div>`; const m = /^(\*|x )?\s*\[(.+?)\]\s*(.*)$/.exec(l); if (!m) throw new Error("読めない行: " + l); return `<div class="zo${m[1] === "*" ? " hi" : m[1] ? " no" : ""}"><b>${txt(m[2])}</b><div class="fr">${m[3].split(" ; ").filter(Boolean).map(x => box(x.trim())).join("")}</div></div>`; }).join("")}</div>`,
    quad: (ls, [, l, r, t, b]) => { if (ls.length !== 4) throw new Error("4マスではない"); return `<div class="fq"><i></i><em>${txt(l)}</em><em>${txt(r)}</em><em>${txt(t)}</em>${box(ls[0])}${box(ls[1])}<em>${txt(b)}</em>${box(ls[2])}${box(ls[3])}</div>`; },
    bars: (ls, [, unit = ""]) => { const r = ls.map(l => { const [s, c] = flag(l), m = /^(.*\S)\s+(-?[\d.]+)(?:\s+\/\s+(.*))?$/.exec(s); if (!m) throw new Error("読めない行: " + l); return [m[1], num(m[2]), c, m[3] || ""]; }), max = Math.max(...r.map(x => Math.abs(x[1]))) || 1; return `<div class="fh">${r.map(([s, v, c, n]) => `<div class="${c.trim()}"><span>${txt(s)}</span><span>${v.toLocaleString("ja-JP")}${esc(unit)}${n ? `　${txt(n)}` : ""}</span><p><i style="width:${Math.abs(v) / max * 100}%"></i></p></div>`).join("")}</div>`; },
    // 横の帯。名前 始め 終わり（いくつでも）
    gantt: (ls, [t, max, unit = ""]) => { max = num(max); const L = 92, R = W - 8, x = v => L + (R - L) * v / max, st = tick(max); let y = 8, o = ""; for (const l of ls) { const [s, c] = flag(l), p = s.trim().split(/\s+/), nm = p.shift(), v = p.map(num); if (v.length % 2 || !v.length || v.some(a => a < 0 || a > max)) throw new Error("帯の範囲: " + l); o += T(L - 6, y + 14, nm, 'text-anchor="end"'); for (let i = 0; i < v.length; i += 2) o += `<rect x="${x(v[i])}" y="${y + 2}" width="${Math.max(1.5, x(v[i + 1]) - x(v[i]))}" height="16" rx="2" class="sb${c}"/>`; y += 24; }
      let g = ""; for (let v = 0; v <= max + 1e-9; v += st) g += `<line x1="${x(v)}" x2="${x(v)}" y1="4" y2="${y}" class="gl"/>` + label(x(v), y + 14, String(+v.toFixed(2)), "mu"); return svg(y + (unit ? 32 : 20), g + o + (unit ? T(R, y + 28, unit, 'text-anchor="end" class="mu"') : ""), t); },
    tree: ls => { const it = ls.map(l => [/^ */.exec(l)[0].length / 2, l.trim()]); let i = 0; const kids = d => { let o = ""; while (i < it.length && it[i][0] === d) { const s = it[i++][1]; o += `<li>${box(s, "span")}${i < it.length && it[i][0] === d + 1 ? kids(d + 1) : ""}</li>`; } if (i < it.length && it[i][0] > d) throw new Error("字下げが深すぎる: " + it[i][1]); return `<ul>${o}</ul>`; }; return `<div class="fe">${kids(0)}</div>`; },
    // 点と矢印。n 名前 x y 文字、e 元 先 文字（末尾 ~ は破線、^ は上に曲げる、_ は下に曲げる）。xは0〜320
    net: (ls, [t, h]) => { const N = {}, E = []; for (const l0 of ls) { const [l, c] = flag(l0), p = l.split(/\s+/); if (p[0] === "n") { const s = p.slice(4).join(" ") || p[1]; N[p[1]] = { x: num(p[2]), y: num(p[3]), s, c, r: Math.max(15, wide(s) * 6.2 + 7) }; } else if (p[0] === "e") { let s = p.slice(3).join(" "), k = ""; const m = /\s?([~^_])$/.exec(s); if (m) { k = m[1]; s = s.slice(0, -m[0].length); } E.push([p[1], p[2], s, k, c]); } else throw new Error("読めない行: " + l0); }
      let o = ""; for (const [a, b, s, k, c] of E) { const A = N[a], B = N[b]; if (!A || !B) throw new Error("ない点: " + a + b); let mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2; if (a === b) { o += `<path d="M${A.x - 9} ${A.y - 14}C${A.x - 26} ${A.y - 46} ${A.x + 26} ${A.y - 46} ${A.x + 9} ${A.y - 15}" class="ed${c}" marker-end="url(#ah)"/>` + label(A.x, A.y - 41, s); continue; }
          const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy), q = k === "^" ? -1 : k === "_" ? 1 : 0, g = 34 * (dx < 0 ? -q : q), cx = mx - dy / d * g, cy = my + dx / d * g; const edge = (P, x, y) => { const ux = x - P.x, uy = y - P.y, f = Math.min(P.r / (Math.abs(ux) || 1e-6), 14 / (Math.abs(uy) || 1e-6)); return [P.x + ux * f, P.y + uy * f]; };
          const [x1, y1] = edge(A, q ? cx : B.x, q ? cy : B.y), [x2, y2] = edge(B, q ? cx : A.x, q ? cy : A.y); o += `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}${q ? `Q${cx.toFixed(1)} ${cy.toFixed(1)} ` : "L"}${x2.toFixed(1)} ${y2.toFixed(1)}" class="ed${c}${k === "~" ? " da" : ""}" marker-end="url(#ah)"/>`; if (s) { const lx = q ? (mx + cx) / 2 : mx, ly = q ? (my + cy) / 2 : my, w = wide(s) * 11.5 + 4, [ax, an] = near(lx, w); o += `<rect x="${an === "start" ? 0 : an === "end" ? W - w : lx - w / 2}" y="${ly - 8}" width="${w}" height="15" class="bg"/>` + T(ax, ly + 4, s, `text-anchor="${an}"`); } }
      for (const k in N) { const p = N[k]; if (p.x - p.r < 0 || p.x + p.r > W || p.y < 14 || p.y + 14 > num(h)) throw new Error("点がはみ出す: " + k); o += `<rect x="${p.x - p.r}" y="${p.y - 14}" width="${p.r * 2}" height="28" rx="14" class="nd${p.c}"/>` + T(p.x, p.y + 4, p.s, 'text-anchor="middle"'); } return svg(num(h), o, t); },
    // グラフ。line x,y x,y / 名前、pt x,y / 名前（左上に書く。末尾 > なら右上）、v x / 名前、h y / 名前
    plot: (ls, [t, xl, yl, xm, ym]) => { xm = num(xm); ym = num(ym); const L = 40, B = 168, R = W - 12, U = 20, X = v => L + (R - L) * v / xm, Y = v => B - (B - U) * v / ym; let o = "", sx = tick(xm), sy = tick(ym); for (let v = 0; v <= xm + 1e-9; v += sx) o += label(X(v), B + 15, String(+v.toFixed(3)), "mu"); for (let v = sy; v <= ym + 1e-9; v += sy) o += `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/>` + T(L - 5, Y(v) + 4, String(+v.toFixed(3)), 'text-anchor="end" class="mu"'); o += `<path d="M${L} ${U - 6}V${B}H${R}" class="ax"/>` + T(4, 11, yl, 'class="mu"') + T(R, B + 30, xl, 'text-anchor="end" class="mu"');
      for (const l of ls) { const [s0, c] = flag(l), [s, nm] = pair(s0), p = s.split(/\s+/), k = p.shift(), xy = p.map(q => q.split(",").map(num)), ok = xy.every(([a, b]) => a >= 0 && a <= (k === "h" ? ym : xm) && (b === undefined || b >= 0 && b <= ym)); if (!ok) throw new Error("グラフの外: " + l); if (k === "line") { o += `<path d="M${xy.map(([a, b]) => X(a).toFixed(1) + " " + Y(b).toFixed(1)).join("L")}" class="ln${c}"/>`; if (nm) { const e = xy[xy.length - 1]; o += label(X(e[0]) - 4, Math.max(U + 2, Y(e[1]) - 7), nm, c.trim()); } } else if (k === "pt") o += `<circle cx="${X(xy[0][0])}" cy="${Y(xy[0][1])}" r="4.5" class="dot${c}"/>` + (() => { const r = / >$/.test(nm), t = nm.replace(/ >$/, ""), x = X(xy[0][0]), y = Y(xy[0][1]), w = wide(t) * 11.5; return !r && x - 9 - w > L ? T(x - 9, y - 4, t, `text-anchor="end" class="${c.trim()}"`) : r && x + 9 + w < W ? T(x + 9, y - 4, t, `class="${c.trim()}"`) : label(x, y - 9, t, c.trim()); })(); else if (k === "v") o += `<line x1="${X(xy[0][0])}" x2="${X(xy[0][0])}" y1="${U}" y2="${B}" class="gd${c}"/>` + label(X(xy[0][0]), U - 3, nm, c.trim()); else if (k === "h") o += `<line y1="${Y(xy[0][0])}" y2="${Y(xy[0][0])}" x1="${L}" x2="${R}" class="gd${c}"/>` + T(R, Y(xy[0][0]) - 5, nm, `text-anchor="end" class="${c.trim()}"`); else throw new Error("読めない行: " + l); } return svg(B + 36, o, t); },
    // 0と1の波形
    wave: (ls, [t]) => { let y = 6, o = ""; const n = Math.max(...ls.map(l => flag(l)[0].trim().split(/\s+/).pop().length)), L = 92, s = (W - L - 6) / n; for (const l of ls) { const [a, c] = flag(l), p = a.trim().split(/\s+/), b = p.pop(); if (!/^[01]+$/.test(b)) throw new Error("波形: " + l); let d = `M${L} ${b[0] === "1" ? y + 4 : y + 24}`; [...b].forEach((v, i) => { d += `V${v === "1" ? y + 4 : y + 24}H${(L + s * (i + 1)).toFixed(1)}`; }); o += T(L - 6, y + 19, p.join(" "), 'text-anchor="end"') + `<path d="${d}" class="ln${c}"/>`; y += 34; } for (let i = 0; i <= n; i++) o = `<line x1="${L + s * i}" x2="${L + s * i}" y1="4" y2="${y}" class="gl"/>` + o; return svg(y + 4, o, t); },
    // 二つの円。塗る所：a（Aだけ） b（Bだけ） ab（重なり） out（外）
    venn: (ls, [t, a, b]) => { const hi = new Set(ls.join(" ").split(/\s+/)); for (const x of hi) if (!["a", "b", "ab", "out", "none"].includes(x)) throw new Error("ベン図: " + x); const f = k => hi.has(k) ? "vh" : "vn", A = "M160 38.4A60 60 0 1 0 160 141.6A60 60 0 0 1 160 38.4Z", B = "M160 38.4A60 60 0 1 1 160 141.6A60 60 0 0 0 160 38.4Z", AB = "M160 38.4A60 60 0 0 1 160 141.6A60 60 0 0 1 160 38.4Z"; return svg(180, `<rect x="20" y="8" width="280" height="164" rx="4" class="${f("out")}"/><path d="${A}" class="${f("a")}"/><path d="${B}" class="${f("b")}"/><path d="${AB}" class="${f("ab")}"/>` + T(98, 95, a, 'text-anchor="middle"') + T(222, 95, b, 'text-anchor="middle"'), t); },
    calc: ls => `<ol class="fc">${ls.map(l => { const [s, c] = flag(l), [a, n] = pair(s); return `<li class="${c.trim()}">${txt(a)}${n ? `<small>${txt(n)}</small>` : ""}</li>`; }).join("")}</ol>`,
    // 並んだマス（配列、パケット、待ち行列）。名前: a|b|*c
    cells: ls => `<div class="fm">${ls.map(l => { const m = /^([^:|]*):\s*(.*)$/.exec(l); const [n, s] = m ? [m[1].trim(), m[2]] : ["", l]; return `<div>${n ? `<span>${txt(n)}</span>` : ""}<p>${s.split("|").map(c => { const [a, k] = flag(c.trim()); return `<i class="${k.trim()}">${txt(a) || "&nbsp;"}</i>`; }).join("")}</p></div>`; }).join("")}</div>`
  };

  const fig = (kind, head, ls) => { const o = head.split("|").map(s => s.trim()), f = FIG[kind]; if (!f) throw new Error("ない図: " + kind); if (!ls.length) throw new Error("空の図"); return `<figure class="fig"><figcaption>${txt(o[0])}</figcaption>${f(ls, o)}</figure>`; };
  // 1問分の文字データ → { a: 正解, html, figs: 図の種類, opts: 説明のある選択肢 }
  function parse(raw) {
    const ls = raw.split("\n"), hd = ls.shift().trim(), a = hd[0], title = hd.slice(1).trim(), out = [], ops = [], tips = [], figs = []; for (let i = 0; i < ls.length; i++) {
      const l = ls[i].replace(/\s+$/, ""), t = l.trim(); if (!t) continue; let m;
      if (m = /^@(\w+)\s+(.+)$/.exec(t)) { const b = []; while (i + 1 < ls.length && ls[i + 1].trim()) b.push(ls[++i].replace(/\s+$/, "")); figs.push(m[1]); out.push(fig(m[1], m[2], m[1] === "tree" ? b : b.map(x => x.trim()))); }
      else if (m = /^([アイウエ]) (.+)$/.exec(t)) ops.push([m[1], m[2]]); else if (t.startsWith("! ")) tips.push(t.slice(2)); else out.push(`<p>${txt(t)}</p>`); }
    return { a, title, figs, opts: ops.map(x => x[0]), html: out.join("") + (ops.length ? `<h3>選択肢ごとに</h3><dl class="exo">${ops.map(([k, s]) => `<div class="${k === a ? "ok" : ""}"><dt>${k}${k === a ? "<small>正解</small>" : ""}</dt><dd>${txt(s)}</dd></div>`).join("")}</dl>` : "") + (tips.length ? `<div class="box tip"><b>覚えておくこと</b>${tips.map(txt).join("<br>")}</div>` : "") };
  }
  return {
    // pre: 番号の前に付ける名前（過去問は「r07a-a1-」）
    add(pre, s) { for (const x of s.split(/^## /m).slice(1)) { const i = x.indexOf(" "), id = pre + x.slice(0, i); if (RAW[id]) throw new Error("重なり: " + id); RAW[id] = x.slice(i + 1); } },
    has: id => id in RAW, ids: () => Object.keys(RAW), get: id => parse(RAW[id])
  };
})();

// 過去問を解く画面の電卓。右下のボタンで開閉する。閉じても、画面を移っても、アプリを開き直しても、計算の途中と結果は残る（この端末だけ。同期はしない）
// 式 x は文字の並び。0-9 . + − × ÷ ( ) と、前の答えを表す A だけを使う。掛け算と割り算、かっこを先に計算する
window.CALC = (() => {
  "use strict";
  const KEY = "shienshi-note:calc", $ = s => document.querySelector(s), box = $("#calc"), fab = $("#calcb"), OPS = "+−×÷";
  let s = { open: false, x: "", a: 0, h: "", fin: false, bad: false };
  try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && /^[0-9.+−×÷()A]{0,80}$/.test(j.x) && Number.isFinite(j.a)) s = { open: !!j.open, x: j.x, a: j.a, h: String(j.h || "").slice(0, 400), fin: !!j.fin, bad: false }; } catch {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };

  // 計算。できないとき（0で割る、大きすぎる）はnull
  function calc(x, a) {
    const t = x.match(/\d+\.?\d*|\.\d+|[A+−×÷()]/g) || []; let i = 0;
    const atom = () => { const k = t[i++]; if (k === "−") return -atom(); if (k === "(") { const v = sum(); i++; return v; } return k === "A" ? a : k === undefined ? NaN : Number(k); };
    const mul = () => { let v = atom(); while (t[i] === "×" || t[i] === "÷") v = t[i++] === "×" ? v * atom() : v / atom(); return v; };
    const sum = () => { let v = mul(); while (t[i] === "+" || t[i] === "−") v = t[i++] === "+" ? v + mul() : v - mul(); return v; };
    const v = sum(); return Number.isFinite(v) ? v : null;
  }
  const need = x => x.split("(").length - x.split(")").length; // 閉じていないかっこの数
  const whole = x => { x = x.replace(/[+−×÷(]+$/, ""); return x + ")".repeat(Math.max(0, need(x))); };
  // 表示。計算の誤差（0.1＋0.2など）が見えないよう、12桁に丸める。整数の部分は3桁ごとに区切る
  const comma = n => n.replace(/^-?\d+/, d => d.replace(/\B(?=(\d{3})+$)/g, ",")).replace("-", "−");
  const num = v => { const r = Number(v.toPrecision(12)), [m, e] = String(r).split("e"); return comma(m) + (e ? "×10^" + e.replace("+", "").replace("-", "−") : ""); };
  const text = x => x.replace(/\d+\.?\d*/g, comma).replace(/([+×÷]|(?<=[\d.)A])−)/g, " $1 ").replace("A", () => s.a < 0 && x.length > 1 ? `(${num(s.a)})` : num(s.a));

  function press(k) {
    const last = s.x.at(-1) || "", cur = /(\d*\.?\d*)$/.exec(s.x)[1]; s.bad = false;
    if (k === "C") s = { ...s, x: "", h: "", fin: false };
    else if (k === "⌫") { if (s.fin) { s.x = ""; s.h = ""; s.fin = false; } else s.x = s.x.slice(0, -1); }
    else if (k === "=") {
      const x = whole(s.x); if (s.fin || !x) return draw();
      const v = calc(x, s.a); if (v === null) { s.bad = true; return draw(); }
      s.h = text(x) + " ="; s.a = v; s.x = "A"; s.fin = true;
    } else if (s.x.length >= 80) return draw();
    else {
      if (s.fin) { if (!OPS.includes(k)) { s.x = ""; } s.h = ""; s.fin = false; return press(k); } // 答えの後：演算子なら続きの計算、数字なら新しい計算
      if (/\d/.test(k)) { if (last === "A" || last === ")") s.x += "×"; if (cur.replace(".", "").length < 12) s.x = (cur === "0" ? s.x.slice(0, -1) : s.x) + k; }
      else if (k === ".") { if (last === "A" || last === ")") s.x += "×"; if (!cur.includes(".")) s.x += cur ? "." : "0."; }
      else if (k === "(") s.x += (/[\d.A)]/.test(last) ? "×" : "") + "(";
      else if (k === ")") { if (need(s.x) > 0 && /[\d.A)]/.test(last)) s.x += ")"; }
      else if (k === "−") s.x = (/[+−]$/.test(s.x) ? s.x.slice(0, -1) : s.x) + "−"; // ×や÷、かっこの後の−は、負の数の印
      else { const y = s.x.replace(/[+−×÷]+$/, ""); if (y && !y.endsWith("(")) s.x = y + k; }
    }
    draw();
  }
  function draw() {
    const x = whole(s.x), v = s.fin || !/[+−×÷]/.test(x) ? null : calc(x, s.a);
    $("#calch").textContent = s.bad ? "計算できない（0で割ったか、大きすぎる）" : s.fin ? s.h : v === null ? "" : "= " + num(v);
    const o = $("#calcx"); o.textContent = s.x ? text(s.x) : "0"; o.scrollLeft = o.scrollWidth; keep();
  }
  function flip(open) { s.open = open; show(!fab.hidden); keep(); }
  // 解く画面だけに出す。開いている間は、隠れた解答欄まで動かせるように、画面の下に余白を足す
  function show(on) {
    fab.hidden = !on; box.hidden = !on || !s.open; document.body.classList.toggle("calc", on); document.body.classList.toggle("calcopen", on && s.open);
    fab.setAttribute("aria-expanded", String(s.open)); fab.setAttribute("aria-label", s.open ? "電卓を閉じる" : "電卓を開く"); if (!box.hidden) draw();
  }
  box.addEventListener("click", e => { const b = e.target.closest("button"); if (b) press(b.dataset.k); });
  fab.addEventListener("click", () => flip(!s.open));
  // キーボードがある端末。電卓のボタンを押した後は、キーでも打てる
  const MAP = { "*": "×", "x": "×", "/": "÷", "-": "−", "Enter": "=", "Backspace": "⌫", "Delete": "C" };
  box.addEventListener("keydown", e => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === "Escape") { flip(false); fab.focus(); return; } const k = MAP[e.key] || e.key; if (k.length === 1 && "0123456789.+−×÷()=⌫C".includes(k)) { e.preventDefault(); press(k); } });
  return { show };
})();

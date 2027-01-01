// 待っている間の表示。回る印と言葉を、画面の下寄りに出す。何が重なっても、全部が終わるまで消さない
// 動きはCSSのtransformとopacityだけ。計算で画面の処理が詰まっている間も止まらない。すぐ終わる処理では、CSSの遅れ（.15秒）で見えないうちに消える
window.BUSY = (() => {
  "use strict";
  const el = document.querySelector("#busy"), tx = el.querySelector("span"), on = [];
  const show = () => { const t = on.at(-1); if (t) { tx.textContent = t.s; if (el.hidden) { el.hidden = false; try { el.showPopover?.(); } catch {} } } else if (!el.hidden) { try { el.hidePopover?.(); } catch {} el.hidden = true; } };
  // 始める。返ってきた関数を呼ぶと終わる。maxを渡すと、呼ばれなくてもその時間で終わる
  const start = (s, max = 0) => { const t = { s }; on.push(t); show(); const end = () => { clearTimeout(t.t); const i = on.indexOf(t); if (i >= 0) { on.splice(i, 1); show(); } }; if (max) t.t = setTimeout(end, max); return end; };
  const run = async (s, fn) => { const end = start(s); try { return await fn(); } finally { end(); } };
  return { start, run };
})();

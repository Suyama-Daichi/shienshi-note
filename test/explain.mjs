// 詳しい解説の点検：書き方の誤り、正解との食い違い、説明の抜け、図のない問題を探す
import vm from "node:vm"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), D = path.join(here, "../data"), w = {}; w.window = w; vm.createContext(w); const run = f => vm.runInContext(fs.readFileSync(f, "utf8"), w, f);
for (const f of ["data-sets1.js", "data-sets2.js", "data-drill-past.js", "data-drill-own.js"]) run(path.join(D, f)); run(path.join(here, "../src/explain.js"));
const files = fs.readdirSync(D).filter(f => /^data-ex-/.test(f)); for (const f of files) run(path.join(D, f));
const E = w.EXPLAIN, want = {}, bad = [], n = {}; for (const s in w.SETS) w.SETS[s].q.forEach((q, i) => want[`${s}-${i + 1}`] = w.SETS[s].ans[i]); for (const q of [...w.PAST, ...w.OWN]) want[q.id] = "アイウエ"[q.a];
for (const id of E.ids()) { try { const x = E.get(id), say = m => bad.push(`${id}: ${m}`), t = x.html.replace(/<[^>]+>/g, ""); if (!(id in want)) { say("ない問題"); continue; } if (x.a !== want[id]) say(`正解が違う（解説 ${x.a}、公式 ${want[id]}）`); if (!/^(p|o)-/.test(id) === !!x.title) say("見出し"); if (!x.figs.length) say("図がない"); x.figs.forEach(f => n[f] = (n[f] || 0) + 1);
  if (new Set(x.opts).size !== x.opts.length) say("選択肢の説明が重なる"); if (x.opts.length && x.opts.join("") !== "アイウエ") say("選択肢の説明が足りない: " + x.opts.join("")); if (!/class="box tip"/.test(x.html)) say("覚えておくこと"); if (t.length < 160) say("短い " + t.length); if (/undefined|NaN|\*\*|@\w+ /.test(t)) say("書き方: " + /.{0,12}(undefined|NaN|\*\*|@\w+ ).{0,12}/.exec(t)[0]); } catch (e) { bad.push(`${id}: ${e.message}`); } }
const miss = Object.keys(want).filter(i => !E.has(i)), g = {}; for (const i of miss) { const k = i.replace(/-\d+$/, "").replace(/^p-.*/, "演習（過去問）").replace(/^o$/, "演習（自作）"); g[k] = (g[k] || 0) + 1; }
console.log(`解説 ${E.ids().length} / ${Object.keys(want).length}問、図 ${JSON.stringify(n)}`); if (miss.length) console.log("まだない: " + JSON.stringify(g)); bad.forEach(b => console.log("NG " + b));
if (bad.length || process.env.ALL && miss.length) { console.log("直す所がある"); process.exitCode = 1; } else console.log("ok  書いてある解説は、公式の正解と合い、図と説明がそろっている");

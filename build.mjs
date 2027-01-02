// 使い方：node build.mjs [問題データのフォルダ]。src/ と data/ から、置くだけで動く dist/ を作る
import fs from "node:fs"; import path from "node:path"; import { createHash } from "node:crypto"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, "src"), out = process.env.OUT || path.join(here, "dist"), data = process.argv[2] || path.join(here, "data");
const DATA = ["data-sets1.js", "data-sets2.js", "data-drill-past.js", "data-drill-own.js", "data-notes.js", "data-plan.js"], CODE = ["busy.js", "calc.js", "explain.js", "qtext.js", "merge.js", "store.js", "sync.js", "pwa.js", "app.js", "manifest.json", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-180.png"];
const hash = (b, a = "sha256", e = "base64") => createHash(a).update(b).digest(e), files = {};
const EX = fs.readdirSync(data).filter(f => /^data-ex-[\w-]+\.js$/.test(f)).sort(); // 詳しい解説
for (const f of [...DATA, ...EX]) files[f] = fs.readFileSync(path.join(data, f));
// 過去問の問題文と、図・科目Bのページの画像。画像は名前に中身の印を付け、中身が同じなら次の版でも取り直さない
const txt = {}, imgs = {}, ids = { fig: {}, b: {}, err: {} }, qd = path.join(data, "q"), idir = path.join(data, "img");
for (const f of fs.readdirSync(qd).filter(f => f.endsWith(".txt")).sort()) txt[f.slice(0, -4)] = fs.readFileSync(path.join(qd, f), "utf8").trim();
const image = (d, n) => { const b = fs.readFileSync(path.join(idir, d, n + ".png")), f = `img/${n}-${hash(b, "sha256", "hex").slice(0, 8)}.png`; imgs[f] = b; return [f, b.readUInt32BE(16), b.readUInt32BE(20)]; };
for (const f of fs.readdirSync(path.join(idir, "fig")).sort()) ids.fig[f.slice(0, -4)] = image("fig", f.slice(0, -4));
const B = JSON.parse(fs.readFileSync(path.join(qd, "b.json"), "utf8")); ids.err = B.err; delete B.err;
for (const t in B) ids.b[t] = B[t].map(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => [...image("b", `${t}-${String(a + i).padStart(2, "0")}`), a + i]));
files["data-q.js"] = Buffer.from(`window.QRAW = ${JSON.stringify(txt)};\nwindow.QIMG = ${JSON.stringify(ids)};\n`);
for (const f of CODE) files[f] = fs.readFileSync(path.join(src, f));
const html = fs.readFileSync(path.join(src, "index.html"), "utf8").replace("<!--EX-->", EX.map(f => `<script src="${f}"></script>`).join("\n")), sw = fs.readFileSync(path.join(src, "sw.js"), "utf8");
const all = createHash("sha256"); for (const f of Object.keys(files).sort()) all.update(f + hash(files[f])); all.update(html).update(sw).update(fs.readFileSync(path.join(here, "server/server.py")));
const version = all.digest("hex").slice(0, 10);
const index = Buffer.from(html.replace("/*VERSION*/", version));
const list = { "./": index, ...files };
const swOut = sw.replace('"/*VERSION*/"', JSON.stringify(version)).replace("{/*FILES*/}", JSON.stringify(Object.fromEntries(Object.entries(list).map(([f, b]) => [f, "sha256-" + hash(b)])), null, 2)).replace("{/*IMGS*/}", JSON.stringify(Object.fromEntries(Object.entries(imgs).map(([f, b]) => [f, "sha256-" + hash(b)])), null, 1));
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, "icons"), { recursive: true });
fs.mkdirSync(path.join(out, "img")); for (const f in { ...files, ...imgs }) fs.writeFileSync(path.join(out, f), files[f] || imgs[f]);
fs.writeFileSync(path.join(out, "index.html"), index); fs.writeFileSync(path.join(out, "sw.js"), swOut);
const isz = Object.values(imgs).reduce((a, b) => a + b.length, 0), size = Object.values(list).reduce((a, b) => a + b.length, swOut.length);
console.log(`version ${version}  files ${Object.keys(list).length + 1}  ${(size / 1024).toFixed(0)} KB  画像 ${Object.keys(imgs).length}枚 ${(isz / 1024).toFixed(0)} KB`);

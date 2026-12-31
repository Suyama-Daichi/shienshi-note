// 記録の保存先：この端末のブラウザの中（IndexedDB）。1件＝{ id, data }。idとdataの形は、claude.ai版と同じ。
window.STORE = (() => {
  "use strict";
  const NAME = "shienshi-note", obj = x => x && typeof x === "object" && !Array.isArray(x);
  const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = obj(b[k]) && obj(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
  let dbp = null, heard = () => {};
  const ch = "BroadcastChannel" in window ? new BroadcastChannel(NAME) : null;
  if (ch) ch.onmessage = () => heard();
  const open = () => dbp ||= new Promise((ok, ng) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("docs"); r.result.createObjectStore("keep"); };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); dbp = null; }; d.onclose = () => { dbp = null; }; ok(d); };
    r.onerror = () => { dbp = null; ng(r.error); };
    r.onblocked = () => {};
  });
  // 1回の取引の中で読んで書く。書き終わった（oncomplete）ときだけ成功とする
  async function tx(names, mode, fn) {
    const d = await open();
    return new Promise((ok, ng) => {
      let t; try { t = d.transaction(names, mode, { durability: "strict" }); } catch (e) { dbp = null; ng(e); return; }
      let out; const bad = () => { const e = t.error || new Error("abort"); ng(e.name === "QuotaExceededError" ? Object.assign(new Error(e.message), { code: "quota_exceeded" }) : e); };
      t.oncomplete = () => ok(out); t.onabort = bad; t.onerror = () => {};
      fn(t, v => { out = v; });
    });
  }
  const readAll = (s, done) => { const o = {}, c = s.openCursor(); c.onsuccess = () => { const r = c.result; if (!r) return done(o); o[r.key] = r.value; r.continue(); }; };
  const said = v => { ch?.postMessage(1); return v; };
  return {
    merge,
    all: () => tx(["docs"], "readonly", (t, out) => readAll(t.objectStore("docs"), out)),
    patch: (id, p) => tx(["docs"], "readwrite", t => { const s = t.objectStore("docs"), g = s.get(id); g.onsuccess = () => s.put(merge(g.result || {}, p), id); }).then(said),
    // 全部を入れ替える。入れ替える前の記録は、1回分だけ控えに残す
    replace: docs => tx(["docs", "keep"], "readwrite", t => { const s = t.objectStore("docs"); readAll(s, old => { t.objectStore("keep").put({ at: Date.now(), docs: old }, "before"); s.clear(); for (const id in docs) s.put(docs[id], id); }); }).then(said),
    before: () => tx(["keep"], "readonly", (t, out) => { const g = t.objectStore("keep").get("before"); g.onsuccess = () => out(g.result || null); }),
    onOther: fn => { heard = fn; }
  };
})();

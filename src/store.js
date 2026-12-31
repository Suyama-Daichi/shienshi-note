// 記録の保存先：この端末のブラウザの中（IndexedDB）
//   docs … 画面が使う記録。1件＝{ id, data }。idとdataの形は、同期のない版と同じ
//   keep … "before" 入れ替える前の控え、"m:me" この端末の名札と同期の位置、"e:"+鍵 項目、"u:"+鍵 まだ送っていない項目、"x:"+id 画面に添える情報
// 前の版に戻しても開けるように、データベースの版は上げない
window.STORE = (() => {
  "use strict";
  const NAME = "shienshi-note", M = window.MERGE, VIEW = 1; // VIEW: 項目から記録を作る計算を変えたら増やす
  let dbp = null, heard = () => {}, boot = null, clock = 0;
  const six = () => [...crypto.getRandomValues(new Uint8Array(6))].map(x => (x % 36).toString(36)).join("");
  let dev = six(); const tab = six(); // 端末の名札と、この画面の名札。二つの画面が同じ瞬間に解いても、解答の名前が重ならない
  const ch = "BroadcastChannel" in window ? new BroadcastChannel(NAME) : null;
  if (ch) ch.onmessage = () => heard();
  const said = v => { ch?.postMessage(1); return v; };
  // 時刻印。端末の時計が遅れていても、知っている一番新しい印より必ず後にする
  const id = (who = dev) => M.stamp(clock = Math.max(Date.now(), clock + 1), who);
  const open = () => dbp ||= new Promise((ok, ng) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("docs"); r.result.createObjectStore("keep"); };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); dbp = null; }; d.onclose = () => { dbp = null; }; ok(d); };
    r.onerror = () => { dbp = null; ng(r.error); };
    r.onblocked = () => {};
  });
  const rq = r => new Promise((ok, ng) => { r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
  // 1回の取引の中で読んで書く。書き終わった（oncomplete）ときだけ成功とする
  async function tx(mode, fn) {
    const d = await open();
    return new Promise((ok, ng) => {
      let t; try { t = d.transaction(["docs", "keep"], mode, { durability: "strict" }); } catch (e) { dbp = null; ng(e); return; }
      let out, err; t.oncomplete = () => ok(out);
      t.onabort = () => { const e = err || t.error || new Error("abort"); ng(e.name === "QuotaExceededError" ? Object.assign(new Error(e.message), { code: "quota_exceeded" }) : e); };
      fn(t.objectStore("docs"), t.objectStore("keep")).then(v => { out = v; }, e => { err = e; try { t.abort(); } catch {} });
    });
  }
  const from = (p, end = "\uffff") => IDBKeyRange.bound(p, p + end);
  const rows = async (s, r, cut = 0) => { const [k, v] = await Promise.all([rq(s.getAllKeys(r)), rq(s.getAll(r))]); return k.map((x, i) => [x.slice(cut), v[i]]); };
  const entries = async (s, doc) => (await rows(s, from(`e:${doc}|`), doc.length + 3)).map(([k, [t, v]]) => [k, t, v]);
  const write = (s, key, t, v) => { s.put([t, v], "e:" + key); s.put(t, "u:" + key); };
  // 項目から記録を作り直して書く。sayは、書く前の記録が項目と食い違っていたとき（同期のない版が書いたとき）に、増えた分を項目に足す
  async function settle(docs, keep, doc, change) {
    const now = await rq(docs.get(doc)); let e = await entries(keep, doc);
    const was = M.fold(doc, e), more = M.absorb(doc, now || {}, was.doc || {}, was.aux, () => id()); let dirty = false;
    for (const [k, v] of more) { await stampIn(keep, k, v); dirty = true; }
    if (change) dirty = await change() || dirty;
    if (dirty) e = await entries(keep, doc);
    const { doc: d, aux } = dirty ? M.fold(doc, e) : was;
    if (d) docs.put(d, doc); else docs.delete(doc);
    if (aux) keep.put(aux, "x:" + doc); else keep.delete("x:" + doc);
  }
  // 1件の項目に、新しい時刻印を付けて書く
  async function stampIn(keep, key, v) {
    const t = id(), kind = key.split("|")[1];
    if (v !== null && "ctn".includes(kind)) v = [v, t];
    if (v !== null && kind === "m") { const old = await rq(keep.get("e:" + key)); v = [v[0], { ...old?.[1]?.[1], ...v[1] }, t]; }
    write(keep, key, t, v);
  }
  const mine = async keep => { const me = await rq(keep.get("m:me")); clock = Math.max(clock, me?.last || 0); return me; };
  const saveMe = (keep, me) => keep.put({ ...me, last: clock }, "m:me");

  // 最初の1回：今ある記録を項目に直す。2回目から：同期のない版が書き足した分を拾う
  const ready = () => boot ||= tx("readwrite", async (docs, keep) => {
    let me = await mine(keep);
    if (!me) {
      me = { dev, db: null, since: 0, view: VIEW }; const b = await rq(keep.get("before")), imp = !!b, had = await rows(docs), made = [];
      for (const [doc, d] of had) { for (const [k, t, v] of M.fromDoc(doc, d, dev, imp)) { write(keep, k, t, v); made.push(k); } }
      if (b) keep.put({ ...b, made }, "before");
      for (const [doc] of had) if (M.kindOf(doc)) await settle0(docs, keep, doc);
    } else {
      dev = me.dev; const old = me.view !== VIEW; me.view = VIEW;
      const names = new Set([...(await rq(docs.getAllKeys())), ...(await rq(keep.getAllKeys(from("e:")))).map(k => k.slice(2).split("|")[0])]);
      for (const doc of names) if (M.kindOf(doc)) await (old ? settle0 : settle)(docs, keep, doc);
    }
    saveMe(keep, me);
  }).catch(e => { boot = null; throw e; });
  async function settle0(docs, keep, doc) { const { doc: d, aux } = M.fold(doc, await entries(keep, doc)); if (d) docs.put(d, doc); else docs.delete(doc); if (aux) keep.put(aux, "x:" + doc); else keep.delete("x:" + doc); }

  const live = async keep => Object.fromEntries((await rows(keep, from("e:"), 2)).filter(([, [, v]]) => v !== null));
  const fit = ([k, e]) => M.KEY.test(k) && M.kindOf(k.split("|")[0]) && Array.isArray(e) && M.isStamp(e[0]) && e[1] !== undefined && e[1] !== null && M.fits(e[1]);
  return {
    id: () => id(tab), bid: () => id(), ready, canon: M.canon, isMine: b => b.endsWith(dev),
    all: () => tx("readonly", async docs => Object.fromEntries(await rows(docs))),
    both: () => tx("readonly", async (docs, keep) => { await mine(keep); return [Object.fromEntries(await rows(docs)), Object.fromEntries(await rows(keep, from("x:"), 2))]; }),
    // p は記録の差分。成績、答案、文は、差分とは別に p.$e へ項目（鍵 → 値）で入れておく
    patch: (doc, p) => ready().then(() => tx("readwrite", async (docs, keep) => {
      const me = await mine(keep), list = [...M.flat(doc, p), ...Object.entries(p.$e || {})]; if (!list.length) return;
      if (doc === "drill" && list.every(([k]) => k.startsWith("drill|e|"))) { // 1問ごとに全部の解答を数え直さなくて済むように、足すだけにする
        const d = await rq(docs.get(doc)) || {}, q = { ...d.q };
        for (const [k, v] of list) { if (await rq(keep.get("e:" + k))) continue; await stampIn(keep, k, v); q[v[0]] = M.mark(q[v[0]], v[1], v[2]); }
        docs.put({ ...d, q }, doc);
      } else await settle(docs, keep, doc, async () => { for (const [k, v] of list) await stampIn(keep, k, v); return true; });
      saveMe(keep, me);
    })).then(said),
    // 全部を入れ替える。入れ替える前の記録は、1回分だけ控えに残す。この端末がまだ知らない、ほかの端末の記録は消さない
    // madeは、前の入れ替えで入れた鍵。元に戻すときは、それだけを消し、入れ替えた後に解いた分は残す
    replace: ({ docs: to, ents, made }) => ready().then(() => tx("readwrite", async (docs, keep) => {
      const me = await mine(keep), was = await live(keep), old = Object.fromEntries(await rows(docs)), tag = id();
      let next = Object.entries(ents || {}).filter(fit); if (!next.length) next = Object.entries(to).flatMap(([doc, d]) => M.fromDoc(doc, d, tag.slice(3, 9), true)).map(([k, t, v]) => [k, [t, v]]);
      const want = new Set(next.map(([k]) => k)); keep.put({ at: Date.now(), docs: old, ents: was, made: [...want] }, "before"); const cut = made && new Set(made);
      for (const k in was) if (!want.has(k) && (!cut || cut.has(k))) write(keep, k, id(), null);
      for (const [k, [, v]] of next.sort((a, b) => a[1][0] < b[1][0] ? -1 : 1)) if (!was[k] || M.canon(was[k][1]) !== M.canon(v)) write(keep, k, id(), v);
      for (const doc of new Set([...Object.keys(old), ...[...want].map(k => k.split("|")[0])])) await settle0(docs, keep, doc);
      saveMe(keep, me);
    })).then(said),
    before: () => tx("readonly", async (docs, keep) => await rq(keep.get("before")) || null),
    dump: () => ready().then(() => tx("readonly", async (docs, keep) => ({ docs: Object.fromEntries(await rows(docs)), ents: await live(keep) }))),
    onOther: fn => { heard = fn; },

    // ---- 同期
    left: () => tx("readonly", (docs, keep) => rq(keep.count(from("u:")))),
    // 次に送る分。大きさと件数を区切る
    outbox: () => ready().then(() => tx("readonly", async (docs, keep) => {
      const me = await mine(keep), names = await rq(keep.getAllKeys(from("u:"), 1000)), put = []; let size = 0;
      for (const u of names) { const k = u.slice(2), e = await rq(keep.get("e:" + k)); if (!e) continue; size += JSON.stringify(e).length * 3 + k.length; if (put.length && size > 1.5e6) break; put.push([k, e[0], e[1]]); }
      return { db: me.db, since: me.since, put, more: put.length < names.length || names.length === 1000 };
    })),
    // 返事を取り込む。変わった記録があればtrue。何度取り込んでも同じになる
    inbox: (r, sent) => tx("readwrite", async (docs, keep) => {
      const me = await mine(keep); let changed = false;
      if (r.reset) { for (const [k, [t]] of await rows(keep, from("e:"), 2)) keep.put(t, "u:" + k); saveMe(keep, { ...me, db: r.db, since: 0 }); return false; }
      const by = {}; for (const e of r.put) { const doc = String(e[0]).split("|")[0]; if (M.KEY.test(e[0]) && M.isStamp(e[1]) && M.ms(e[1]) < 4102444800000) (by[doc] ||= []).push(e); }
      for (const doc in by) {
        const take = async () => { let n = false; for (const [k, t, v] of by[doc]) { clock = Math.max(clock, M.ms(t)); const o = await rq(keep.get("e:" + k)); if (o && o[0] >= t) continue; keep.put([t, v], "e:" + k); keep.delete("u:" + k); n = true; } return n; };
        if (!M.kindOf(doc)) { await take(); continue; } // 知らない種類は、しまっておくだけにする
        const a = M.canon([await rq(docs.get(doc)), await rq(keep.get("x:" + doc))]); await settle(docs, keep, doc, take); changed = M.canon([await rq(docs.get(doc)), await rq(keep.get("x:" + doc))]) !== a || changed;
      }
      for (const [k, t] of sent) if (await rq(keep.get("u:" + k)) === t) keep.delete("u:" + k);
      if ((me.db === null || me.db === r.db) && me.since >= r.from) { me.since = Math.max(me.since, r.seq); me.db = r.db; }
      saveMe(keep, me); return changed;
    }).then(c => { if (c) said(); return c; })
  };
})();

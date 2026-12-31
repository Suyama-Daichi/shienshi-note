#!/usr/bin/env python3
"""登録セキスペ合格ノートのサーバー。静的ファイルを配り、端末どうしの記録を合わせる（POST /api/sync）。

python3の標準ライブラリだけで動く。127.0.0.1で待ち受け、HTTPSは前に置くもの（Tailscale Serveなど）に任せる。
ログインの仕組みはない。このサーバーに届く人は、全員が同じ記録を読み書きできる。インターネットに公開しない。

記録は「鍵、時刻印、値」の集まり。同じ鍵は、時刻印の大きい方だけを残す。何度送っても、どの順で届いても、結果は同じになる。
"""
import argparse, datetime, functools, json, os, pathlib, re, secrets, socket, sqlite3, sys, threading
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

BODY, VALUE, ENTRIES, PUT, PAGE, PAGE_BYTES, KEEP = 3_000_000, 400_000, 300_000, 2000, 1000, 1_000_000, 30
KEY = re.compile(r"[a-z][A-Za-z0-9_-]{0,31}\|[a-z]\|[A-Za-z0-9_.|-]{1,80}", re.A)
STAMP = re.compile(r"[0-9a-z]{15}", re.A)
FAR = 4102444800000  # 2100年。これより先の時刻印は受け取らない


class Bad(Exception):
    pass


def depth(v, n=0):
    if n > 5:
        raise Bad("値が深すぎる")
    for x in v.values() if isinstance(v, dict) else v if isinstance(v, list) else ():
        depth(x, n + 1)


def entry(e):
    if not (isinstance(e, list) and len(e) == 3 and isinstance(e[0], str) and isinstance(e[1], str)):
        raise Bad("記録の形が違う")
    k, t, v = e
    if not KEY.fullmatch(k) or not STAMP.fullmatch(t) or int(t[:9], 36) >= FAR:
        raise Bad("鍵か時刻印の形が違う")
    depth(v)
    s = json.dumps(v, separators=(",", ":"), allow_nan=False)
    if len(s) > VALUE:
        raise Bad("値が大きすぎる")
    return k, t, s


class Store:
    def __init__(self, folder):
        self.dir = pathlib.Path(folder)
        self.dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.file, self.old = self.dir / "records.sqlite", self.dir / "generations"
        self.old.mkdir(exist_ok=True, mode=0o700)
        self.lock = threading.Lock()
        self.db = sqlite3.connect(self.file, check_same_thread=False, isolation_level=None)
        if self.db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise SystemExit("記録のファイルが壊れている。generations/ から --restore で戻す")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("CREATE TABLE IF NOT EXISTS entry(k TEXT PRIMARY KEY, t TEXT NOT NULL, v TEXT NOT NULL, seq INTEGER NOT NULL) WITHOUT ROWID")
        self.db.execute("CREATE UNIQUE INDEX IF NOT EXISTS entry_seq ON entry(seq)")
        self.db.execute("CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v)")
        self.db.execute("INSERT OR IGNORE INTO meta VALUES('id', ?), ('seq', 0)", (secrets.token_hex(8),))

    def meta(self, k):
        return self.db.execute("SELECT v FROM meta WHERE k=?", (k,)).fetchone()[0]

    def generation(self):
        """その日の最初の書き込みの前に、それまでの記録を1つ残す。新しい方から30個まで"""
        f = self.old / f"{datetime.date.today():%Y%m%d}.sqlite"
        if f.exists() or not self.meta("seq"):
            return
        tmp = f.with_suffix(".tmp")
        tmp.unlink(missing_ok=True)
        out = sqlite3.connect(tmp)
        try:
            self.db.backup(out)
        finally:
            out.close()
        with open(tmp, "rb") as h:
            os.fsync(h.fileno())
        os.replace(tmp, f)
        for x in sorted(self.old.glob("*.sqlite"))[:-KEEP]:
            x.unlink()

    def sync(self, q):
        if not isinstance(q, dict) or q.get("v") != 1:
            raise Bad("この形の同期は分からない")
        since, db, put = q.get("since"), q.get("db"), q.get("put")
        if type(since) is not int or since < 0 or not (db is None or isinstance(db, str)) or not isinstance(put, list) or len(put) > PUT:
            raise Bad("同期の形が違う")
        rows = [entry(e) for e in put]
        with self.lock:
            me, seq = self.meta("id"), self.meta("seq")
            if (db is None and since) or (db is not None and db != me) or since > seq:
                return f'{{"v":1,"db":"{me}","reset":true}}'  # 端末が知っている記録と別物。端末は最初から全部を送り直す
            if rows:
                have = {k: r[0] for k, *_ in rows if (r := self.db.execute("SELECT t FROM entry WHERE k=?", (k,)).fetchone())}
                new = {}
                for k, t, v in rows:
                    if t > (new[k][0] if k in new else have.get(k, "")):
                        new[k] = (t, v)
                if new:
                    if self.db.execute("SELECT count(*) FROM entry").fetchone()[0] + len(new.keys() - have.keys()) > ENTRIES:
                        raise OverflowError
                    self.generation()
                    self.db.execute("BEGIN IMMEDIATE")
                    try:
                        for k, (t, v) in new.items():
                            seq += 1
                            self.db.execute("INSERT INTO entry VALUES(?,?,?,?) ON CONFLICT(k) DO UPDATE SET t=excluded.t, v=excluded.v, seq=excluded.seq", (k, t, v, seq))
                        self.db.execute("UPDATE meta SET v=? WHERE k='seq'", (seq,))
                        self.db.execute("COMMIT")
                    except BaseException:
                        self.db.execute("ROLLBACK")
                        raise
            sent, out, size, upto, more = {(k, t) for k, t, _ in rows}, [], 0, since, False
            for k, t, v, n in self.db.execute("SELECT k,t,v,seq FROM entry WHERE seq>? ORDER BY seq", (since,)):
                if len(out) >= PAGE or size > PAGE_BYTES:
                    more = True
                    break
                upto = n
                if (k, t) not in sent:
                    out.append(f'["{k}","{t}",{v}]')
                    size += len(v) + 40
            return f'{{"v":1,"db":"{me}","from":{since},"seq":{upto if more else seq},"more":{"true" if more else "false"},"put":[{",".join(out)}]}}'


class Handler(SimpleHTTPRequestHandler):
    server_version, sys_version, timeout = "shienshi-note", "", 30
    store, hosts = None, ()

    def log_request(self, code="-", size="-"):
        if not (isinstance(code, int) and code < 400):
            super().log_request(code, size)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store" if self.path.startswith("/api/") else "no-cache")
        super().end_headers()

    def send_head(self):
        if self.path.startswith("/api/") or "/." in self.path or "%2e" in self.path.lower():
            return self.send_error(HTTPStatus.NOT_FOUND)
        return super().send_head()

    def list_directory(self, path):
        return self.send_error(HTTPStatus.NOT_FOUND)

    def answer(self, code, text):
        b = text.encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def refuse(self, code, why):
        self.close_connection = True
        self.answer(code, json.dumps({"error": why}))

    def do_POST(self):
        h = self.headers
        if self.path != "/api/sync":
            return self.refuse(404, "ない")
        # ほかのサイトのページからは書けないようにする。独自のヘッダーは、別のサイトからは事前の許可（CORS）なしに付けられない
        name = re.sub(r":\d+$", "", h.get("Host", "")).lower()
        if not (name in ("localhost", "127.0.0.1", "[::1]") or name.endswith(".ts.net") or name in self.hosts):
            return self.refuse(403, "知らない名前で呼ばれた")
        if h.get("X-Shienshi-Note") != "1" or h.get("Sec-Fetch-Site", "same-origin") != "same-origin" or h.get_content_type() != "application/json":
            return self.refuse(403, "アプリからの通信ではない")
        n = h.get("Content-Length", "")
        if not re.fullmatch(r"\d{1,9}", n, re.A):
            return self.refuse(411, "長さが分からない")
        if int(n) > BODY:
            return self.refuse(413, "大きすぎる")
        try:
            raw = self.rfile.read(int(n))
        except (TimeoutError, socket.timeout):
            return self.refuse(408, "届くのが遅い")
        if len(raw) != int(n):
            return self.refuse(400, "途中で切れた")
        try:
            out = self.store.sync(json.loads(raw, parse_constant=lambda _: (_ for _ in ()).throw(Bad("数ではない値"))))
        except (Bad, ValueError, RecursionError) as e:
            return self.refuse(400, str(e) if isinstance(e, Bad) else "読めない")
        except OverflowError:
            return self.refuse(507, "記録が多すぎる")
        except sqlite3.Error as e:
            self.log_error("保存できない: %s", e)
            return self.refuse(503, "サーバーで保存できない")
        self.answer(200, out)


def restore(folder, src):
    """世代から戻す。戻した記録には新しい名札を付け、各端末に全部を送り直してもらう"""
    s = Store(folder)
    a = sqlite3.connect(pathlib.Path(src).resolve().as_uri() + "?mode=ro", uri=True)
    if a.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
        raise SystemExit("この世代は壊れている")
    n = a.execute("SELECT count(*) FROM entry").fetchone()[0]
    b = sqlite3.connect(s.old / f"before-restore-{datetime.datetime.now():%Y%m%d%H%M%S}.bak")
    s.db.backup(b)
    b.close()
    a.backup(s.db)
    s.db.execute("UPDATE meta SET v=? WHERE k='id'", (secrets.token_hex(8),))
    print(f"戻した: {n}件")


def main():
    p = argparse.ArgumentParser(description="登録セキスペ合格ノートのサーバー")
    p.add_argument("--site", help="配るファイルのフォルダ")
    p.add_argument("--data", required=True, help="記録を置くフォルダ（--site の外にする）")
    p.add_argument("--port", type=int, default=18473)
    p.add_argument("--allow-host", action="append", default=[], metavar="名前", help="*.ts.net と localhost のほかに、同期を受け付ける名前")
    p.add_argument("--restore", metavar="ファイル", help="世代から戻して終わる。サーバーを止めてから使う")
    a = p.parse_args()
    os.umask(0o077)
    if a.restore:
        return restore(a.data, a.restore)
    if not a.site or not os.path.isfile(os.path.join(a.site, "index.html")):
        p.error("--site に index.html がない")
    site, data = os.path.realpath(a.site), os.path.realpath(a.data)
    if os.path.commonpath([site, data]) == site:
        p.error("--data は --site の外に置く")
    Handler.store, Handler.hosts = Store(a.data), tuple(x.lower() for x in a.allow_host)
    ThreadingHTTPServer.daemon_threads = True
    s = ThreadingHTTPServer(("127.0.0.1", a.port), functools.partial(Handler, directory=a.site))
    print(f"127.0.0.1:{a.port} 記録 {Handler.store.meta('seq')}", flush=True)
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

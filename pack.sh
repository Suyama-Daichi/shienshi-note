#!/bin/sh
# 完成品を作り直し、確認用の値を付けて1つのzipにまとめ、DEPLOY.mdに版とsha256を入れる
# 保管場所によってはPNGに情報が書き足され、sw.jsの値と合わなくなる。完成品は一時フォルダで作り、zipで渡す
set -e; cd "$(dirname "$0")"; OUT="$(mktemp -d)/dist"; export OUT; node build.mjs "$@"
python3 -I - <<'PY'
import hashlib, os, re, zipfile
D = os.environ["OUT"]
v = re.search(r'VERSION = "(\w+)"', open(D + "/sw.js", encoding="utf8").read())[1]; top = f"shienshi-note-{v}"
fs = sorted(os.path.relpath(os.path.join(r, f), D) for r, _, x in os.walk(D) for f in x)
S = "server/server.py"; srv = open(S, "rb").read()
sums = "".join(f"{hashlib.sha256(open(D + '/' + f, 'rb').read()).hexdigest()}  site/{f}\n" for f in fs) + f"{hashlib.sha256(srv).hexdigest()}  {S}\n"
os.makedirs("release", exist_ok=True); out = f"release/{top}.zip"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    def add(n, b): z.writestr(zipfile.ZipInfo(n, (2026, 12, 31, 0, 0, 0)), b, zipfile.ZIP_DEFLATED)
    for f in fs: add(f"{top}/site/{f}", open(D + "/" + f, "rb").read())
    add(f"{top}/{S}", srv); add(f"{top}/SHA256SUMS", sums)
h = hashlib.sha256(open(out, "rb").read()).hexdigest()
open(f"release/{top}-DEPLOY.md", "w", encoding="utf8").write(open("DEPLOY.md", encoding="utf8").read().replace("@VER@", v).replace("@SHA@", h))
print(out, os.path.getsize(out), h)
PY

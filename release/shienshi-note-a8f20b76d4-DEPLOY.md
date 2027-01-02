# 「登録セキスペ合格ノート」PWA版を自分のサーバーに置く手順

学習アプリと、スマホどうしで記録を合わせるサーバーを、127.0.0.1 で動かし、HTTPS を通して開けるようにする。例は、python3 と systemd がある Linux と、Tailscale Serve の組み合わせ。Tailscale の中だけで開け、インターネットには公開されない。

**ログインの仕組みはない。** このサーバーに届く人は、全員が同じ記録を読み書きできる。自分だけが届く場所に置く。

同期が要らなければ、zip の `site/` の中身を、そのまま変えずに HTTPS で配るだけでよい（GitHub Pages、nginx、Caddy など）。記録は端末の中だけに残る。HTTPS でないと、オフライン機能とホーム画面への追加は使えない（`localhost` は例外）。

## 決めておく値
```bash
APP=shienshi-note; VER=a8f20b76d4; ZIP=shienshi-note-a8f20b76d4.zip
PORT=18473   # サーバーの中だけで待ち受けるポート（例）
TSPORT=8447  # Tailscale の中で見せる HTTPS のポート（例）
```
使用中の番号と重なるときは、空いている番号に変える。

## 1. 今の状態を控える
```bash
mkdir -p ~/apps/$APP/{releases,log}
ss -ltn | tee ~/apps/$APP/log/ports-before.txt
tailscale serve status
tailscale serve status --json > ~/apps/$APP/log/serve-before.json
```
Tailscale の HTTPS を初めて使うときは、管理画面で有効にする。サーバーの名前が、公開の証明書の台帳（Certificate Transparency）に載る。

## 2. ファイルを置く
`release/` の zip を、サーバーのホームフォルダに置いてから行う。
```bash
mv -n ~/"$ZIP" ~/apps/$APP/
cd ~/apps/$APP
echo "9881ae0f5363a05b20a01119046d4c565f31f4e9db26327eb763e198299b9b2e  $ZIP" | sha256sum -c -
python3 -m zipfile -e "$ZIP" releases/
( cd releases/$APP-$VER && sha256sum -c SHA256SUMS )
ln -s releases/$APP-$VER next && mv -T next app
ls -l app
```
`sha256sum` が1つでも一致しなければ、先に進まず、zip を取り直す。

## 3. 常駐させる（ユーザーの systemd）
```bash
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/$APP.service <<UNIT
[Unit]
Description=Shienshi note (static files and sync, localhost only)

[Service]
ExecStart=/usr/bin/python3 -I %h/apps/$APP/app/server/server.py --site %h/apps/$APP/app/site --data %h/apps/$APP/data --port $PORT
Restart=on-failure
RestartSec=5
MemoryMax=128M
UMask=0077
NoNewPrivileges=yes

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now $APP.service
sleep 1; systemctl --user status $APP.service --no-pager
ss -ltn | grep ":$PORT "      # 127.0.0.1 だけで待ち受けていること
curl -sI http://127.0.0.1:$PORT/ | head -5
```
- ログアウト中も動かすには、`loginctl enable-linger` が要る。
- 記録は `~/apps/$APP/data/` に入る。`generations/` に、書き込みがあった日ごとの控えが30個まで残る。
- 同期を受け付ける名前は、`*.ts.net` と `localhost` だけ。ほかの名前で開くときは、`--allow-host 名前` を足す。

## 4. Tailscale Serve で出す
```bash
tailscale serve --bg --https=$TSPORT http://127.0.0.1:$PORT
tailscale serve status
```
- `Access denied` と出たら、`sudo` を付けて行う。
- `tailscale serve reset` は、ほかの Serve の設定も消すので使わない。
- `tailscale funnel` は、インターネットに公開する機能なので使わない。

## 5. 確かめる
```bash
HOST=$(tailscale status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
U=https://$HOST:$TSPORT
for f in "" manifest.json sw.js app.js icons/icon-512.png; do curl -s -o /dev/null -w "%{http_code} %{content_type} /$f\n" $U/$f; done
curl -s $U/sw.js | sha256sum; sha256sum ~/apps/$APP/app/site/sw.js   # 同じ値になること
curl -s -X POST $U/api/sync -H "Content-Type: application/json" -H "X-Shienshi-Note: 1" -d '{"v":1,"db":null,"since":0,"put":[]}' | head -c 80; echo   # {"v":1,"db":… と返ること。記録は書かない
echo $U/
```
5行とも 200 で、種類は html、json、javascript、javascript、png になる。

## 6. スマホで使い始める
1. 上のアドレスを Chrome で開く。
2. 「記録」の画面の「この端末の記録」で、オフラインが「使える」になるのを待つ。
3. 同じところの「ホーム画面に追加」を押す。出ていなければ、Chrome のメニューから追加する。
4. 機内モードにして、ホーム画面のアイコンから開く。1問解いて、閉じて、もう一度開き、記録が残っていれば完了。

2台目のスマホでも、同じアドレスを開いて同じようにする。「記録」の「ほかの端末との同期」が「済んでいる」になれば、記録が合っている。

一度開けば、サーバーが止まっていても使える。つなぐ必要があるのは、最初の1回と、同期するときと、新しい版を受け取るとき。

アドレス（名前とポート）を後で変えると、ブラウザは別のアプリとして扱い、記録は引き継がれない。記録がサーバーに同期されていれば、新しいアドレスで開いたときに戻る。同期していないときは、変える前に「記録を書き出す」、変えた後に「記録を読み込む」。

## 新しい版に替える
新しい zip と sha256 の値で手順2を行い、`systemctl --user restart shienshi-note.service` で読み直す。記録はそのまま残る。次に開いたとき、アプリに「新しい版がある」と出る。

## 元に戻す
```bash
# 1つ前の版に戻す（releases/ の中の、前の版の名前にする）
cd ~/apps/$APP && ln -s releases/$APP-<前の版> next && mv -T next app && systemctl --user restart $APP.service

# サーバーの記録を、日ごとの控えから戻す。端末にある記録は、次の同期で全部送り直される
systemctl --user stop $APP.service
python3 -I app/server/server.py --data data --restore data/generations/<日付>.sqlite
systemctl --user start $APP.service

# 全部やめる。足した1つだけを外す
tailscale serve --https=$TSPORT off
systemctl --user disable --now $APP.service
rm ~/.config/systemd/user/$APP.service && systemctl --user daemon-reload
```
端末の中の記録は、サーバー側で何をしても消えない。

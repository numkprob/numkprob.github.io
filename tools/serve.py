"""開発用の簡易サーバー。

python -m http.server と同じだが、ブラウザにファイルを覚えさせない（キャッシュしない）
ので、ファイルを直したあと再読み込みすれば必ず新しい中身が出る。

使い方（このフォルダの一つ上＝リポジトリの一番上で）：
    python tools/serve.py          → http://localhost:8000/
    python tools/serve.py 8080     → ポート番号を変える
    python tools/serve.py 8000 --yoriai-lan PRIVATE_IP → YORIAI 検証ルームを同じWi-Fiで試す

制作室は http://localhost:8000/studio/ 。games 内の作品を自動で列挙する。
公開トップは index.html で別に管理する。私的な資料はリポジトリ外に置く。
公開前に node tools/check-public.mjs <公開候補のコミット> で作品の差異を確認し、
履歴と差分も別途確認する。制作室の有無でファイルへのアクセスは制限できない。
"""

import argparse
import http.server
from ipaddress import IPv4Address, IPv4Network
from threading import Thread

from yoriai_playtest import API, LAN_FILES, Rooms, respond
from member_directory import PATH as DIRECTORY_PATH, respond as directory_response
import os

import re
from html import escape, unescape
from pathlib import Path
from urllib.parse import quote, urlsplit
from io import BytesIO
from functools import partial

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def workspace(root):
    links = []
    for entry in sorted(root.glob("games/*/index.html")):
        title = re.search(r"<title>(.*?)</title>", entry.read_text(encoding="utf8"), re.I | re.S)
        name = unescape(title[1].strip()) if title else entry.parent.name
        links.append(f'<a href="games/{quote(entry.parent.name)}/">{escape(name)}</a>')
    docs = [root / "README.md", *sorted(root.glob("docs/*.md"))]
    guides = "".join(f'<a href="{quote(p.relative_to(root).as_posix())}">{escape(p.name)}</a>'
                     for p in docs if p.is_file())
    return f"""<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<base href="../"><title>制作室 | numkprob</title>
<style>
body{{max-width:48rem;margin:auto;padding:3rem 6%;font:1rem/1.7 system-ui;color:#181818}}
small{{letter-spacing:.16em}}h1{{font-size:2.4rem;margin:.3em 0}}h2{{margin:2em 0 .5em}}
a{{display:block;border-bottom:1px solid #ccc;color:inherit;padding:.85rem .4rem;
text-decoration:none;overflow-wrap:anywhere}}a:hover,a:focus-visible{{background:#181818;color:white}}
a:after{{content:" →"}}details{{margin-top:2rem}}summary{{cursor:pointer;padding:.8rem 0}}
</style><main><small>NUMKPROB / LOCAL</small><h1>制作室</h1>
<p>この端末の作業版です。公開中の内容は公開サイトで確認できます。</p>
<a href="./">作業版のトップ</a><a href="profile.html">研究・開発経験</a>
<a href="https://numkprob.github.io/">公開サイト ↗</a>
<h2>全作品（{len(links)}）</h2>{''.join(links)}
<details><summary>開発資料（Markdown）</summary>{guides}</details></main></html>""".encode()


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        path = urlsplit(self.path).path
        if path == DIRECTORY_PATH and self.server.playtest_host:
            directory_response(self)
            return
        if not path.startswith(API):
            self.send_error(404)
            return
        respond(self, path.removeprefix(API))

    def send_head(self):
        if not self.server.playtest_host and urlsplit(self.path).path not in LAN_FILES:
            self.send_error(404)
            return None
        if urlsplit(self.path).path != "/studio/":
            return super().send_head()
        data = workspace(Path(self.directory))
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        return BytesIO(data)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()


# .js を必ず JavaScript として返す（Windows の設定によっては text/plain になり、モジュールが動かないため）
NoCacheHandler.extensions_map = {
    **http.server.SimpleHTTPRequestHandler.extensions_map,
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".json": "application/json",
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("port", type=int, nargs="?", default=8000)
    parser.add_argument("--yoriai-lan", type=IPv4Address, metavar="PRIVATE_IP",
                        help="検証ルームを同じWi-Fiの端末に出すPCのプライベートIPv4")
    args = parser.parse_args()
    if args.yoriai_lan and not any(args.yoriai_lan in IPv4Network(net)
                                  for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
        parser.error("--yoriai-lan にはPCのプライベートIPv4を指定してください")
    host_origin = f"http://localhost:{args.port}"
    guest_origin = f"http://{args.yoriai_lan}:{args.port}" if args.yoriai_lan else None
    rooms = Rooms(guest_origin)
    handler = partial(NoCacheHandler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", args.port), handler) as httpd:
        httpd.playtest_rooms = rooms
        httpd.playtest_host = True
        httpd.playtest_origin = {host_origin, f"http://127.0.0.1:{args.port}"}
        print(f"{host_origin}/ で動作中（止めるには Ctrl+C）")
        if not args.yoriai_lan:
            httpd.serve_forever()
            return
        with http.server.ThreadingHTTPServer((str(args.yoriai_lan), args.port), handler) as lan:
            lan.playtest_rooms = rooms
            lan.playtest_host = False
            lan.playtest_origin = {guest_origin}
            thread = Thread(target=lan.serve_forever, daemon=True)
            thread.start()
            try:
                httpd.serve_forever()
            finally:
                lan.shutdown()
                thread.join()


if __name__ == "__main__":
    main()

"""開発用の簡易サーバー。

python -m http.server と同じだが、ブラウザにファイルを覚えさせない（キャッシュしない）
ので、ファイルを直したあと再読み込みすれば必ず新しい中身が出る。

使い方（このフォルダの一つ上＝リポジトリの一番上で）：
    python tools/serve.py          → http://localhost:8000/
    python tools/serve.py 8080     → ポート番号を変える
"""

import http.server
import os
import sys
from functools import partial

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


# .js を必ず JavaScript として返す（Windows の設定によっては text/plain になり、モジュールが動かないため）
NoCacheHandler.extensions_map = {
    **http.server.SimpleHTTPRequestHandler.extensions_map,
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".json": "application/json",
}


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    handler = partial(NoCacheHandler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"http://localhost:{port}/ で公開中（止めるには Ctrl+C）")
        httpd.serve_forever()


if __name__ == "__main__":
    main()

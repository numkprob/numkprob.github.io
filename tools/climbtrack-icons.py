"""climbtrack のホーム画面のアイコンを作る（設計書 docs/climbtrack-design.md 5.2）。

藍の地に、ホールドの点と登る順の点線を白で描く（ポートフォリオのカードの絵と同じ並び）。
SVG（icons/icon.svg）と同じ座標から、Pillow で PNG を描く。
形を変えたら、このファイルを直して作り直す。

使い方（リポジトリの一番上で）：
    python tools/climbtrack-icons.py
作るもの（games/climbtrack/icons/）：
    icon.svg                 … ブラウザのタブの印・元の絵
    apple-touch-icon.png     … iPhone のホーム画面（180×180）
    icon-192.png, icon-512.png
    icon-maskable-512.png    … Android で丸や角丸に切り抜かれても欠けないよう、絵を小さめにしたもの
"""

import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "games", "climbtrack", "icons")

BG = (45, 74, 124)       # 藍 #2d4a7c
FG = (255, 255, 255)

# 絵の座標（0〜100 の正方形の中）。下のスタートから右上のゴールへ
ROUTE = [(30, 82), (46, 66), (39, 49), (59, 38), (54, 23), (72, 13)]
EXTRA = [(80, 70), (22, 42), (82, 45), (24, 17)]   # 使わないホールド（小さい点）
R_HOLD = 5.2
R_EXTRA = 3.0
R_GOAL = 6.5
STROKE = 3.2
DASH = (4.5, 4.5)


def svg_text():
    """元の絵（SVG）。PNG と同じ座標"""
    pts = " ".join(f"{x},{y}" for x, y in ROUTE)
    holds = "\n    ".join(f'<circle cx="{x}" cy="{y}" r="{R_HOLD}"/>' for x, y in ROUTE[:-1])
    extra = "\n    ".join(f'<circle cx="{x}" cy="{y}" r="{R_EXTRA}"/>' for x, y in EXTRA)
    gx, gy = ROUTE[-1]
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- climbtrack のアイコン（tools/climbtrack-icons.py が作る。手で直さない） -->
  <rect width="100" height="100" rx="22" fill="#2d4a7c"/>
  <g fill="none" stroke="#fff" stroke-width="{STROKE}" stroke-linecap="round">
    <polyline points="{pts}" stroke-dasharray="{DASH[0]} {DASH[1]}" stroke-width="{STROKE * 0.75:.2f}"/>
    {holds}
    {extra}
  </g>
  <circle cx="{gx}" cy="{gy}" r="{R_GOAL}" fill="#fff"/>
</svg>
"""


def draw(size, scale=1.0, rounded=False):
    """size×size の PNG を描く。scale：絵の大きさ（maskable は小さめ）"""
    k = 4  # 4 倍の大きさで描いてから縮める（線のふちをなめらかにする）
    n = size * k
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, n - 1, n - 1], radius=int(n * 0.22), fill=BG)
    else:
        d.rectangle([0, 0, n, n], fill=BG)

    def p(x, y):
        c = 50
        return ((c + (x - c) * scale) * n / 100, (c + (y - c) * scale) * n / 100)

    u = n / 100 * scale  # 1 単位の長さ
    # 点線（区間ごとに短い線を並べる）
    w = max(1, round(STROKE * 0.75 * u))
    for (x1, y1), (x2, y2) in zip(ROUTE, ROUTE[1:]):
        ax, ay = p(x1, y1)
        bx, by = p(x2, y2)
        length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        on, off = DASH[0] * u, DASH[1] * u
        t = 0.0
        while t < length:
            t2 = min(t + on, length)
            d.line([(ax + (bx - ax) * t / length, ay + (by - ay) * t / length),
                    (ax + (bx - ax) * t2 / length, ay + (by - ay) * t2 / length)], fill=FG, width=w)
            t = t2 + off
    # ホールド（白い輪）。点線の上に描くので、輪の中を地の色で塗る
    sw = max(1, round(STROKE * u))
    for (x, y), r in [*((pt, R_HOLD) for pt in ROUTE[:-1]), *((pt, R_EXTRA) for pt in EXTRA)]:
        cx, cy = p(x, y)
        rr = r * u
        d.ellipse([cx - rr - sw / 2, cy - rr - sw / 2, cx + rr + sw / 2, cy + rr + sw / 2], fill=FG)
        d.ellipse([cx - rr + sw / 2, cy - rr + sw / 2, cx + rr - sw / 2, cy + rr - sw / 2], fill=BG)
    # ゴール（塗りつぶし）
    gx, gy = p(*ROUTE[-1])
    rg = R_GOAL * u
    d.ellipse([gx - rg, gy - rg, gx + rg, gy + rg], fill=FG)
    img = img.resize((size, size), Image.LANCZOS)
    if not rounded:
        img = img.convert("RGB")  # iPhone のアイコンは透明を使わない（角は iPhone が丸める）
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "icon.svg"), "w", encoding="utf-8", newline="\n") as f:
        f.write(svg_text())
    draw(180).save(os.path.join(OUT, "apple-touch-icon.png"), optimize=True)
    draw(192).save(os.path.join(OUT, "icon-192.png"), optimize=True)
    draw(512).save(os.path.join(OUT, "icon-512.png"), optimize=True)
    draw(512, scale=0.78).save(os.path.join(OUT, "icon-maskable-512.png"), optimize=True)
    for name in sorted(os.listdir(OUT)):
        print(name, os.path.getsize(os.path.join(OUT, name)), "bytes")


if __name__ == "__main__":
    main()

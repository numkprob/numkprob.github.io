"""テスト用：GPS・撮影時刻・製造番号・作者名・色の情報を入れた小さな JPEG を作る（設計書 4.3・5.4）。

tests/photo/export.test.js が呼ぶ。本物の写真は使わない。
    python tests/photo/make_gps_jpeg.py <書き出す先.jpg> [横 縦 向き]

作ったあとで読み直し、本当に GPS などが入っているかを JSON で返す（テストの前提の確認）。
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageCms, ImageDraw

dest = Path(sys.argv[1])
w = int(sys.argv[2]) if len(sys.argv) > 2 else 300
h = int(sys.argv[3]) if len(sys.argv) > 3 else 200
orientation = int(sys.argv[4]) if len(sys.argv) > 4 else 1

# 色のついた絵（左が赤、右が青の帯と、白い丸）
im = Image.new("RGB", (w, h), (200, 40, 30))
d = ImageDraw.Draw(im)
d.rectangle([w // 2, 0, w, h], fill=(30, 70, 200))
d.ellipse([w // 3, h // 4, w // 3 + h // 2, h // 4 + h // 2], fill=(250, 250, 250))

exif = Image.Exif()
exif[0x010F] = "NIKON CORPORATION"      # Make
exif[0x0110] = "NIKON Z fc"             # Model
exif[0x013B] = "TEST AUTHOR NAME"       # Artist（作者名）
exif[0x8298] = "TEST COPYRIGHT"         # Copyright
exif[0x0132] = "2026:12:14 15:30:45"    # DateTime
exif[0x0112] = orientation              # Orientation（6 = カメラを右に回して縦に撮った）
sub = exif.get_ifd(0x8769)
sub[0x829A] = 1 / 250                   # ExposureTime
sub[0x829D] = 6.3                       # FNumber
sub[0x8827] = 400                       # ISO
sub[0x9003] = "2026:12:14 15:30:45"     # DateTimeOriginal
sub[0x920A] = 50.0                      # FocalLength
sub[0xA431] = "9876543"                 # BodySerialNumber（製造番号）
sub[0xA434] = "NIKKOR Z DX 16-50mm f/3.5-6.3 VR"
gps = exif.get_ifd(0x8825)
gps[1] = "N"
gps[2] = (35.0, 41.0, 22.0)             # 緯度（テスト用の値）
gps[3] = "E"
gps[4] = (139.0, 41.0, 30.0)            # 経度
gps[29] = "2026:12:14"                  # GPSDateStamp

icc = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
dest.parent.mkdir(parents=True, exist_ok=True)
im.save(dest, "JPEG", quality=90, exif=exif.tobytes(), icc_profile=icc)

# 読み直して、本当に入ったかを返す
with Image.open(dest) as back:
    e = back.getexif()
    g = e.get_ifd(0x8825)
    print(json.dumps({
        "hasGps": bool(g.get(2)) and bool(g.get(4)),
        "hasSerial": bool(e.get_ifd(0x8769).get(0xA431)),
        "hasArtist": bool(e.get(0x013B)),
        "hasIcc": bool(back.info.get("icc_profile")),
        "raw": dest.read_bytes().count(b"Exif"),
    }))

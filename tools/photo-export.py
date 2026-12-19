"""仕上げた JPEG を、ギャラリー用の WebP に書き出す（設計書 docs/photo-design.md 4.2・4.3）。

開発用の道具。サイトの動作には要らない。Pillow（画像を扱う Python の部品）を使う。

やること：
  1. 仕上げた JPEG を読み、長い辺 2000px（大）と 600px（一覧用）の WebP を作る。
     gallery/img/<id>-l.webp・<id>-s.webp
  2. 書き出す画像には撮影情報（EXIF・XMP・色の情報 ICC）を一切残さない。
     書いたあとにもう一度開いて、本当に何も残っていないかを確かめる。
  3. 表示に使う設定（機材・F 値・シャッタースピード・ISO・焦点距離・撮影の年月）だけを
     gallery/data/photos.json に書く。GPS・撮影時刻・製造番号・作者名は書かない。
  4. 題名・ひとこと・お題・タグは空欄で入れる（あとで作者が photos.json に書き足す）。
  5. 同じ写真を2回入れない（元のファイル名と撮影の年月から作る ID で見分ける）。

使い方（リポジトリの一番上で）：
    python tools/photo-export.py <JPEG かフォルダ> [...]
    python tools/photo-export.py "C:/Users/<名前>/OneDrive/Pictures/カメラ/2026/2026-12-20_散歩/書き出し"

    --dry-run   何を入れるかを見せるだけで、書き出さない
    --replace   もう入っている写真の画像を作り直す（photos.json の題名などはそのまま）
    --out DIR   書き出す先のギャラリーのフォルダ（ふだんは gallery/。テストで使う）
    --quality N WebP の画質（0〜100。ふつうは 82）

元の JPEG は読むだけで、動かしたり消したりしない。
"""

import argparse
import hashlib
import io
import json
import struct
import sys
from datetime import datetime
from pathlib import Path

try:
    from PIL import Image, ImageCms, ImageOps, features
except ImportError:  # Pillow がない
    sys.exit("Pillow が入っていません。作者に確認してから `python -m pip install Pillow` で入れてください。")

ROOT = Path(__file__).resolve().parent.parent
SIZES = {"l": 2000, "s": 600}  # 大・一覧用の長い辺（px）
JPEG_EXT = {".jpg", ".jpeg"}

# photos.json の1枚に書いてよい項目（これ以外は書かない。テストでも同じ一覧で確かめる）
FIELDS = ["id", "title", "note", "month", "camera", "lens", "f", "shutter", "iso", "focal",
          "theme", "tags", "recipe", "w", "h"]

# EXIF の番号（読むのは表示に使うものだけ。GPS・時刻・製造番号・作者名は読まない）
TAG_MODEL = 0x0110
EXIF_IFD = 0x8769
TAG_EXPOSURE = 0x829A
TAG_FNUMBER = 0x829D
TAG_ISO = 0x8827
TAG_DATE_ORIGINAL = 0x9003  # 撮影日時。年と月だけを取り出し、日と時刻は捨てる
TAG_FOCAL = 0x920A
TAG_LENS_MODEL = 0xA434

# WebP の中に、画像のほかにあってはいけない部分（撮影情報・色の情報）
WEBP_META_CHUNKS = {b"EXIF", b"XMP ", b"ICCP"}

NOTE = ("ギャラリーの写真（設計書 4.2）。tools/photo-export.py が足す。title・note・theme・tags は作者が書き足す。"
        "GPS・撮影時刻・製造番号・作者名は書かない（npm test で確かめる）。")


# ------------------------------------------------------------
# 撮影情報から、表示に使う設定だけを取り出す
# ------------------------------------------------------------
def num(v):
    """EXIF の分数を小数にする（読めなければ None）"""
    try:
        return float(v)
    except (TypeError, ValueError, ZeroDivisionError):
        return None


def tidy(x):
    """6.3 は 6.3、50.0 は 50 のように、余計な .0 を付けない"""
    if x is None:
        return None
    x = round(x, 1)
    return int(x) if x == int(x) else x


def shutter_text(t):
    """露出時間（秒）を、カメラの表示に近い形にする：1/250、1/2.5、2"""
    if t is None or t <= 0:
        return None
    if t >= 1:
        return f"{tidy(t)}"
    return f"1/{tidy(1 / t)}"


def camera_name(model):
    """'NIKON Z fc' → 'Z fc'（会社名を重ねて出さない）"""
    if not model:
        return ""
    model = str(model).strip().strip("\x00")
    for maker in ("NIKON CORPORATION ", "NIKON "):
        if model.upper().startswith(maker):
            return model[len(maker):].strip()
    return model


def read_settings(im, path):
    """表示に使う設定と撮影の年月を読む"""
    exif = im.getexif()
    sub = exif.get_ifd(EXIF_IFD)
    month = None
    raw = sub.get(TAG_DATE_ORIGINAL)
    if raw:
        try:
            d = datetime.strptime(str(raw).strip("\x00")[:7], "%Y:%m")
            month = f"{d.year:04d}-{d.month:02d}"
        except ValueError:
            month = None
    if month is None:
        # 撮影日時がない写真は、ファイルの日付の年月で代わりにする
        d = datetime.fromtimestamp(path.stat().st_mtime)
        month = f"{d.year:04d}-{d.month:02d}"
        print(f"  ! {path.name}：撮影日時が読めないので、ファイルの日付の年月（{month}）にしました")
    iso = sub.get(TAG_ISO)
    if isinstance(iso, (tuple, list)):
        iso = iso[0] if iso else None
    lens = sub.get(TAG_LENS_MODEL)
    return {
        "month": month,
        "camera": camera_name(exif.get(TAG_MODEL)),
        "lens": str(lens).strip().strip("\x00") if lens else "",
        "f": tidy(num(sub.get(TAG_FNUMBER))),
        "shutter": shutter_text(num(sub.get(TAG_EXPOSURE))),
        "iso": int(iso) if iso else None,
        "focal": tidy(num(sub.get(TAG_FOCAL))),
    }


def make_id(path, month):
    """元のファイル名と年月から ID を作る（例：2026-12-3f9a1c）。同じ写真なら同じ ID になる"""
    digest = hashlib.sha1(path.stem.lower().encode("utf-8")).hexdigest()[:6]
    return f"{month}-{digest}"


# ------------------------------------------------------------
# 画像を作る（撮影情報を残さない）
# ------------------------------------------------------------
def clean_pixels(im):
    """向きを直し、色を sRGB にそろえ、撮影情報を持たない新しい画像にする"""
    im = ImageOps.exif_transpose(im)  # カメラを縦にして撮った写真を正しい向きに
    icc = im.info.get("icc_profile")
    if icc and features.check("littlecms2"):
        # Adobe RGB などで書き出した写真も、Web で同じ色に見えるよう sRGB に直す
        try:
            src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            im = ImageCms.profileToProfile(im, src, ImageCms.createProfile("sRGB"), outputMode="RGB")
        except (ImageCms.PyCMSError, OSError):
            print("  ! 色の情報が読めなかったので、色の変換をせずに進めます")
    if im.mode != "RGB":
        im = im.convert("RGB")
    # 画素だけを写した、まっさらな画像を作る（info・EXIF を引き継がない）
    out = Image.new("RGB", im.size)
    out.paste(im)
    out.info = {}
    return out


def resized(im, longest):
    """長い辺を longest px にする（元が小さければ大きくしない）"""
    w, h = im.size
    scale = min(1.0, longest / max(w, h))
    if scale >= 1.0:
        small = im.copy()
    else:
        size = (max(1, round(w * scale)), max(1, round(h * scale)))
        small = im.resize(size, Image.LANCZOS, reducing_gap=3.0)
    small.info = {}
    return small


def webp_chunks(data):
    """WebP（RIFF）の中の部分の名前を並べる"""
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise ValueError("WebP ではありません")
    names, pos = [], 12
    while pos + 8 <= len(data):
        name = data[pos:pos + 4]
        size = struct.unpack("<I", data[pos + 4:pos + 8])[0]
        names.append(name)
        pos += 8 + size + (size & 1)
    return names


def save_webp(im, dest, quality):
    """WebP で保存し、撮影情報・色の情報が残っていないことを確かめる"""
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=quality, method=6, exif=b"")
    data = buf.getvalue()
    left = [c.decode("ascii", "replace").strip() for c in webp_chunks(data) if c in WEBP_META_CHUNKS]
    if left:
        raise RuntimeError(f"{dest.name} に撮影情報などが残っています（{', '.join(left)}）。書き出しを止めました")
    with Image.open(io.BytesIO(data)) as check:
        if check.getexif() or check.info.get("exif") or check.info.get("xmp") or check.info.get("icc_profile"):
            raise RuntimeError(f"{dest.name} に撮影情報が残っています。書き出しを止めました")
    dest.write_bytes(data)
    return len(data)


# ------------------------------------------------------------
# photos.json
# ------------------------------------------------------------
def load_photos(path):
    if not path.exists():
        return {"_note": NOTE, "photos": []}
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def save_photos(path, doc):
    # 新しい年月が先。同じ年月の中は今の並び順のまま（作者が並べ替えた順を崩さない）
    doc["photos"].sort(key=lambda p: p["month"], reverse=True)
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")


def find_jpegs(inputs):
    files = []
    for raw in inputs:
        p = Path(raw)
        if p.is_dir():
            files += sorted(q for q in p.iterdir() if q.suffix.lower() in JPEG_EXT)
        elif p.is_file() and p.suffix.lower() in JPEG_EXT:
            files.append(p)
        elif p.is_file():
            print(f"  - {p.name}：JPEG ではないので飛ばします（RAW は先に NX Studio などで JPEG に書き出す）")
        else:
            print(f"  - {raw}：見つかりません")
    return files


def main(argv=None):
    ap = argparse.ArgumentParser(description="仕上げた JPEG をギャラリー用の WebP に書き出す")
    ap.add_argument("inputs", nargs="+", help="JPEG のファイルかフォルダ")
    ap.add_argument("--out", default=str(ROOT / "gallery"), help="ギャラリーのフォルダ（ふつうは gallery/）")
    ap.add_argument("--dry-run", action="store_true", help="書き出さずに、何を入れるかだけ見せる")
    ap.add_argument("--before", type=Path, help="比較用の加工前 JPEG（仕上げた JPEG 1枚と指定）")
    ap.add_argument("--replace", action="store_true", help="もう入っている写真の画像を作り直す")
    ap.add_argument("--quality", type=int, default=82, help="WebP の画質（0〜100）")
    args = ap.parse_args(argv)

    if not features.check("webp"):
        sys.exit("この Pillow は WebP を書けません。作者に確認してから Pillow を入れ直してください。")

    out = Path(args.out)
    img_dir = out / "img"
    json_path = out / "data" / "photos.json"
    doc = load_photos(json_path)
    by_id = {p["id"]: p for p in doc["photos"]}

    files = find_jpegs(args.inputs)
    if not files:
        print("書き出す JPEG がありませんでした。")
        return 1

    before = None
    if args.before:
        if len(files) != 1 or not args.before.is_file() or args.before.suffix.lower() not in JPEG_EXT:
            ap.error("--before は加工前の JPEG と仕上げた JPEG 1枚を指定してください")
        if args.before.samefile(files[0]):
            ap.error("加工前と加工後には別のファイルを指定してください")
        with Image.open(args.before) as im:
            if im.format != "JPEG":
                ap.error("--before は JPEG を指定してください")
            before = resized(clean_pixels(im), SIZES["l"])

    added, replaced, skipped = [], 0, 0
    seen = set()
    for path in files:
        with Image.open(path) as im:
            settings = read_settings(im, path)
            pid = make_id(path, settings["month"])
            if pid in seen:
                print(f"  - {path.name}：同じ名前の写真が今回の中に2枚あるので、2枚目は飛ばします")
                skipped += 1
                continue
            seen.add(pid)
            exists = pid in by_id
            if exists and not args.replace:
                print(f"  = {path.name}：もう入っています（{pid}）。作り直すときは --replace")
                skipped += 1
                continue
            if args.dry_run:
                print(f"  + {path.name} → {pid}（{'作り直す' if exists else '新しく入れる'}）")
                continue
            pixels = clean_pixels(im)

        img_dir.mkdir(parents=True, exist_ok=True)
        large = resized(pixels, SIZES["l"])
        small = resized(pixels, SIZES["s"])
        kb_l = save_webp(large, img_dir / f"{pid}-l.webp", args.quality) // 1024
        kb_s = save_webp(small, img_dir / f"{pid}-s.webp", args.quality) // 1024

        if exists:
            # 作り直し：作者が書いた題名などは残し、画像の大きさと設定だけ直す
            entry = by_id[pid]
            entry.update({k: settings[k] for k in settings})
            entry.update({"w": large.width, "h": large.height})
            replaced += 1
            mark = "↻"
        else:
            entry = {"id": pid, "title": "", "note": "", **settings,
                     "theme": None, "tags": [], "recipe": None,
                     "w": large.width, "h": large.height}
            added.append(entry)
            mark = "+"
        if before is not None:
            save_webp(before, img_dir / f"{pid}-before.webp", args.quality)
            recipe = entry.get("recipe") or {}
            entry["recipe"] = {**recipe, "before": {"w": before.width, "h": before.height}}
        # 決めた項目だけを、決めた順で残す（ほかの項目が紛れ込まないように）
        clean = {k: entry.get(k) for k in FIELDS}
        entry.clear()
        entry.update(clean)
        by_id[pid] = entry
        f_text = f"f/{entry['f']}" if entry["f"] else "f/?"
        print(f"  {mark} {path.name} → {pid}  {large.width}×{large.height}  大 {kb_l}KB・一覧 {kb_s}KB  "
              f"{f_text} {entry['shutter'] or '?'} ISO {entry['iso'] or '?'} {entry['focal'] or '?'}mm")

    if args.dry_run:
        print("（--dry-run なので書き出していません）")
        return 0

    doc["photos"] = added + doc["photos"]  # 新しく入れた写真を先に
    if added or replaced:
        save_photos(json_path, doc)
    print(f"新しく入れた {len(added)} 枚・作り直した {replaced} 枚・飛ばした {skipped} 枚")
    if added:
        print(f"題名・ひとこと・お題・タグは {json_path} に書き足してください。")
    return 0


if __name__ == "__main__":
    sys.exit(main())

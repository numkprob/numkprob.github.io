"""Aetheris の個人用日足ファイルを作る。標準ライブラリのみ。"""
import csv
import json
import math
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.request import urlopen

UTC = timezone.utc
PAIRS = {"BTC-USD": "XBTUSD", "ETH-USD": "ETHUSD"}
SOURCES = {"BTC-USD": "Kraken", "ETH-USD": "Kraken", "SPY": "CSV",
           "QQQ": "CSV", "JPY=X": "ECB / Frankfurter"}


def get_json(url):
    with urlopen(url, timeout=15) as response:
        return json.load(response)


def fetch(ticker, folder, today):
    if ticker in PAIRS:
        result = get_json("https://api.kraken.com/0/public/OHLC?interval=1440&pair=" + PAIRS[ticker])
        if result["error"]:
            raise ValueError("Kraken")
        candles, = [v for k, v in result["result"].items() if k != "last"]
        # 最後の足は未確定。取引所の UTC 日付を維持する。
        return [(datetime.fromtimestamp(row[0], UTC).date(), row[4]) for row in candles[:-1]]
    if ticker == "JPY=X":
        start = today - timedelta(days=380)
        rows = get_json("https://api.frankfurter.dev/v2/rates?base=USD&quotes=JPY"
                        f"&providers=ECB&from={start}&to={today}")
        return [(date.fromisoformat(r["date"]), r["rate"]) for r in rows
                if r["base"] == "USD" and r["quote"] == "JPY"]
    with (folder / (ticker + ".csv")).open(encoding="utf-8-sig", newline="") as stream:
        return [(date.fromisoformat(r["Date"]), r["Adj Close"]) for r in csv.DictReader(stream)]


def normalize(pairs, today):
    points = sorted((d, float(v)) for d, v in pairs if d < today)
    if not points or points[-1][0] < today - timedelta(days=10):
        raise ValueError("古いデータ")
    cutoff = points[-1][0] - timedelta(days=365)
    prices = []
    for day, close in points:
        if day <= cutoff:
            continue
        if not math.isfinite(close) or close <= 0 or (prices and prices[-1]["date"] == day.isoformat()):
            raise ValueError("不正な価格または重複日")
        prices.append({"date": day.isoformat(), "close": close})
    if len(prices) < 50:
        raise ValueError("日足不足")
    return prices


def update(folder, previous, loader=fetch, clock=lambda: datetime.now(UTC)):
    prior = {a["ticker"]: a for a in previous["assets"]} if previous else {}
    assets = []
    for ticker, source in SOURCES.items():
        old = prior.get(ticker)
        try:
            today = clock().date()
            prices = normalize(loader(ticker, folder, today), today)
            if old and old["prices"] and prices[-1]["date"] < old["prices"][-1]["date"]:
                raise ValueError("日付が後退")
            stamp = clock().isoformat(timespec="seconds").replace("+00:00", "Z")
            item = dict(ticker=ticker, source=source, prices=prices, fetchedAt=stamp,
                        currency="JPY" if ticker == "JPY=X" else "USD", state="ok")
        except (OSError, ValueError, KeyError, TypeError, IndexError, OverflowError, csv.Error) as exc:
            print(ticker, type(exc).__name__)
            if old and old["prices"]:
                item = dict(old, state="stale")
            else:
                item = dict(ticker=ticker, source=source, prices=[], fetchedAt=None,
                            currency="JPY" if ticker == "JPY=X" else "USD", state="missing")
        assets.append(item)
    return dict(version=1, kind="market", interval="1d", assets=assets)


def main():
    folder = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".local/share")) / "Aetheris"
    if folder.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise SystemExit("保存先がリポジトリ内です")
    folder.mkdir(parents=True, exist_ok=True)
    latest = max(folder.glob("market-*.json"), default=None)
    previous = json.loads(latest.read_text(encoding="utf-8")) if latest else None
    if latest and (previous.get("kind"), previous.get("version"), previous.get("interval")) != ("market", 1, "1d"):
        raise SystemExit("前回ファイルの形式を確認してください")
    data = update(folder, previous)
    for row in data["assets"]:
        print(row["ticker"], row["state"], len(row["prices"]), row["fetchedAt"])
    if not any(a["prices"] for a in data["assets"]):
        raise SystemExit("No usable data")
    dest = folder / datetime.now(UTC).strftime("market-%Y%m%dT%H%M%S%fZ.json")
    with dest.open("x", encoding="utf-8") as out:
        json.dump(data, out, allow_nan=False)
    print(dest)


if __name__ == "__main__":
    main()

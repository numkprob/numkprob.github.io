import contextlib
import io
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from tools import aetheris_update as market


class UpdateTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 17, 16, tzinfo=timezone.utc)
        self.failures = set()

    def load(self, ticker, folder, today):
        if ticker in self.failures:
            raise TimeoutError()
        return [(today - timedelta(days=i), 200 + i) for i in range(61)]

    def run_update(self, previous=None):
        with contextlib.redirect_stdout(io.StringIO()):
            return market.update(None, previous, self.load, lambda: self.now)

    def test_partial_and_recovery(self):
        self.failures = {"QQQ"}
        first = self.run_update()
        self.assertEqual(first["assets"][3]["state"], "missing")
        self.assertEqual(first["assets"][0]["prices"][-1]["date"], "2026-12-16")
        self.now += timedelta(days=1)
        self.failures = {"BTC-USD"}
        second = self.run_update(first)
        self.assertEqual(second["assets"][0], dict(first["assets"][0], state="stale"))
        self.assertEqual(second["assets"][3]["state"], "ok")
        self.assertEqual(second["assets"][1]["fetchedAt"], "2026-12-18T16:00:00Z")
        self.failures.clear()
        self.assertEqual(self.run_update(second)["assets"][0]["state"], "ok")

    def test_bad_rows(self):
        today = self.now.date()
        rows = self.load("SPY", None, today)
        for bad in [rows[:5], rows + rows, rows[20:], rows[2:] + [(rows[1][0], "NaN")]]:
            with self.assertRaises(ValueError):
                market.normalize(bad, today)

    def test_csv_and_weekend(self):
        with patch('pathlib.Path.open', return_value=io.StringIO(
                'Date,Adj Close\n2026-12-11,145.5\n2026-12-14,151\n')):
            points = market.fetch('SPY', market.Path('.'), self.now.date())
            self.assertEqual((points[1][0] - points[0][0]).days, 3)
            self.assertEqual(points[0][1], '145.5')

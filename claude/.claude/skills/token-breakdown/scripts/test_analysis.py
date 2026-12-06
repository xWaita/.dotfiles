from pathlib import Path

import pytest

from analysis import FIVE_HOURS, Schedule, Window, analyze, increments
from dataset import Dataset, HostInfo, Limit, Snapshot, merge
from ledger import Bucket, Pricing, TokenType

PRICING = Pricing.load(Path(__file__).parent.parent / "assets" / "pricing.json")
SCHEDULE = Schedule.from_config(
    {"timezone": "UTC", "five_hour_schedule": ["00:00"], "schedule_tolerance_minutes": 10}
)
RESET = 30 * 24 * 3600  # a midnight-UTC 5-hour window end
START = RESET - FIVE_HOURS


def _bucket(host: str, second: int, usd: float) -> Bucket:
    b = Bucket(host, second, "claude-opus-5-5", "standard", "global", priced=True, requests=1)
    b.cost[TokenType.OUTPUT] = usd
    b.tokens[TokenType.OUTPUT] = int(usd * 1000)
    return b


def _dataset(
    host: str, buckets: list[Bucket], snapshots: list[Snapshot], data_end: int = RESET + 60
) -> Dataset:
    return Dataset([HostInfo(host, "Max 5x", START, data_end)], buckets, snapshots, None, data_end)


def _five(ts: float, pct: float) -> Snapshot:
    return Snapshot(ts, "a", Limit(pct, RESET), None)


def test_allocation_counts_usage_only_up_to_the_last_snapshot():
    buckets = [_bucket("a", START, 10), _bucket("a", START + 3600, 10), _bucket("a", START + 7200, 99)]
    dataset = _dataset("a", buckets, [_five(START + 60, 5), _five(START + 3660, 20)])
    (e,) = analyze(dataset, PRICING, SCHEDULE, now=RESET + 60, min_pct=10).five_hour
    assert e.allocation == pytest.approx(20 / 0.20)
    assert e.used.total_cost() == pytest.approx(119)


def test_windows_at_or_below_min_pct_get_no_allocation():
    dataset = _dataset("a", [_bucket("a", START, 1)], [_five(START + 60, 10)])
    (e,) = analyze(dataset, PRICING, SCHEDULE, now=RESET + 60, min_pct=10).five_hour
    assert e.allocation is None


def test_combined_hosts_sum_usage_and_flag_hosts_missing_coverage():
    snapshot = _five(START + 3600, 50)
    a = _dataset("a", [_bucket("a", START, 30)], [snapshot])
    b = _dataset("b", [_bucket("b", START + 60, 20)], [snapshot])
    (e,) = analyze(merge([a, b]), PRICING, SCHEDULE, now=RESET + 60, min_pct=10).five_hour
    assert e.allocation == pytest.approx(100)
    assert e.gaps == []

    stale = _dataset("b", [_bucket("b", START + 60, 20)], [], data_end=START + 120)
    (e,) = analyze(merge([a, stale]), PRICING, SCHEDULE, now=RESET + 60, min_pct=10).five_hour
    assert [(g.host, g.edge) for g in e.gaps] == [("b", "ends")]


def test_stale_lower_snapshot_after_a_higher_one_is_ignored():
    buckets = [_bucket("a", START, 30), _bucket("a", START + 7200, 99)]
    dataset = _dataset("a", buckets, [_five(START + 3600, 30), _five(START + 7300, 25)])
    (e,) = analyze(dataset, PRICING, SCHEDULE, now=RESET + 60, min_pct=10).five_hour
    assert e.pct == 30
    assert e.allocation == pytest.approx(100)


def test_steps_past_a_hosts_data_end_are_excluded():
    buckets = [_bucket("a", START + 60 * i, 1) for i in range(60)]
    snaps = [_five(START + 600 * i + 30, i) for i in range(1, 6)]
    dataset = _dataset("a", buckets, snaps, data_end=START + 1900)
    steps, _ = increments(dataset, lambda s: s.five_hour, [Window(START, RESET)], SCHEDULE.tz)
    assert [s.dpct for s in steps] == [1, 1]
    assert sum(steps[0].cost.values()) == pytest.approx(10)

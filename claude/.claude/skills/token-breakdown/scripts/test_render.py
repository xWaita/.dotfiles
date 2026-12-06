import dataclasses
import zoneinfo
from pathlib import Path

from analysis import WEEK, analyze
from dataset import Dataset, HostInfo, Limit, Snapshot
from render import Renderer, render
from test_analysis import PRICING, SCHEDULE, _bucket

TEMPLATE = Path(__file__).parent.parent / "assets" / "report.md"
RESET = 60 * 24 * 3600


def _report(buckets, snapshots) -> tuple[str, list[str]]:
    dataset = Dataset([HostInfo("a", "Max 5x", buckets[0].second, RESET)], buckets, snapshots, None, RESET)
    a = analyze(dataset, PRICING, SCHEDULE, now=RESET, min_pct=20)
    renderer = Renderer(zoneinfo.ZoneInfo("UTC"), 20, PRICING.latest_models())
    return render(a, dataset, renderer, TEMPLATE, "x"), list(a.by_model)


def _rows(md: str, section: str) -> list[list[str]]:
    body = md[md.index(f"## {section}\n") :]
    body = body[: body.index("\n## ", 1)]
    return [
        [c.strip() for c in line.strip("|").split("|")] for line in body.splitlines() if line.startswith("| ")
    ]


def _model(model: str, second: int, usd: float):
    return dataclasses.replace(_bucket("a", second, usd), model=model)


def test_weekly_totals_carry_allocation_and_each_week_gets_a_breakdown_table():
    buckets = [_bucket("a", RESET - WEEK - 3600, 5), _bucket("a", RESET - 7200, 30)]
    md, _ = _report(buckets, [Snapshot(RESET - 3600, "a", None, Limit(50, RESET))])
    header, latest, earlier = _rows(md, "Weekly totals")
    assert header[-3:] == ["Total", "Final %", "Est. allocation"]
    assert latest[-2:] == ["50.0%", "60.0k ($60.00)"]
    assert earlier[-2:] == ["–", "–"]
    breakdown = md[md.index("## Weekly breakdown") : md.index("## Notes")]
    assert breakdown.count("\n### ") == 2
    assert [r[0] for r in _rows(md, "Weekly breakdown")].count("**Total**") == 2
    assert "| 30.0k ($30.00) |" in breakdown
    assert "$60.00 (median of 1 window)" in md


def test_used_latest_models_show_least_capable_first_and_older_ones_share_other():
    buckets = [
        _model("claude-fable-5-2", RESET - WEEK - 3600, 50), _bucket("a", RESET - WEEK - 7200, 20),
        _model("claude-fable-5-1", RESET - 7200, 7), _model("claude-haiku-5-5", RESET - 3600, 1),
    ]  # fmt: skip
    md, _ = _report(buckets, [])
    header, latest, _earlier = _rows(md, "Weekly totals")
    assert header[1:-3] == ["claude-haiku-5-5", "claude-opus-5-5", "claude-fable-5-2", "other"]
    assert latest[1:-3] == ["1.0k ($1.00)", "–", "–", "7.0k ($7.00)"]
    models = [r[0] for r in _rows(md, "Weekly breakdown") if r[0] not in ("Model", "**Total**")]
    assert models == ["claude-haiku-5-5", "other (claude-fable-5-1)", "claude-opus-5-5", "claude-fable-5-2"]

"""Usage windows, allocation extrapolation and the statistics behind a report's insights.

Allocation of a window = usage from the window start to its highest level / (that level's pct / 100).
Utilization % is account-wide while usage covers only the hosts in the dataset, so an estimate is a
lower bound unless every host that used the account in that window is included. Per-model weights come
from regressing each level step on the usage spent during it; see regression.py.
"""

import bisect
import dataclasses
import datetime as dt
import itertools
import random
import statistics
import zoneinfo
from collections import defaultdict
from collections.abc import Callable, Sequence
from typing import Self

import regression
from dataset import Dataset, HostInfo, Limit, Snapshot
from ledger import Bucket, Pricing, TokenType
from regression import Increment, Interval, Regression

WEEK = 7 * 24 * 3600
FIVE_HOURS = 5 * 3600
PERMUTATIONS = 10_000


@dataclasses.dataclass(slots=True)
class Usage:
    requests: int = 0
    thinking: int = 0
    web_search_cost: float = 0.0
    tokens: dict[TokenType, int] = dataclasses.field(default_factory=lambda: dict.fromkeys(TokenType, 0))
    cost: dict[TokenType, float] = dataclasses.field(default_factory=lambda: dict.fromkeys(TokenType, 0.0))

    def add(self, bucket: Bucket) -> None:
        self.requests += bucket.requests
        self.thinking += bucket.thinking
        self.web_search_cost += bucket.web_search_cost
        for t in TokenType:
            self.tokens[t] += bucket.tokens[t]
            self.cost[t] += bucket.cost[t]

    def total_cost(self) -> float:
        return sum(self.cost.values()) + self.web_search_cost

    def total_tokens(self) -> int:
        return sum(self.tokens.values())


def usage_between(buckets: Sequence[Bucket], start: float, end: float, model_filter: str = "") -> Usage:
    usage = Usage()
    for b in buckets:
        if start <= b.second < end and model_filter in b.model:
            usage.add(b)
    return usage


def usage_of(buckets: Sequence[Bucket]) -> Usage:
    usage = Usage()
    for b in buckets:
        usage.add(b)
    return usage


def usage_by_model(buckets: Sequence[Bucket]) -> dict[str, Usage]:
    by_model: dict[str, Usage] = defaultdict(Usage)
    for b in buckets:
        by_model[b.model].add(b)
    return dict(sorted(by_model.items(), key=lambda kv: -kv[1].total_cost()))


@dataclasses.dataclass(slots=True, frozen=True)
class Window:
    start: int
    end: int


@dataclasses.dataclass(slots=True, frozen=True)
class Gap:
    host: str
    edge: str  # "starts" or "ends"
    at: int


@dataclasses.dataclass(slots=True)
class Estimate:
    window: Window
    used: Usage  # whole window, up to now
    by_model: dict[str, Usage]  # `used` split by model
    observed_at: float | None  # when the window's highest level was first seen
    pct: float | None
    allocation: float | None  # API $; None at or below the minimum pct or without a snapshot
    partial: bool  # window still open
    gaps: list[Gap]  # hosts whose data does not cover the window up to its snapshot


def weekly_windows(snapshots: Sequence[Snapshot], buckets: Sequence[Bucket], now: float) -> list[Window]:
    """Return weeks ending at each logged reset (or now, without one), extended to cover every bucket."""
    resets = sorted({s.seven_day.resets_at for s in snapshots if s.seven_day}) or [int(now)]
    windows = {Window(r - WEEK, r) for r in resets}
    if buckets:
        first, last = buckets[0].second, max(b.second for b in buckets)
        end = resets[0] - WEEK
        while end > first:
            windows.add(Window(end - WEEK, end))
            end -= WEEK
        start = resets[-1]
        while start <= last:
            windows.add(Window(start, start + WEEK))
            start += WEEK
    return sorted(windows, key=lambda w: w.start)


def five_hour_windows(snapshots: Sequence[Snapshot]) -> list[Window]:
    resets = sorted({s.five_hour.resets_at for s in snapshots if s.five_hour})
    return [Window(r - FIVE_HOURS, r) for r in resets]


type LimitOf = Callable[[Snapshot], Limit | None]


def level_chain(
    snapshots: Sequence[Snapshot], limit_of: LimitOf, window: Window
) -> list[tuple[float, float]]:
    """Return (first seen, pct) of each level, dropping stale lower levels logged after higher ones."""
    earliest: dict[float, float] = {}
    for s in snapshots:
        if (lim := limit_of(s)) and lim.resets_at == window.end:
            earliest[lim.pct] = min(earliest.get(lim.pct, s.ts), s.ts)
    chain: list[tuple[float, float]] = []
    for ts, pct in sorted((ts, pct) for pct, ts in earliest.items()):
        if not chain or pct > chain[-1][1]:
            chain.append((ts, pct))
    return chain


def estimate(window: Window, limit_of: LimitOf, dataset: Dataset, now: float, min_pct: float) -> Estimate:
    chain = level_chain(dataset.snapshots, limit_of, window)
    inside = [b for b in dataset.buckets if window.start <= b.second < window.end]
    used, by_model = usage_of(inside), usage_by_model(inside)
    partial = window.end > now
    cutoff = min(chain[-1][0] if chain else now, window.end)
    gaps = [g for h in dataset.hosts if (g := _gap(h, window.start, cutoff))]
    if not chain:
        return Estimate(window, used, by_model, None, None, None, partial, gaps)
    pct = chain[-1][1]
    allocation = None
    if pct > min_pct:
        allocation = usage_of([b for b in inside if b.second < cutoff]).total_cost() / (pct / 100)
    return Estimate(window, used, by_model, cutoff, pct, allocation, partial, gaps)


def increments(
    dataset: Dataset, limit_of: LimitOf, windows: Sequence[Window], tz: zoneinfo.ZoneInfo
) -> tuple[list[Increment], int]:
    """Return level steps with local usage, and the count of steps with none (unlogged usage only)."""
    ordered = sorted(dataset.buckets, key=lambda b: b.second)
    seconds = [b.second for b in ordered]
    steps, without_usage = [], 0
    for window in windows:
        for (t0, p0), (t1, p1) in itertools.pairwise(level_chain(dataset.snapshots, limit_of, window)):
            if any(_gap(h, t0, t1) for h in dataset.hosts):
                continue
            cost: dict[str, float] = defaultdict(float)
            cache_read: dict[str, float] = defaultdict(float)
            for b in ordered[bisect.bisect_left(seconds, t0) : bisect.bisect_left(seconds, t1)]:
                if b.priced:
                    cost[b.model] += b.total_cost()
                    cache_read[b.model] += b.cost[TokenType.CACHE_READ]
            if not cost:
                without_usage += 1
                continue
            day = dt.datetime.fromtimestamp(t1, tz).date().isoformat()
            steps.append(Increment(day, p1 - p0, dict(cost), dict(cache_read)))
    return steps, without_usage


def _gap(host: HostInfo, start: float, cutoff: float) -> Gap | None:
    if host.data_end < cutoff:
        return Gap(host.host, "ends", host.data_end)
    if host.data_start is not None and host.data_start > start:
        return Gap(host.host, "starts", host.data_start)
    return None


@dataclasses.dataclass(slots=True, frozen=True)
class Spread:
    n: int
    median: float
    q1: float
    q3: float
    cv: float | None  # sample stdev / mean


def spread(values: Sequence[float]) -> Spread | None:
    if not values:
        return None
    if len(values) == 1:
        return Spread(1, values[0], values[0], values[0], None)
    q1, _, q3 = statistics.quantiles(values, n=4, method="inclusive")
    mean = statistics.fmean(values)
    return Spread(
        len(values), statistics.median(values), q1, q3, statistics.stdev(values) / mean if mean else None
    )


def permutation_p(a: Sequence[float], b: Sequence[float], seed: int = 0) -> float:
    """Two-sided permutation p-value for a difference in means."""
    rng = random.Random(seed)
    observed = abs(statistics.fmean(a) - statistics.fmean(b))
    pooled = [*a, *b]
    hits = 0
    for _ in range(PERMUTATIONS):
        rng.shuffle(pooled)
        if abs(statistics.fmean(pooled[: len(a)]) - statistics.fmean(pooled[len(a) :])) >= observed - 1e-12:
            hits += 1
    return (hits + 1) / (PERMUTATIONS + 1)


@dataclasses.dataclass(slots=True, frozen=True)
class Schedule:
    tz: zoneinfo.ZoneInfo
    starts: tuple[int, ...]  # minutes after local midnight
    tolerance: int  # minutes

    @classmethod
    def from_config(cls, config: dict) -> Self:
        starts = tuple(int(h) * 60 + int(m) for h, m in (t.split(":") for t in config["five_hour_schedule"]))
        return cls(zoneinfo.ZoneInfo(config["timezone"]), starts, config["schedule_tolerance_minutes"])

    def _minute_of_day(self, epoch: float) -> int:
        local = dt.datetime.fromtimestamp(epoch, self.tz)
        return local.hour * 60 + local.minute

    def matches_start(self, epoch: float) -> bool:
        m = self._minute_of_day(epoch)
        return any(min((m - s) % 1440, (s - m) % 1440) <= self.tolerance for s in self.starts)

    def covers(self, epoch: float) -> bool:
        m = self._minute_of_day(epoch)
        return any((m - s) % 1440 < FIVE_HOURS // 60 for s in self.starts)


@dataclasses.dataclass(slots=True)
class Analysis:
    total: Usage
    by_model: dict[str, Usage]
    weekly: list[Estimate]
    five_hour: list[Estimate]
    regression: dict[str, Regression]  # "5hr"/"weekly"
    steps_without_usage: dict[str, int]
    facts: dict


def analyze(dataset: Dataset, pricing: Pricing, schedule: Schedule, now: float, min_pct: float) -> Analysis:
    buckets = dataset.buckets
    kinds: dict[str, tuple[LimitOf, list[Window]]] = {
        "5hr": (lambda s: s.five_hour, five_hour_windows(dataset.snapshots)),
        "weekly": (lambda s: s.seven_day, weekly_windows(dataset.snapshots, buckets, now)),
    }
    estimates = {k: [estimate(w, f, dataset, now, min_pct) for w in ws] for k, (f, ws) in kinds.items()}
    fits, without_usage = {}, {}
    for kind, (limit_of, windows) in kinds.items():
        steps, without_usage[kind] = increments(dataset, limit_of, windows, schedule.tz)
        fits[kind] = regression.fit(steps, pricing.latest_models(), pricing.reference_model)
    analysis = Analysis(
        usage_of(buckets),
        usage_by_model(buckets),
        estimates["weekly"],
        estimates["5hr"],
        fits,
        without_usage,
        {},
    )
    analysis.facts = _facts(analysis, dataset, pricing, schedule)
    return analysis


def _week_of(epoch: float, weekly: Sequence[Estimate]) -> Window | None:
    return next((e.window for e in weekly if e.window.start <= epoch < e.window.end), None)


def _facts(a: Analysis, dataset: Dataset, pricing: Pricing, schedule: Schedule) -> dict:
    total_cost = a.total.total_cost() or 1.0
    cost_share = {str(t): round(a.total.cost[t] / total_cost, 4) for t in TokenType}
    uncached_equiv = sum(
        b.cost[TokenType.CACHE_READ] / pricing.lookup(b.model).cache_read_multiplier
        for b in dataset.buckets
        if b.priced
    )
    write_premium = a.total.cost[TokenType.CACHE_WRITE_5M] * (
        1 - 1 / pricing.cache_write_5m_multiplier
    ) + a.total.cost[TokenType.CACHE_WRITE_1H] * (1 - 1 / pricing.cache_write_1h_multiplier)
    outside = Usage()
    for b in dataset.buckets:
        if not schedule.covers(b.second):
            outside.add(b)

    facts: dict = {
        "cost_share_by_token_type": cost_share,
        "cache": {
            "read_savings_usd": round(uncached_equiv - a.total.cost[TokenType.CACHE_READ], 2),
            "write_premium_usd": round(write_premium, 2),
            "write_share_of_cost": round(
                (a.total.cost[TokenType.CACHE_WRITE_5M] + a.total.cost[TokenType.CACHE_WRITE_1H])
                / total_cost,
                4,
            ),
            "tokens_1h_vs_5m": [
                a.total.tokens[TokenType.CACHE_WRITE_1H],
                a.total.tokens[TokenType.CACHE_WRITE_5M],
            ],
        },
        "thinking_share_of_output": round(a.total.thinking / (a.total.tokens[TokenType.OUTPUT] or 1), 4),
        "model_cost_share_by_week": [
            {
                "week_start": e.window.start,
                "shares": {
                    m: round(u.total_cost() / (e.used.total_cost() or 1), 3) for m, u in e.by_model.items()
                },
            }
            for e in a.weekly
            if e.used.requests
        ],
        "outside_schedule": {
            "cost_share": round(outside.total_cost() / total_cost, 4),
            "requests": outside.requests,
        },
        "unscheduled_5hr_windows": [
            e.window.start for e in a.five_hour if not schedule.matches_start(e.window.start)
        ],
        "five_hour_windows_below_min_pct": sum(e.allocation is None for e in a.five_hour),
        "regression": {k: _regression_facts(r, a.steps_without_usage[k]) for k, r in a.regression.items()},
        "unpriced_models": sorted({b.model for b in dataset.buckets if not b.priced}),
        "windows_with_gaps": [
            {"start": e.window.start, "gaps": [dataclasses.asdict(g) for g in e.gaps]}
            for e in [*a.weekly, *a.five_hour]
            if e.gaps and e.allocation
        ],
    }
    facts["weekly_allocation_usd"] = [
        {"start": e.window.start, "usd": round(e.allocation, 2), "partial": e.partial}
        for e in a.weekly
        if e.allocation
    ]
    facts["five_hour_vs_latest_week"] = _change_test(a)
    facts["scoped_limits"] = _scoped_limits(a, dataset)
    if dataset.current and (breakdown := dataset.current.get("seven_day_breakdown")):
        facts["seven_day_breakdown"] = {r["display_name"]: r["percent"] for r in breakdown.get("rows", [])}
    return facts


def _change_test(a: Analysis) -> dict | None:
    latest = next((e.window for e in reversed(a.weekly)), None)
    if latest is None:
        return None
    allocated = [e for e in a.five_hour if e.allocation]
    recent = [e.allocation for e in allocated if _week_of(e.window.start, a.weekly) == latest]
    earlier = [e.allocation for e in allocated if e.window.start < latest.start]
    if len(recent) < 2 or len(earlier) < 2:
        return {"recent_n": len(recent), "earlier_n": len(earlier), "p": None}
    return {
        "recent_n": len(recent),
        "earlier_n": len(earlier),
        "recent_mean_usd": round(statistics.fmean(recent), 2),
        "earlier_mean_usd": round(statistics.fmean(earlier), 2),
        "change": round(statistics.fmean(recent) / statistics.fmean(earlier) - 1, 4),
        "p": round(permutation_p(recent, earlier), 4),
    }


def _scoped_limits(a: Analysis, dataset: Dataset) -> list[dict]:
    """Extrapolate each model-scoped weekly limit from that model family's usage in the current week."""
    if not dataset.current or not a.weekly:
        return []
    week = a.weekly[-1].window
    scoped = []
    for limit in dataset.current.get("limits", []):
        if limit.get("kind") != "weekly_scoped" or not (model := (limit.get("scope") or {}).get("model")):
            continue
        name = model.get("display_name") or ""
        pct = limit.get("percent_precise", limit.get("percent"))
        used = usage_between(dataset.buckets, week.start, dataset.current["fetched_at"], name.lower())
        scoped.append({
            "model": name,
            "pct": pct,
            "used_usd": round(used.total_cost(), 2),
            "allocation_usd": round(used.total_cost() / (pct / 100), 2) if pct else None,
        })  # fmt: skip
    return scoped


def _interval(i: Interval | None, digits: int) -> list | None:
    if i is None:
        return None
    return [round(x, digits) if x is not None and x != float("inf") else x for x in (i.value, i.lo, i.hi)]


def _regression_facts(r: Regression, steps_without_usage: int) -> dict:
    return {
        "n_increments": r.n_increments,
        "n_days": r.n_days,
        "increments_without_local_usage": steps_without_usage,
        "rmse_pct_points": {str(v): None if x is None else round(x, 3) for v, x in r.rmse.items()},
        "best": str(b) if (b := r.best()) else None,
        "pooled_allocation_usd": _interval(r.allocation(), 2),
        "weight_reference": r.reference,
        "per_model": {
            g: {
                "allocation_usd": _interval(r.allocation(g), 2),
                "weight_vs_api": _interval(r.weight_vs_api.get(g), 3),
            }
            for g in r.groups
        },
        "cache_read_weight": _interval(r.cache_read_weight, 3),
    }

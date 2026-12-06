"""Per-model limit weights from regressing each utilization step on the usage spent during it.

The logger records the first render at which a utilization level appears, so consecutive levels of a
window bound an interval whose Δpct is known almost exactly. OLS without intercept fits
Δpct = Σ θ_g · cost_g on each increment's API-$ cost per model group: 100/θ_g is the window's allocation
in $ if spent on model g alone, and θ_g/θ_reference is how much more of the limit one API-$ of g uses
than one API-$ of the reference model: 1 when the limit follows API price ratios. Only such ratios are
identified, as the limit's own $ → % rule is unknown.
Variants are compared by leave-one-day-out RMSE, and days are resampled for confidence intervals,
because unlogged usage (other hosts, claude.ai) correlates within a day.
"""

import dataclasses
import enum
import math
import random
from collections import defaultdict
from collections.abc import Sequence
from typing import Self

OTHER = "other"
MIN_GROUP_SHARE = 0.05
MIN_DAYS = 3
MIN_INCREMENTS_PER_PARAM = 10
RESAMPLES = 2000

type Matrix = list[list[float]]


class Variant(enum.StrEnum):
    POOLED = "pooled (API ratios)"
    PER_MODEL = "per model"
    CACHE_SPLIT = "per model + cache reads"


@dataclasses.dataclass(slots=True, frozen=True)
class Increment:
    day: str  # local date: the resampling cluster
    dpct: float
    cost: dict[str, float]  # model -> API $
    cache_read: dict[str, float]  # model -> API $ of cache reads, included in cost


@dataclasses.dataclass(slots=True, frozen=True)
class Interval:
    value: float
    lo: float | None  # 95% bootstrap bounds; None when too few resamples solved
    hi: float | None


@dataclasses.dataclass(slots=True)
class Regression:
    n_increments: int
    n_days: int
    groups: list[str]
    rmse: dict[Variant, float | None]  # leave-one-day-out, in pct points; None when not fitted
    theta: dict[Variant, list[Interval]]  # pct per $, per feature
    reference: str | None  # the group weights are relative to; None when it is not a group
    weight_vs_api: dict[str, Interval]  # per-model θ / reference θ
    cache_read_weight: Interval | None  # φ / cost-weighted per-model θ

    def best(self) -> Variant | None:
        known = {v: r for v, r in self.rmse.items() if r is not None}
        return min(known, key=known.get) if known else None

    def allocation(self, group: str | None = None) -> Interval | None:
        """Return the allocation in $ for one group (per-model fit), or for all models (pooled fit)."""
        variant = Variant.POOLED if group is None else Variant.PER_MODEL
        if variant not in self.theta:
            return None
        t = self.theta[variant][0 if group is None else self.groups.index(group)]
        if t.value <= 0:
            return None
        if t.lo is None or t.hi is None:
            return Interval(100 / t.value, None, None)
        return Interval(100 / t.value, 100 / t.hi, 100 / t.lo if t.lo > 0 else math.inf)


def groups(increments: Sequence[Increment], models: Sequence[str]) -> list[str]:
    """Return the given models with at least MIN_GROUP_SHARE of increment cost, in their order, then OTHER."""
    totals: dict[str, float] = defaultdict(float)
    for inc in increments:
        for model, usd in inc.cost.items():
            totals[model] += usd
    grand = sum(totals.values()) or 1.0
    main = [m for m in models if totals.get(m, 0.0) / grand >= MIN_GROUP_SHARE]
    return main + ([OTHER] if len(main) < len(totals) else [])


def _group_of(model: str, names: Sequence[str]) -> str:
    return model if model in names else OTHER


def _features(inc: Increment, variant: Variant, names: Sequence[str]) -> list[float]:
    if variant is Variant.POOLED:
        return [sum(inc.cost.values())]
    row = dict.fromkeys(names, 0.0)
    for model, usd in inc.cost.items():
        row[_group_of(model, names)] += usd - (inc.cache_read[model] if variant is Variant.CACHE_SPLIT else 0)
    return [*row.values()] + ([sum(inc.cache_read.values())] if variant is Variant.CACHE_SPLIT else [])


def _solve(a: Matrix, b: list[float]) -> list[float] | None:
    """Solve a·x = b by Gauss-Jordan elimination; None when a is singular."""
    n = len(b)
    scale = max(abs(a[i][i]) for i in range(n))
    m = [[*a[i], b[i]] for i in range(n)]
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(m[r][col]))
        if abs(m[pivot][col]) <= 1e-10 * scale:
            return None
        m[col], m[pivot] = m[pivot], m[col]
        for r in range(n):
            if r != col and m[r][col]:
                f = m[r][col] / m[col][col]
                m[r] = [x - f * y for x, y in zip(m[r], m[col], strict=True)]
    return [m[i][n] / m[i][i] for i in range(n)]


@dataclasses.dataclass(slots=True)
class _Normal:
    """Sufficient statistics X'X and X'y, summable across days."""

    xtx: Matrix
    xty: list[float]

    @classmethod
    def zero(cls, k: int) -> Self:
        return cls([[0.0] * k for _ in range(k)], [0.0] * k)

    def add(self, other: Self, sign: float = 1.0) -> None:
        for i, row in enumerate(other.xtx):
            self.xty[i] += sign * other.xty[i]
            for j, v in enumerate(row):
                self.xtx[i][j] += sign * v

    def add_row(self, x: list[float], y: float) -> None:
        for i, xi in enumerate(x):
            self.xty[i] += xi * y
            for j, xj in enumerate(x):
                self.xtx[i][j] += xi * xj

    def solve(self) -> list[float] | None:
        return _solve(self.xtx, self.xty)


def _percentile(sorted_values: Sequence[float], q: float) -> float:
    return sorted_values[min(len(sorted_values) - 1, int(q * len(sorted_values)))]


def _interval(value: float, samples: list[float]) -> Interval:
    if len(samples) < RESAMPLES // 2:
        return Interval(value, None, None)
    samples.sort()
    return Interval(value, _percentile(samples, 0.025), _percentile(samples, 0.975))


def fit(increments: Sequence[Increment], models: Sequence[str], reference: str, seed: int = 0) -> Regression:
    """Fit every variant with enough data over groups(); unfitted variants are absent from theta."""
    names = groups(increments, models)
    days = sorted({inc.day for inc in increments})
    rows: dict[Variant, dict[str, list[tuple[list[float], float]]]] = {}
    stats: dict[Variant, dict[str, _Normal]] = {}
    for variant in Variant:
        k = len(_features(increments[0], variant, names)) if increments else 1
        if len(days) < MIN_DAYS or len(increments) < MIN_INCREMENTS_PER_PARAM * k:
            continue
        rows[variant] = defaultdict(list)
        stats[variant] = defaultdict(lambda k=k: _Normal.zero(k))
        for inc in increments:
            x = _features(inc, variant, names)
            rows[variant][inc.day].append((x, inc.dpct))
            stats[variant][inc.day].add_row(x, inc.dpct)

    theta, rmse = {}, {}
    for variant, by_day in stats.items():
        total = _Normal.zero(len(next(iter(by_day.values())).xty))
        for s in by_day.values():
            total.add(s)
        if (solution := total.solve()) is None:
            continue
        theta[variant] = solution
        rmse[variant] = _lodo_rmse(total, by_day, rows[variant])

    samples: dict[tuple, list[float]] = defaultdict(list)
    noncache = _noncache_totals(increments, names)
    ref = names.index(reference) if reference in names else None
    rng = random.Random(seed)
    for _ in range(RESAMPLES if theta else 0):
        resample = rng.choices(days, k=len(days))
        solved: dict[Variant, list[float]] = {}
        for variant in theta:
            normal = _Normal.zero(len(theta[variant]))
            for day in resample:
                normal.add(stats[variant][day])
            if (s := normal.solve()) is not None:
                solved[variant] = s
                for i, v in enumerate(s):
                    samples[(variant, i)].append(v)
        for key, value in _derived(solved, names, noncache, ref).items():
            samples[key].append(value)

    derived = _derived(theta, names, noncache, ref)
    return Regression(
        n_increments=len(increments),
        n_days=len(days),
        groups=names,
        rmse={v: rmse.get(v) for v in Variant},
        reference=reference if ref is not None else None,
        theta={v: [_interval(t, samples[(v, i)]) for i, t in enumerate(ts)] for v, ts in theta.items()},
        weight_vs_api={g: _interval(derived[("weight", g)], samples[("weight", g)])
                       for g in names if ("weight", g) in derived},
        cache_read_weight=_interval(derived["cache_read"], samples["cache_read"])
        if "cache_read" in derived else None,
    )  # fmt: skip


def _lodo_rmse(
    total: _Normal, by_day: dict[str, _Normal], rows: dict[str, list[tuple[list[float], float]]]
) -> float | None:
    squared, n = 0.0, 0
    for day, held_out in by_day.items():
        train = _Normal([r[:] for r in total.xtx], total.xty[:])
        train.add(held_out, -1.0)
        if (coef := train.solve()) is None:
            return None
        for x, y in rows[day]:
            squared += (y - sum(c * xi for c, xi in zip(coef, x, strict=True))) ** 2
            n += 1
    return math.sqrt(squared / n)


def _noncache_totals(increments: Sequence[Increment], names: Sequence[str]) -> dict[str, float]:
    totals = dict.fromkeys(names, 0.0)
    for inc in increments:
        for model, usd in inc.cost.items():
            totals[_group_of(model, names)] += usd - inc.cache_read[model]
    return totals


def _derived(
    solved: dict[Variant, list[float]], names: Sequence[str], noncache: dict[str, float], ref: int | None
) -> dict:
    out: dict = {}
    if ref is not None and (per_model := solved.get(Variant.PER_MODEL)) and per_model[ref]:
        out |= {("weight", g): per_model[i] / per_model[ref] for i, g in enumerate(names)}
    if split := solved.get(Variant.CACHE_SPLIT):
        weight = sum(noncache.values())
        mean = sum(split[i] * noncache[g] for i, g in enumerate(names)) / weight if weight else 0.0
        if mean:
            out["cache_read"] = split[-1] / mean
    return out

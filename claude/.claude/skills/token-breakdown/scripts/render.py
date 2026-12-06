"""Render an analysis into the markdown report template."""

import datetime as dt
import string
import zoneinfo
from collections.abc import Iterable, Sequence
from pathlib import Path

from analysis import Analysis, Estimate, Usage, spread
from dataset import Dataset
from ledger import TokenType
from regression import MIN_DAYS, MIN_INCREMENTS_PER_PARAM, OTHER, Interval, Regression, Variant

_TYPE_LABELS = {
    TokenType.INPUT: "Input",
    TokenType.CACHE_WRITE_5M: "Cache write 5m",
    TokenType.CACHE_WRITE_1H: "Cache write 1h",
    TokenType.CACHE_READ: "Cache read",
    TokenType.OUTPUT: "Output",
}


def tokens(n: float) -> str:
    for size, suffix in ((1e9, "B"), (1e6, "M"), (1e3, "k")):
        if abs(n) >= size:
            return f"{n / size:.1f}{suffix}"
    return f"{n:.0f}"


def usd(x: float) -> str:
    return f"${x:,.0f}" if abs(x) >= 100 else f"${x:,.2f}"


def _table(header: Sequence[str], rows: Sequence[Sequence[str]]) -> str:
    if not rows:
        return "_No data._"
    lines = ["| " + " | ".join(header) + " |", "|" + "---|" * len(header)]
    lines += ["| " + " | ".join(r) + " |" for r in rows]
    return "\n".join(lines)


class Renderer:
    def __init__(self, tz: zoneinfo.ZoneInfo, min_pct: float, models: Sequence[str]):
        self.tz = tz
        self.min_pct = min_pct
        self.models = models  # shown on their own, in this order; the rest share "other"

    def time(self, epoch: float, fmt: str = "%a %d %b %H:%M") -> str:
        return dt.datetime.fromtimestamp(epoch, self.tz).strftime(fmt)

    def _split(self, by_model: dict[str, Usage]) -> tuple[list[tuple[str, Usage]], dict[str, Usage]]:
        own = [(m, by_model[m]) for m in self.models if m in by_model]
        return own, {m: u for m, u in by_model.items() if m not in self.models}

    def _weeks(self, a: Analysis) -> list[Estimate]:
        return [e for e in reversed(a.weekly) if e.used.requests]

    def weekly_totals_table(self, a: Analysis) -> str:
        own, rest = self._split(a.by_model)
        columns = [m for m, _ in own] + ([OTHER] if rest else [])
        rows = []
        for e in self._weeks(a):
            u = e.used
            allocation = (
                _cell(e.allocation * u.total_tokens() / u.total_cost(), e.allocation)
                if e.allocation and u.total_cost()
                else "–"
            )
            week_own, week_rest = self._split(e.by_model)
            by_column = dict(week_own) | ({OTHER: _sum_usage(week_rest.values())} if week_rest else {})
            cells = [_total(by_column[c]) if c in by_column else "–" for c in columns]
            final = "–" if e.pct is None else f"{e.pct:.1f}%"
            rows.append([self._week_label(e), *cells, _total(u), final, allocation])
        return _table(["Week", *columns, "Total", "Final %", "Est. allocation"], rows)

    def weekly_breakdown(self, a: Analysis) -> str:
        sections = []
        for e in self._weeks(a):
            week_cost = e.used.total_cost() or 1.0
            own, rest = self._split(e.by_model)
            if rest:
                own.append((f"{OTHER} ({', '.join(rest)})", _sum_usage(rest.values())))
            rows = [
                [model, f"{u.requests:,}", *(_cell(u.tokens[t], u.cost[t]) for t in TokenType),
                 tokens(u.thinking), _total(u), f"{u.total_cost() / week_cost:.0%}"]
                for model, u in [*own, ("**Total**", e.used)]
            ]  # fmt: skip
            header = ["Model", "Requests", *_TYPE_LABELS.values(), "Thinking", "Total", "Share"]
            sections.append(f"### {self._week_label(e)}\n\n{_table(header, rows)}")
        return "\n\n".join(sections) or "_No usage._"

    def _week_label(self, e: Estimate) -> str:
        label = f"{self.time(e.window.start, '%a %d %b')} – {self.time(e.window.end, '%a %d %b')}"
        return label + (" (to date)" if e.partial else "")

    def _limits(self, a: Analysis) -> dict[str, list[Estimate]]:
        return {"5-hour": a.five_hour, "Weekly": a.weekly}

    def _group_usage(self, a: Analysis, group: str | None, groups: list[str]) -> Usage:
        if group is None:
            return a.total
        if group != OTHER:
            return a.by_model.get(group, Usage())
        return _sum_usage(u for model, u in a.by_model.items() if model not in groups)

    def allocations(self, a: Analysis) -> str:
        sections = []
        for (label, estimates), (key, r) in zip(self._limits(a).items(), a.regression.items(), strict=True):
            rows = []
            for group in [*(r.groups if Variant.PER_MODEL in r.theta else []), None]:
                if group is None and Variant.POOLED not in r.theta:
                    if s := spread([e.allocation for e in estimates if e.allocation]):
                        value = Interval(s.median, None, None)
                        cell = f"{usd(s.median)} (median of {s.n} window{'s' if s.n > 1 else ''})"
                    else:
                        value, cell = None, "–"
                else:
                    value = r.allocation(group)
                    cell = _usd_interval(value)
                u = self._group_usage(a, group, r.groups)
                per_token = u.total_tokens() / u.total_cost() if u.total_cost() else None
                rows.append([
                    "all models" if group is None else group,
                    tokens(value.value * per_token) if value and per_token else "–",
                    cell,
                    "" if group is None else "1.00 (reference)" if group == r.reference
                    else _ratio_interval(r.weight_vs_api.get(group)),
                ])  # fmt: skip
            header = ["Model", "Token allocation", "$ Allocation (95% CI)", "Weight vs API (95% CI)"]
            sections.append(f"### {label}\n\n{_table(header, rows)}\n\n{self._fit_note(a, key, r)}")
        return "\n\n".join(sections)

    def _fit_note(self, a: Analysis, key: str, r: Regression) -> str:
        line = f"{r.n_increments} steps over {r.n_days} day{'s' if r.n_days != 1 else ''}"
        if n := a.steps_without_usage[key]:
            line += f", plus {n} with no local usage left out"
        if best := r.best():
            fitted = sorted(((v, x) for v, x in r.rmse.items() if x is not None), key=lambda vx: vx[1])
            line += "; CV RMSE (pct points) " + ", ".join(
                f"{v} {x:.2f}" + (" ✓" if v is best else "") for v, x in fitted
            )
        else:
            line += f"; regression needs {MIN_DAYS} days and {MIN_INCREMENTS_PER_PARAM} steps per parameter"
        if r.cache_read_weight:
            line += f"; cache reads count {_ratio_interval(r.cache_read_weight)}× their API weight"
        return f"- {line}."

    def notes(self, a: Analysis, dataset: Dataset) -> str:
        lines = []
        if len(dataset.hosts) == 1:
            lines.append(
                "Utilization % is account-wide but usage here is from this host only, so allocations are "
                "lower bounds whenever other machines used the account. Combine every host's reports to "
                "correct them."
            )
        if unpriced := a.facts["unpriced_models"]:
            lines.append(f"Missing from `assets/pricing.json`, so excluded from $: {', '.join(unpriced)}.")
        lines.append(
            "Usage outside Claude Code transcripts (claude.ai chat, cloud scheduled runs) counts toward "
            "the % but not toward usage here."
        )
        if breakdown := a.facts.get("seven_day_breakdown"):
            lines.append(
                "Current week by surface: " + ", ".join(f"{k} {v}%" for k, v in breakdown.items()) + "."
            )
        for label, estimates in self._limits(a).items():
            for e in estimates:
                if e.allocation and e.gaps:
                    missing = "; ".join(f"{g.host} data {g.edge} {self.time(g.at)}" for g in e.gaps)
                    start = self.time(e.window.start)
                    lines.append(f"{label} window from {start}: allocation misses usage ({missing}).")
        for s in a.facts["scoped_limits"]:
            alloc = f", est. allocation {usd(s['allocation_usd'])}" if s["allocation_usd"] else ""
            lines.append(f"{s['model']}-scoped weekly limit: {s['pct']}% used ({usd(s['used_usd'])}{alloc}).")
        return "\n".join(f"- {line}" for line in lines)


def _sum_usage(usages: Iterable[Usage]) -> Usage:
    total = Usage()
    for u in usages:
        total.requests += u.requests
        total.thinking += u.thinking
        total.web_search_cost += u.web_search_cost
        for t in TokenType:
            total.tokens[t] += u.tokens[t]
            total.cost[t] += u.cost[t]
    return total


def _total(u: Usage) -> str:
    return _cell(u.total_tokens(), u.total_cost())


def _cell(n: float, x: float) -> str:
    return f"{tokens(n)} ({usd(x)})" if n or x else "–"


def _usd_interval(i: Interval | None) -> str:
    if i is None:
        return "not identified"
    if i.lo is None:
        return usd(i.value)
    return f"{usd(i.value)} ({usd(i.lo)}–{'∞' if i.hi == float('inf') else usd(i.hi)})"


def _ratio_interval(i: Interval | None) -> str:
    if i is None:
        return "–"
    if i.lo is None:
        return f"{i.value:.2f}"
    return f"{i.value:.2f} ({i.lo:.2f}–{i.hi:.2f})"


def render(a: Analysis, dataset: Dataset, renderer: Renderer, template: Path, pricing_source: str) -> str:
    starts = [h.data_start for h in dataset.hosts if h.data_start is not None]
    end = renderer.time(dataset.generated_at, "%d %b %Y %H:%M %Z")
    data_range = f"{renderer.time(min(starts), '%d %b %Y')} – {end}" if starts else "none"
    hosts = ", ".join(f"{h.host} (to {renderer.time(h.data_end)})" for h in dataset.hosts)
    plans = ", ".join(sorted({h.plan for h in dataset.hosts}))
    title = dataset.hosts[0].host if len(dataset.hosts) == 1 else f"{len(dataset.hosts)} hosts combined"
    return string.Template(template.read_text()).substitute(
        title=title,
        plan=plans,
        hosts=hosts,
        generated=renderer.time(dataset.generated_at, "%a %d %b %Y %H:%M %Z"),
        data_range=data_range,
        counts=f"{a.total.requests:,} / {len(dataset.snapshots):,}",
        pricing_source=pricing_source,
        min_pct=f"{renderer.min_pct:g}",
        allocations=renderer.allocations(a),
        weekly_totals_table=renderer.weekly_totals_table(a),
        weekly_breakdown=renderer.weekly_breakdown(a),
        notes=renderer.notes(a, dataset),
    )

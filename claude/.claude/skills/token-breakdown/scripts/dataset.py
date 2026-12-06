"""Usage datasets: buckets plus utilization snapshots, saved as report sidecars and merged across hosts."""

import dataclasses
import datetime as dt
import json
from collections.abc import Iterable
from pathlib import Path
from typing import Self

from ledger import BUCKET_FIELDS, Bucket

SCHEMA = 2
_PLAN_NAMES = {"pro": "Pro", "max": "Max", "ultra": "Ultra", "team": "Team", "enterprise": "Enterprise"}


@dataclasses.dataclass(slots=True, frozen=True)
class Limit:
    pct: float
    resets_at: int  # epoch seconds, rounded to the minute: reset times jitter by sub-second amounts


@dataclasses.dataclass(slots=True, frozen=True)
class Snapshot:
    ts: float
    host: str
    five_hour: Limit | None
    seven_day: Limit | None

    def to_json(self) -> dict:
        return dataclasses.asdict(self)

    @classmethod
    def from_json(cls, raw: dict) -> Self | None:
        five, seven = (_limit(raw.get(k)) for k in ("five_hour", "seven_day"))
        if five is None and seven is None:
            return None
        return cls(float(raw["ts"]), raw.get("host") or "unknown", five, seven)


@dataclasses.dataclass(slots=True, frozen=True)
class HostInfo:
    host: str
    plan: str
    data_start: int | None
    data_end: int  # epoch seconds the host's newest report was generated


@dataclasses.dataclass(slots=True)
class Dataset:
    hosts: list[HostInfo]
    buckets: list[Bucket]
    snapshots: list[Snapshot]
    current: dict | None  # Claude Code's cachedUsageUtilization at generation time
    generated_at: int

    def save(self, path: Path) -> None:
        payload = {
            "schema": SCHEMA,
            "generated_at": self.generated_at,
            "hosts": [dataclasses.asdict(h) for h in self.hosts],
            "bucket_fields": BUCKET_FIELDS,
            "buckets": [b.to_row() for b in self.buckets],
            "snapshots": [s.to_json() for s in self.snapshots],
            "current": self.current,
        }
        path.write_text(json.dumps(payload, separators=(",", ":")))

    @classmethod
    def load(cls, path: Path) -> Self:
        raw = json.loads(path.read_text())
        if raw["schema"] != SCHEMA or raw["bucket_fields"] != BUCKET_FIELDS:
            raise ValueError(f"{path}: unsupported report schema")
        return cls(
            hosts=[HostInfo(**h) for h in raw["hosts"]],
            buckets=[Bucket.from_row(r) for r in raw["buckets"]],
            snapshots=[s for r in raw["snapshots"] if (s := Snapshot.from_json(r))],
            current=raw["current"],
            generated_at=raw["generated_at"],
        )


def _round_minute(epoch: float) -> int:
    return round(epoch / 60) * 60


def _limit(raw: dict | None) -> Limit | None:
    if not raw or raw.get("pct") is None or raw.get("resets_at") is None:
        return None
    return Limit(float(raw["pct"]), _round_minute(float(raw["resets_at"])))


def read_snapshot_log(path: Path) -> list[Snapshot]:
    if not path.exists():
        return []
    snapshots = []
    for line in path.read_text().splitlines():
        try:
            if snapshot := Snapshot.from_json(json.loads(line)):
                snapshots.append(snapshot)
        except (json.JSONDecodeError, KeyError, TypeError, ValueError):
            continue
    return snapshots


def _cached_limit(raw: dict | None) -> Limit | None:
    if not raw or not raw.get("resets_at"):
        return None
    pct = raw.get("utilization_precise", raw.get("utilization"))
    resets_at = dt.datetime.fromisoformat(raw["resets_at"]).timestamp()
    return Limit(float(pct), _round_minute(resets_at))


def cached_utilization(claude_json: Path, host: str) -> tuple[dict | None, Snapshot | None]:
    """Return Claude Code's cached utilization payload and the snapshot it implies."""
    if not claude_json.exists():
        return None, None
    cache = json.loads(claude_json.read_text()).get("cachedUsageUtilization")
    if not cache:
        return None, None
    utilization = cache["utilization"]
    five, seven = _cached_limit(utilization.get("five_hour")), _cached_limit(utilization.get("seven_day"))
    snapshot = Snapshot(cache["fetchedAtMs"] / 1000, host, five, seven) if five or seven else None
    current = {
        "fetched_at": cache["fetchedAtMs"] / 1000,
        "limits": utilization.get("limits") or [],
        "seven_day_breakdown": utilization.get("seven_day_breakdown"),
    }
    return current, snapshot


def plan_name(credentials: Path) -> str:
    if not credentials.exists():
        return "unknown"
    oauth = json.loads(credentials.read_text()).get("claudeAiOauth") or {}
    name = _PLAN_NAMES.get(oauth.get("subscriptionType") or "", oauth.get("subscriptionType") or "unknown")
    tier = oauth.get("rateLimitTier") or ""
    multiple = next((part for part in tier.split("_") if part.endswith("x") and part[:-1].isdigit()), None)
    return f"{name} {multiple}" if multiple else name


def merge(datasets: Iterable[Dataset]) -> Dataset:
    """Merge reports: per host, a newer report's buckets win; an older one adds only seconds before them."""
    datasets = sorted(datasets, key=lambda d: d.generated_at, reverse=True)
    hosts: dict[str, HostInfo] = {}
    covered_from: dict[str, float] = {}
    buckets: list[Bucket] = []
    for dataset in datasets:
        for info in dataset.hosts:
            start = covered_from.get(info.host, float("inf"))
            buckets.extend(b for b in dataset.buckets if b.host == info.host and b.second < start)
            if info.data_start is not None:
                covered_from[info.host] = min(start, info.data_start)
            if (known := hosts.get(info.host)) is None:
                hosts[info.host] = info
            elif info.data_start is not None and (
                known.data_start is None or info.data_start < known.data_start
            ):
                hosts[info.host] = dataclasses.replace(known, data_start=info.data_start)
    snapshots = sorted({s for d in datasets for s in d.snapshots}, key=lambda s: (s.ts, s.host))
    return Dataset(
        hosts=sorted(hosts.values(), key=lambda h: h.host),
        buckets=sorted(buckets, key=Bucket.key),
        snapshots=snapshots,
        current=next((d.current for d in datasets if d.current), None),
        generated_at=max(d.generated_at for d in datasets),
    )

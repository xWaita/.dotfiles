#!/usr/bin/env python3
"""Write a token-usage report for this host, or combine saved reports across hosts; prints facts JSON."""

import argparse
import datetime as dt
import json
import socket
import time
import zoneinfo
from pathlib import Path

from analysis import Schedule, analyze
from dataset import Dataset, HostInfo, cached_utilization, merge, plan_name, read_snapshot_log
from ledger import Pricing, bucketize, read_requests, transcript_lines
from render import Renderer, render

SKILL_DIR = Path(__file__).resolve().parent.parent
CLAUDE_DIR = Path.home() / ".claude"
DATA_DIR = CLAUDE_DIR / "token-breakdown"


def build_local(pricing: Pricing, now: float) -> Dataset:
    host = socket.gethostname()
    buckets = bucketize(read_requests(transcript_lines(CLAUDE_DIR / "projects")), pricing, host)
    current, cached = cached_utilization(Path.home() / ".claude.json", host)
    snapshots = {*read_snapshot_log(DATA_DIR / "snapshots.jsonl"), *([cached] if cached else [])}
    info = HostInfo(
        host, plan_name(CLAUDE_DIR / ".credentials.json"), buckets[0].second if buckets else None, int(now)
    )
    return Dataset([info], buckets, sorted(snapshots, key=lambda s: s.ts), current, int(now))


def write_report(
    dataset: Dataset, stem: str, reports_dir: Path, pricing: Pricing, config: dict, now: float
) -> dict:
    reports_dir.mkdir(parents=True, exist_ok=True)
    data_path, md_path = reports_dir / f"{stem}.json", reports_dir / f"{stem}.md"
    dataset.save(data_path)
    schedule = Schedule.from_config(config)
    min_pct = config["min_extrapolation_pct"]
    analysis = analyze(dataset, pricing, schedule, now, min_pct)
    renderer = Renderer(schedule.tz, min_pct, pricing.latest_models())
    source = json.loads((SKILL_DIR / "assets" / "pricing.json").read_text())["source"]
    md_path.write_text(render(analysis, dataset, renderer, SKILL_DIR / "assets" / "report.md", source))
    return {"report": str(md_path), "data": str(data_path), "facts": analysis.facts}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reports-dir", type=Path, default=DATA_DIR / "reports")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("report", help="report on this host's transcripts")
    combine = sub.add_parser(
        "combine", help="combine report JSON files; default: a fresh local report plus all saved"
    )
    combine.add_argument("paths", nargs="*", type=Path)
    args = parser.parse_args()

    pricing = Pricing.load(SKILL_DIR / "assets" / "pricing.json")
    config = json.loads((SKILL_DIR / "assets" / "config.json").read_text())
    now = time.time()
    stamp = dt.datetime.fromtimestamp(now, zoneinfo.ZoneInfo(config["timezone"])).strftime("%Y%m%d-%H%M")

    if args.command == "combine" and args.paths:
        result = _combine(args.paths, stamp, args, pricing, config, now)
    else:
        local = build_local(pricing, now)
        result = write_report(local, f"{local.hosts[0].host}-{stamp}", args.reports_dir, pricing, config, now)
        if args.command == "combine":
            paths = sorted(p for p in args.reports_dir.glob("*.json") if not p.name.startswith("combined-"))
            result = _combine(paths, stamp, args, pricing, config, now)
    print(json.dumps(result, indent=1))


def _combine(paths: list[Path], stamp: str, args, pricing: Pricing, config: dict, now: float) -> dict:
    merged = merge(Dataset.load(p) for p in paths)
    result = write_report(merged, f"combined-{stamp}", args.reports_dir, pricing, config, now)
    result["inputs"] = [str(p) for p in paths]
    return result


if __name__ == "__main__":
    main()

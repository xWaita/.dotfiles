---
name: token-breakdown
description: Report how much Claude subscription usage this machine consumed and how much each limit window allows — plan and hostname, 5-hour and weekly allocations (per model by regression on each 1% step), weekly totals with each week's extrapolated allocation, and a per-week model × token-type breakdown with API cost — then write insights, saving the report under ~/.claude/token-breakdown/reports/. `combine` merges reports copied from several machines into one corrected report. Manual only; run with /token-breakdown [combine [report.json …]].
argument-hint: "[combine [report.json …]]"
disable-model-invocation: true
allowed-tools: [Bash, Read, Edit]
---

# Token Breakdown

> Self-describing: fold future learnings into this file directly — never into Claude memory (memory does not transfer between machines). Keep it generic, concise, well-structured.

Arguments: $ARGUMENTS

Paths `scripts/` and `assets/` are relative to this skill's directory; pass them to Bash as absolute paths. Run the script with plain `python3`, not `python3 -I`: its sibling modules import from the script's directory, which `-I` drops from `sys.path`.

## Run

1. Run the command that matches the arguments:
   - No arguments: `python3 scripts/token_breakdown.py report`.
   - `combine`: `python3 scripts/token_breakdown.py combine [paths…]`. With no paths, it writes a fresh report for this host, then merges every `*.json` in `~/.claude/token-breakdown/reports/` except earlier `combined-*` files.
2. The script prints JSON with three fields: `report` (the markdown path), `data` (the JSON sidecar path) and `facts`. Read the report.
3. Replace the report's `<!-- insights -->` line with at most 6 bullets, each one sentence that carries its numbers. Draw them from `facts` and the tables, guided by § Insights.
4. Show the user the full report markdown, then both paths.

## Insights

Lead with whatever changes how much usage the plan gives, then with what drives cost. Say "no significant change" rather than over-reading a sample under 3 windows per group.

- **Allocation change**: the regression pools all days into one allocation, so change over time comes from the per-window estimates.
  - Weeks: compare `weekly_allocation_usd` (the Weekly totals Est. allocation column) across complete (non-partial) weeks.
  - 5-hour windows: only `five_hour_vs_latest_week`, which compares the latest week's estimates with earlier ones. Report a shift only when `p` < 0.05, with the change % and both n.
- **Per-model weights** (`regression`, per limit):
  - Until a limit's regression fits, its "all models" allocation is the median per-window estimate; say so.
  - `best` is the variant with the lowest leave-one-day-out RMSE. If `per model` beats `pooled (API ratios)`, the limit does not weigh models by API price ratios.
  - `weight_vs_api` [value, lo, hi] is relative to `weight_reference` (1.0): how much more of the limit one API-$ of the model uses than one API-$ of the reference. Report it and the model's `allocation_usd` only when the CI excludes 1.0. Otherwise say the API ratio holds, or "not identified yet" while the CI is wide.
  - `cache_read_weight` > 1 means cache reads count more toward the limit than API pricing implies; report it only when its CI excludes 1.0.
  - A large `increments_without_local_usage` means usage this report cannot see (other hosts, claude.ai) moved the %.
- **Caching**:
  - `cost_share_by_token_type` and `cache.write_share_of_cost` show how much of the cost cache writes take.
  - `cache.read_savings_usd` is what cache hits saved against uncached input.
  - `cache.tokens_1h_vs_5m` is [1h, 5m] write tokens; a 1h write costs 2× input against 1.25× for a 5m write.
- **Models**: shifts across `model_cost_share_by_week`. `scoped_limits` gives a model-scoped weekly cap's % and its own allocation estimate.
- **Schedule**: `unscheduled_5hr_windows` lists windows that did not start at a configured time, meaning a scheduled ping did not open the window. `outside_schedule.cost_share` is the share of cost spent outside every scheduled window.
- **Gaps**:
  - `windows_with_gaps` lists estimates missing a host's data.
  - `unpriced_models` names models missing from the price table. Add them to `assets/pricing.json` from the URL in its `source` field.

## Data and caveats

- **Utilization history**:
  - It comes from the logger in `~/.claude/statusline.sh`, which appends to `~/.claude/token-breakdown/snapshots.jsonl` whenever a window's % or reset time changes, plus Claude Code's cached current utilization in `~/.claude.json`.
  - A window with no snapshot shows usage but no allocation. A machine without the logger contributes usage only.
- **Account-wide %**:
  - Utilization % covers the whole account (other machines, claude.ai chat, cloud scheduled runs), but usage covers only the hosts in the report. Unlogged usage inflates Δpct, so every allocation, per-window and regression, is a lower bound until `combine` includes every host.
  - `combine` recomputes every window from the merged usage. Notes list any window a host's data does not cover; re-run the report on that host and copy its JSON again.
- **Precision**:
  - Statusline percentages are whole numbers, so a per-window estimate can be off by up to 0.5/pct (2.5% at 20%). Windows at or below `min_extrapolation_pct` get no estimate, because quantization dominates there.
  - The regression avoids this: the logger records when each level first appears, so a step between consecutive levels is almost exactly 1%, and every step counts, even in windows at or below the threshold. A fit needs 3 days and 10 steps per parameter.
- **History beyond transcripts**: transcripts are pruned after `cleanupPeriodDays` (default 30). Saved report JSONs keep older history, and `combine` lets a host's older reports fill in minutes its newer ones no longer have.
- **Model columns**: weekly tables show each family's highest-version model from `assets/pricing.json`, least capable (by output price) first, and only if used; every other model shares `other`. A new release needs only its price entry.
- **Configuration** (`assets/config.json`): timezone, the 5-hour schedule (the start times of the user's cloud pings), the schedule tolerance, and `min_extrapolation_pct`.

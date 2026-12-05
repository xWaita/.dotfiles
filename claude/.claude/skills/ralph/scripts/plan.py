#!/usr/bin/env python3
"""Print a ralph plan's schedule, or list its broken spec citations or its oversized tasks.

    plan.py schedule <plan dir>    JSON: per block its task counts, weight, wait and finish; the critical path
    plan.py citations <plan dir>   one line per broken citation; exit 1 when any is printed
    plan.py size <plan dir>        one line per unticked task over the word budget; exit 1 when any is printed

The formats read here are the ones references/layout.md defines.
"""

import argparse
import dataclasses
import itertools
import json
import re
import sys
from pathlib import Path

_FINISHED = frozenset({"done", "merged"})
# A block's review, merge and check run, in tasks (references/blocks.md § Cutting).
_BLOCK_OVERHEAD = 3
# The word budget of one top-level task (references/tasks.md § Tasks).
_TASK_WORDS = 250
_TASK = re.compile(r"^- \[([ xX])\] ")
_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")
_FENCE = re.compile(r"^\s*(```|~~~)")
_CITING = re.compile(r"^(?:Implements:|\s*-\s+Spec:)(.*)$")
_EDGE_NODE = re.compile(r"^[\w-]+$")


class PlanError(Exception):
    """A plan file that does not have the shape layout.md gives it."""


@dataclasses.dataclass(slots=True, frozen=True, kw_only=True)
class Block:
    name: str
    status: str
    tasks: int
    open: int
    depends_on: tuple[str, ...]

    @property
    def finished(self) -> bool:
        return self.status in _FINISHED

    @property
    def weight(self) -> int:
        return self.open + _BLOCK_OVERHEAD if self.open else 0


@dataclasses.dataclass(slots=True, frozen=True)
class Slot:
    wait: int
    finish: int


@dataclasses.dataclass(slots=True, frozen=True)
class Section:
    path: tuple[str, ...]
    body: str

    @property
    def names(self) -> list[str]:
        return [" > ".join(self.path[i:]) for i in range(len(self.path))]


def _section(lines: list[str], title: str) -> list[str]:
    heading = f"## {title}"
    if heading not in lines:
        raise PlanError(f"PROGRESS.md has no {heading} section")
    body = lines[lines.index(heading) + 1 :]
    end = next((i for i, line in enumerate(body) if line.startswith("## ")), len(body))
    return body[:end]


def _table(lines: list[str]) -> list[dict[str, str]]:
    rows = [[cell.strip() for cell in line.strip().strip("|").split("|")] for line in lines if line.startswith("|")]
    if not rows:
        raise PlanError("PROGRESS.md's ## Blocks section holds no table")
    return [dict(zip(rows[0], row, strict=False)) for row in rows[1:] if not set("".join(row)) <= set("-: ")]


def _edges(lines: list[str]) -> list[tuple[str, str]]:
    edges = []
    for line in lines:
        nodes = [node.strip() for node in line.split("-->")]
        if len(nodes) > 1 and all(_EDGE_NODE.match(node) for node in nodes):
            edges += itertools.pairwise(nodes)
    return edges


def _count_tasks(path: Path) -> tuple[int, int]:
    if not path.exists():
        return 0, 0
    ticks = [m[1] for line in path.read_text().splitlines() if (m := _TASK.match(line))]
    return len(ticks), ticks.count(" ")


def read_blocks(plan: Path) -> list[Block]:
    """Read the blocks of PROGRESS.md with their task counts and dependencies."""
    lines = (plan / "PROGRESS.md").read_text().splitlines()
    rows = _table(_section(lines, "Blocks"))
    names = {row["block"] for row in rows}
    edges = _edges(_section(lines, "Dependencies"))
    if unknown := {node for edge in edges for node in edge} - names:
        raise PlanError(f"the dependency diagram names blocks with no row in ## Blocks: {', '.join(sorted(unknown))}")
    blocks = []
    for row in rows:
        tasks, unticked = _count_tasks(plan / "blocks" / f"{row['block']}.md")
        blocks.append(
            Block(
                name=row["block"],
                status=row["status"],
                tasks=tasks,
                open=unticked,
                depends_on=tuple(a for a, b in edges if b == row["block"]),
            )
        )
    return blocks


def schedule(blocks: list[Block]) -> dict[str, Slot]:
    """Place each block after the heaviest chain it depends on, weighing a block by `Block.weight`."""
    by_name = {b.name: b for b in blocks}
    slots: dict[str, Slot] = {}
    visiting: list[str] = []

    def place(name: str) -> Slot:
        if name in slots:
            return slots[name]
        if name in visiting:
            raise PlanError(f"the dependency diagram has a cycle: {' --> '.join([*visiting, name])}")
        visiting.append(name)
        wait = max((place(dep).finish for dep in by_name[name].depends_on), default=0)
        visiting.pop()
        slots[name] = Slot(wait, wait + by_name[name].weight)
        return slots[name]

    for block in blocks:
        place(block.name)
    return slots


def critical_path(blocks: list[Block], slots: dict[str, Slot]) -> list[str]:
    """Return the heaviest chain of blocks, first to last."""
    by_name = {b.name: b for b in blocks}
    path = [max(blocks, key=lambda b: slots[b.name].finish).name]
    while deps := by_name[path[0]].depends_on:
        path.insert(0, max(deps, key=lambda dep: slots[dep].finish))
    return path


def read_sections(spec: Path) -> list[Section]:
    """Split the spec into one section per heading, each holding its subsections."""
    lines = spec.read_text().splitlines()
    headings: list[tuple[int, int, str]] = []
    fenced = False
    for i, line in enumerate(lines):
        if _FENCE.match(line):
            fenced = not fenced
        elif not fenced and (m := _HEADING.match(line)):
            headings.append((i, len(m[1]), m[2]))
    sections = []
    ancestors: list[tuple[int, str]] = []
    for n, (start, level, text) in enumerate(headings):
        ancestors = [(lv, t) for lv, t in ancestors if lv < level] + [(level, text)]
        end = next((i for i, lv, _ in headings[n + 1 :] if lv <= level), len(lines))
        sections.append(Section(tuple(t for _, t in ancestors), "\n".join(lines[start:end])))
    return sections


def _is_token(identifier: str, body: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(identifier)}(?!\w)", body) is not None


def _broken(citation: str, index: dict[str, list[Section]]) -> list[str]:
    """Check one `§heading: ids` item; `citation` is the text after its `§`."""
    matches = [
        name for name in index if citation.startswith(name) and not citation[len(name) : len(name) + 1].isalnum()
    ]
    if not matches:
        return [f"§{citation.split(';')[0].strip()}: no spec heading has this text"]
    name = max(matches, key=len)
    if len(index[name]) > 1:
        return [f"§{name}: {len(index[name])} spec headings have this text; qualify it as Parent > Child"]
    return [
        f"§{name}: `{identifier}` does not occur under that heading"
        for identifier in re.findall(r"`([^`]+)`", citation[len(name) :])
        if not _is_token(identifier, index[name][0].body)
    ]


def broken_citations(plan: Path) -> list[str]:
    """List, as `file:line: problem`, the citations of unfinished work that the spec no longer resolves."""
    index: dict[str, list[Section]] = {}
    for section in read_sections(plan / "SPEC.md"):
        for name in section.names:
            index.setdefault(name, []).append(section)
    problems = []
    for block in read_blocks(plan):
        path = plan / "blocks" / f"{block.name}.md"
        if block.finished or not path.exists():
            continue
        ticked = False
        for number, line in enumerate(path.read_text().splitlines(), start=1):
            if task := _TASK.match(line):
                ticked = task[1] != " "
            elif line.startswith("## "):
                ticked = False
            if ticked or not (citing := _CITING.match(line)):
                continue
            for citation in citing[1].split("§")[1:]:
                problems += [f"blocks/{path.name}:{number}: {problem}" for problem in _broken(citation, index)]
    return problems


def oversized_tasks(plan: Path) -> list[str]:
    """List, as `file:line: problem`, the unticked top-level tasks of unfinished blocks over the word budget."""
    problems = []
    for block in read_blocks(plan):
        path = plan / "blocks" / f"{block.name}.md"
        if block.finished or not path.exists():
            continue
        lines = path.read_text().splitlines()
        for start, line in enumerate(lines):
            if not (task := _TASK.match(line)) or task[1] != " ":
                continue
            end = next(
                (i for i in range(start + 1, len(lines)) if _TASK.match(lines[i]) or lines[i].startswith("#")),
                len(lines),
            )
            if (words := sum(len(line.split()) for line in lines[start:end])) > _TASK_WORDS:
                problems.append(f"blocks/{path.name}:{start + 1}: {words} words, over {_TASK_WORDS}")
    return problems


def _print_schedule(plan: Path) -> int:
    blocks = read_blocks(plan)
    slots = schedule(blocks)
    path = critical_path(blocks, slots) if blocks else []
    report = {
        "blocks": [
            {
                "name": b.name,
                "status": b.status,
                "tasks": b.tasks,
                "open": b.open,
                "weight": b.weight,
                "dependsOn": list(b.depends_on),
                "wait": slots[b.name].wait,
                "finish": slots[b.name].finish,
            }
            for b in blocks
        ],
        "criticalPath": path,
        "length": slots[path[-1]].finish if path else 0,
    }
    print(json.dumps(report, indent=2))
    return 0


def _print_problems(problems: list[str]) -> int:
    print("\n".join(problems), end="\n" if problems else "")
    return 1 if problems else 0


def _print_citations(plan: Path) -> int:
    return _print_problems(broken_citations(plan))


def _print_size(plan: Path) -> int:
    return _print_problems(oversized_tasks(plan))


def main() -> int:
    """Run the subcommand named on the command line and return its exit status."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = {
        "schedule": _print_schedule,
        "citations": _print_citations,
        "size": _print_size,
    }
    parser.add_argument("command", choices=list(commands))
    parser.add_argument("plan", type=Path, help="the plan directory, holding SPEC.md and PROGRESS.md")
    args = parser.parse_args()
    try:
        return commands[args.command](args.plan.expanduser())
    except (PlanError, FileNotFoundError) as e:
        print(f"plan.py: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())

"""Parse Claude Code transcripts into API-priced per-second usage buckets."""

import dataclasses
import datetime as dt
import enum
import json
import re
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Self

SYNTHETIC_MODEL = "<synthetic>"
_MODEL_SUFFIX = re.compile(r"(-\d{8})?(\[[^\]]*\])?$")
_FAMILY_VERSION = re.compile(r"claude-([a-z]+)-(\d+)(?:-(\d+))?")


class TokenType(enum.StrEnum):
    INPUT = "input"
    CACHE_WRITE_5M = "cache_write_5m"
    CACHE_WRITE_1H = "cache_write_1h"
    CACHE_READ = "cache_read"
    OUTPUT = "output"


@dataclasses.dataclass(slots=True, frozen=True)
class Rates:
    input: float
    output: float


@dataclasses.dataclass(slots=True, frozen=True)
class ModelPrice:
    standard: Rates
    cache_read_multiplier: float
    fast: Rates | None = None
    long_prompt: Rates | None = None
    long_prompt_threshold: int | None = None


@dataclasses.dataclass(slots=True, frozen=True)
class Pricing:
    models: dict[str, ModelPrice]
    reference_model: str
    cache_write_5m_multiplier: float
    cache_write_1h_multiplier: float
    us_geo_multiplier: float
    web_search_usd: float

    @classmethod
    def load(cls, path: Path) -> Self:
        raw = json.loads(path.read_text())
        models = {}
        for name, m in raw["models"].items():
            long_prompt = m.get("long_prompt")
            models[name] = ModelPrice(
                standard=Rates(m["input"], m["output"]),
                cache_read_multiplier=m["cache_read_multiplier"],
                fast=Rates(**m["fast"]) if "fast" in m else None,
                long_prompt=Rates(long_prompt["input"], long_prompt["output"]) if long_prompt else None,
                long_prompt_threshold=long_prompt["threshold"] if long_prompt else None,
            )
        return cls(
            models=models,
            reference_model=raw["reference_model"],
            cache_write_5m_multiplier=raw["cache_write_5m_multiplier"],
            cache_write_1h_multiplier=raw["cache_write_1h_multiplier"],
            us_geo_multiplier=raw["us_geo_multiplier"],
            web_search_usd=raw["web_search_usd"],
        )

    def lookup(self, model: str) -> ModelPrice | None:
        return self.models.get(normalize_model(model))

    def latest_models(self) -> list[str]:
        """Return each family's highest-version model, least capable (by output price) first."""
        latest: dict[str, tuple[tuple[int, int], str]] = {}
        for name in self.models:
            if m := _FAMILY_VERSION.fullmatch(name):
                version = (int(m[2]), int(m[3] or 0))
                if m[1] not in latest or version > latest[m[1]][0]:
                    latest[m[1]] = (version, name)
        return sorted((name for _, name in latest.values()), key=lambda n: self.models[n].standard.output)

    def reference_output_usd_per_token(self) -> float:
        return self.models[self.reference_model].standard.output / 1e6


@dataclasses.dataclass(slots=True)
class Request:
    message_id: str
    timestamp: dt.datetime
    model: str
    speed: str
    geo: str
    tokens: dict[TokenType, int]
    thinking: int
    web_searches: int

    def prompt_tokens(self) -> int:
        return sum(n for t, n in self.tokens.items() if t is not TokenType.OUTPUT)


@dataclasses.dataclass(slots=True)
class Bucket:
    """Usage of one host, second, model, speed and inference geo."""

    host: str
    second: int  # epoch seconds
    model: str
    speed: str
    geo: str
    priced: bool
    requests: int = 0
    thinking: int = 0
    web_searches: int = 0
    web_search_cost: float = 0.0
    tokens: dict[TokenType, int] = dataclasses.field(default_factory=lambda: dict.fromkeys(TokenType, 0))
    cost: dict[TokenType, float] = dataclasses.field(default_factory=lambda: dict.fromkeys(TokenType, 0.0))

    def key(self) -> tuple[str, int, str, str, str]:
        return (self.host, self.second, self.model, self.speed, self.geo)

    def total_tokens(self) -> int:
        return sum(self.tokens.values())

    def total_cost(self) -> float:
        return sum(self.cost.values()) + self.web_search_cost

    def to_row(self) -> list:
        return [
            self.host, self.second, self.model, self.speed, self.geo, self.priced,
            self.requests, self.thinking, self.web_searches, self.web_search_cost,
            *(self.tokens[t] for t in TokenType), *(self.cost[t] for t in TokenType),
        ]  # fmt: skip

    @classmethod
    def from_row(cls, row: list) -> Self:
        n = len(TokenType)
        head, tokens, costs = row[:10], row[10 : 10 + n], row[10 + n : 10 + 2 * n]
        return cls(
            *head,
            tokens=dict(zip(TokenType, tokens, strict=True)),
            cost=dict(zip(TokenType, costs, strict=True)),
        )


BUCKET_FIELDS = [
    "host", "second", "model", "speed", "geo", "priced",
    "requests", "thinking", "web_searches", "web_search_cost",
    *(f"tokens.{t}" for t in TokenType), *(f"cost.{t}" for t in TokenType),
]  # fmt: skip


def normalize_model(model: str) -> str:
    return _MODEL_SUFFIX.sub("", model)


def _request_from_line(entry: dict) -> Request | None:
    message = entry.get("message")
    if not isinstance(message, dict) or not isinstance(usage := message.get("usage"), dict):
        return None
    if not (message_id := message.get("id")) or message.get("model") in (None, SYNTHETIC_MODEL):
        return None
    creation = usage.get("cache_creation") or {}
    written = usage.get("cache_creation_input_tokens") or 0
    write_1h = creation.get("ephemeral_1h_input_tokens") or 0
    write_5m = creation.get("ephemeral_5m_input_tokens", written - write_1h) or 0
    return Request(
        message_id=message_id,
        timestamp=dt.datetime.fromisoformat(entry["timestamp"]),
        model=message["model"],
        speed=usage.get("speed") or "standard",
        geo=usage.get("inference_geo") or "global",
        tokens={
            TokenType.INPUT: usage.get("input_tokens") or 0,
            TokenType.CACHE_WRITE_5M: write_5m,
            TokenType.CACHE_WRITE_1H: write_1h,
            TokenType.CACHE_READ: usage.get("cache_read_input_tokens") or 0,
            TokenType.OUTPUT: usage.get("output_tokens") or 0,
        },
        thinking=(usage.get("output_tokens_details") or {}).get("thinking_tokens") or 0,
        web_searches=(usage.get("server_tool_use") or {}).get("web_search_requests") or 0,
    )


def read_requests(lines: Iterable[str]) -> Iterator[Request]:
    """Yield one request per message id, from its last line: streaming repeats a message's lines."""
    latest: dict[str, Request] = {}
    for line in lines:
        if '"usage"' not in line:
            continue
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            continue
        if request := _request_from_line(entry):
            latest[request.message_id] = request
    yield from latest.values()


def transcript_lines(projects_dir: Path) -> Iterator[str]:
    for path in sorted(projects_dir.rglob("*.jsonl")):
        with path.open(errors="replace") as f:
            yield from f


def price(request: Request, pricing: Pricing) -> dict[TokenType, float] | None:
    """Return the API cost of each token type in USD, or None for a model missing from the price table."""
    if (model := pricing.lookup(request.model)) is None:
        return None
    rates = model.standard
    if request.speed == "fast" and model.fast:
        rates = model.fast
    elif model.long_prompt and request.prompt_tokens() > model.long_prompt_threshold:
        rates = model.long_prompt
    multiplier = {
        TokenType.INPUT: rates.input,
        TokenType.CACHE_WRITE_5M: rates.input * pricing.cache_write_5m_multiplier,
        TokenType.CACHE_WRITE_1H: rates.input * pricing.cache_write_1h_multiplier,
        TokenType.CACHE_READ: rates.input * model.cache_read_multiplier,
        TokenType.OUTPUT: rates.output,
    }
    geo = pricing.us_geo_multiplier if request.geo == "us" else 1.0
    return {t: request.tokens[t] * multiplier[t] * geo / 1e6 for t in TokenType}


def bucketize(requests: Iterable[Request], pricing: Pricing, host: str) -> list[Bucket]:
    buckets: dict[tuple, Bucket] = {}
    for r in requests:
        cost = price(r, pricing)
        second = int(r.timestamp.timestamp())
        bucket = Bucket(host, second, normalize_model(r.model), r.speed, r.geo, priced=cost is not None)
        bucket = buckets.setdefault(bucket.key(), bucket)
        bucket.requests += 1
        bucket.thinking += r.thinking
        bucket.web_searches += r.web_searches
        bucket.web_search_cost += r.web_searches * pricing.web_search_usd
        for t in TokenType:
            bucket.tokens[t] += r.tokens[t]
            bucket.cost[t] += cost[t] if cost else 0.0
    return sorted(buckets.values(), key=Bucket.key)

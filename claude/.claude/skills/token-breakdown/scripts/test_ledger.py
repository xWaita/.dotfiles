import json
from pathlib import Path

import pytest

from ledger import Pricing, TokenType, bucketize, price, read_requests

PRICING = Pricing.load(Path(__file__).parent.parent / "assets" / "pricing.json")


def _line(msg_id: str, model: str = "claude-opus-5-5", ts: str = "2026-12-01T00:00:30Z", **usage) -> str:
    base = {
        "input_tokens": 0,
        "output_tokens": 0,
        "cache_read_input_tokens": 0,
        "cache_creation_input_tokens": 0,
    }
    return json.dumps({"timestamp": ts, "message": {"id": msg_id, "model": model, "usage": base | usage}})


def test_streaming_lines_count_once_using_the_last():
    lines = [
        _line("a", output_tokens=10),
        _line("a", output_tokens=99),
        _line("b", output_tokens=5),
        _line("c", model="<synthetic>", output_tokens=7),
        "not json",
    ]
    requests = {r.message_id: r for r in read_requests(lines)}
    assert set(requests) == {"a", "b"}
    assert requests["a"].tokens[TokenType.OUTPUT] == 99


@pytest.mark.parametrize(
    ("line", "expected_usd"),
    [
        pytest.param(
            _line("a", input_tokens=1_000_000, output_tokens=1_000_000, cache_read_input_tokens=1_000_000,
                  cache_creation_input_tokens=2_000_000,
                  cache_creation={"ephemeral_5m_input_tokens": 1_000_000,
                                  "ephemeral_1h_input_tokens": 1_000_000}),
            4 + 20 + 0.2 + 5 + 8,
            id="opus-5.5-all-types",
        ),
        pytest.param(
            _line("a", input_tokens=1_000_000, output_tokens=1_000_000, speed="fast"), 8 + 40, id="fast-mode"
        ),
        pytest.param(
            _line("a", input_tokens=1_000_000, inference_geo="us"), 4 * 1.1, id="us-geo"
        ),
        pytest.param(
            _line("a", model="claude-haiku-5-5", input_tokens=200_000, output_tokens=1_000_000),
            0.5 * 0.2 + 2.5,
            id="haiku-long-prompt-tier",
        ),
        pytest.param(
            _line("a", cache_creation_input_tokens=1_000_000), 5.0, id="cache-write-without-breakdown-is-5m"
        ),
    ],
)  # fmt: skip
def test_price_matches_api_list_prices(line, expected_usd):
    (request,) = read_requests([line])
    assert sum(price(request, PRICING).values()) == pytest.approx(expected_usd)


def test_unknown_model_keeps_tokens_but_is_unpriced():
    (bucket,) = bucketize(read_requests([_line("a", model="claude-new-9", output_tokens=10)]), PRICING, "h")
    assert not bucket.priced
    assert bucket.tokens[TokenType.OUTPUT] == 10
    assert bucket.total_cost() == 0

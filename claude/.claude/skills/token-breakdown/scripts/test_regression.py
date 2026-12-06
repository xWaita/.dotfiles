import random

import pytest

from regression import OTHER, Increment, Variant, fit

MODELS = ["claude-opus-5-5", "claude-fable-5-2"]


def _increments(fable_weight: float) -> list[Increment]:
    rng = random.Random(1)
    steps = []
    for day in range(6):
        for _ in range(20):
            opus, fable = rng.uniform(0, 2), rng.uniform(0, 2)
            dpct = 0.5 * (opus + fable_weight * fable) + rng.gauss(0, 0.01)
            cost = {"claude-opus-5-5": opus, "claude-fable-5-2": fable, "claude-fable-5-1": 0.01}
            steps.append(Increment(f"d{day}", dpct, cost, {m: 0.3 * c for m, c in cost.items()}))
    return steps


def test_per_model_fit_recovers_weights_that_api_ratios_miss():
    r = fit(_increments(fable_weight=2.0), MODELS, "claude-opus-5-5")
    assert r.groups == [*MODELS, OTHER]
    assert r.allocation("claude-opus-5-5").value == pytest.approx(200, rel=0.05)
    assert r.allocation("claude-fable-5-2").value == pytest.approx(100, rel=0.05)
    fable_weight = r.weight_vs_api["claude-fable-5-2"]
    assert fable_weight.value == pytest.approx(2.0, rel=0.05)
    assert fable_weight.lo > 1.0
    assert r.weight_vs_api["claude-opus-5-5"].value == 1.0
    assert r.best() is not Variant.POOLED
    assert r.rmse[Variant.POOLED] > 5 * r.rmse[Variant.PER_MODEL]


def test_too_few_days_fits_nothing():
    r = fit([s for s in _increments(1.0) if s.day in ("d0", "d1")], MODELS, "claude-opus-5-5")
    assert r.theta == {}
    assert r.allocation() is None

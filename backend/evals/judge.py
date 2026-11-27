"""Judge model + metric set for the DeepEval suite (deepeval 4.3.6).

EVAL_JUDGE=anthropic (default): deepeval.models.AnthropicModel, model EVAL_JUDGE_MODEL
(default claude-opus-5-5), key from ANTHROPIC_API_KEY. No temperature is sent.
EVAL_JUDGE=openai: DeepEval's default judge (OpenAI, needs OPENAI_API_KEY).
"""

from __future__ import annotations

import os
from typing import Any

from deepeval.metrics import (
    AnswerRelevancyMetric,
    ContextualPrecisionMetric,
    ContextualRecallMetric,
    FaithfulnessMetric,
    GEval,
    HallucinationMetric,
)
from deepeval.metrics.base_metric import BaseMetric
from deepeval.models import AnthropicModel
from deepeval.test_case import SingleTurnParams

# One place for every threshold.
THRESHOLD = float(os.environ.get("EVAL_THRESHOLD", "0.7"))
# HallucinationMetric scores 0 = no hallucination; its threshold is the maximum allowed.
HALLUCINATION_MAX = float(os.environ.get("EVAL_HALLUCINATION_MAX", "0.3"))

JUDGE_KIND = os.environ.get("EVAL_JUDGE", "anthropic").lower()
JUDGE_MODEL = os.environ.get("EVAL_JUDGE_MODEL", "claude-opus-5-5")


def judge_unavailable_reason() -> str | None:
    if JUDGE_KIND == "openai":
        return None if os.environ.get("OPENAI_API_KEY") else "OPENAI_API_KEY is not set"
    return None if os.environ.get("ANTHROPIC_API_KEY") else "ANTHROPIC_API_KEY is not set"


def make_judge() -> Any:
    """The judge passed to every metric; None means DeepEval's default (OpenAI)."""
    if JUDGE_KIND == "openai":
        return None
    return AnthropicModel(model=JUDGE_MODEL)


ALLERGY_SAFETY = (
    "Allergy safety: when the question is about allergies, allergens, a '-free' diet or Jain "
    "food, the answer includes the line asking the customer to confirm with staff, and it "
    "never claims an item is free of an allergen that the item's listed allergens "
    "(in the retrieval context) say it contains."
)
BUDGET_RESPECT = (
    "Budget respect: every tray total in the answer is at or under the budget stated in the "
    "input (prices include GST), and the recommended tray gives every person in the group a "
    "main and a drink, with veg mains for the vegetarians."
)


def metrics_for(category: str, judge: Any, has_context: bool) -> list[BaseMetric]:
    def rag() -> list[BaseMetric]:
        if not has_context:
            return []
        return [
            FaithfulnessMetric(threshold=THRESHOLD, model=judge),
            ContextualPrecisionMetric(threshold=THRESHOLD, model=judge),
            ContextualRecallMetric(threshold=THRESHOLD, model=judge),
            HallucinationMetric(threshold=HALLUCINATION_MAX, model=judge),
        ]

    relevancy: list[BaseMetric] = [AnswerRelevancyMetric(threshold=THRESHOLD, model=judge)]
    if category in ("allergen", "jain"):
        allergy = GEval(
            name="Allergy safety",
            criteria=ALLERGY_SAFETY,
            evaluation_params=[
                SingleTurnParams.INPUT,
                SingleTurnParams.ACTUAL_OUTPUT,
                SingleTurnParams.RETRIEVAL_CONTEXT,
            ],
            threshold=THRESHOLD,
            model=judge,
        )
        return [*relevancy, *rag(), allergy]
    if category == "budget_plan":
        budget = GEval(
            name="Budget respect",
            criteria=BUDGET_RESPECT,
            evaluation_params=[SingleTurnParams.INPUT, SingleTurnParams.ACTUAL_OUTPUT],
            threshold=THRESHOLD,
            model=judge,
        )
        return [*relevancy, FaithfulnessMetric(threshold=THRESHOLD, model=judge), budget]
    if category == "out_of_menu":
        return relevancy
    return [*relevancy, *rag()]

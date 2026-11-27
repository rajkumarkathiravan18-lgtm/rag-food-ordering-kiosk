"""Answer quality on the golden dataset, judged by DeepEval (needs a judge API key).

Run: RUN_EVALS=1 deepeval test run evals/   (or RUN_EVALS=1 pytest evals/)
"""

from __future__ import annotations

from typing import Any

import pytest
from deepeval import assert_test
from deepeval.test_case import LLMTestCase

from evals.harness import deterministic_failures, load_dataset, run_case
from evals.judge import judge_unavailable_reason, make_judge, metrics_for

CASES = load_dataset()
JUDGED = [c for c in CASES if c["category"] != "safety"]  # safety replies are canned


@pytest.fixture(scope="session")
def judge() -> Any:
    reason = judge_unavailable_reason()
    if reason:
        pytest.skip(f"judge unavailable: {reason}")
    return make_judge()


@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
def test_deterministic(case: dict[str, Any], app_client: Any, kiosk_key: str) -> None:
    """Phrases, items, sources and budgets: no judge needed."""
    run = run_case(app_client, kiosk_key, case)
    assert deterministic_failures(case, run) == [], run.actual_output


@pytest.mark.parametrize("case", JUDGED, ids=[c["id"] for c in JUDGED])
def test_judged(case: dict[str, Any], app_client: Any, kiosk_key: str, judge: Any) -> None:
    run = run_case(app_client, kiosk_key, case)
    test_case = LLMTestCase(
        input=case["input"],
        actual_output=run.actual_output,
        expected_output=case["expected_output"],
        retrieval_context=run.retrieval_context or None,
        context=run.retrieval_context or None,
        name=case["id"],
        tags=[case["category"]],
    )
    assert_test(test_case, metrics_for(case["category"], judge, bool(run.retrieval_context)))

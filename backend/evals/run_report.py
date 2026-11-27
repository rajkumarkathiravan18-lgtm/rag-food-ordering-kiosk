"""Run the golden dataset through the real pipeline and write evals/report.md.

    RUN_EVALS=1 python -m evals.run_report            # deterministic checks per category
    RUN_EVALS=1 python -m evals.run_report --judge    # also DeepEval metric scores (needs a key)

Uses the eval database (TEST_DATABASE_URL); it is recreated and seeded first.
"""

from __future__ import annotations

import argparse
import logging
import sys
import tempfile
from collections import defaultdict
from pathlib import Path
from typing import Any

from evals.harness import configure_environment

logger = logging.getLogger("evals.report")
REPORT = Path(__file__).with_name("report.md")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--judge", action="store_true", help="also run DeepEval metrics")
    args = parser.parse_args(argv)
    configure_environment()

    from fastapi.testclient import TestClient

    from app.main import app
    from evals.harness import deterministic_failures, load_dataset, prepare_database, run_case

    with tempfile.TemporaryDirectory() as tmp:
        key = prepare_database(Path(tmp) / "key")
    cases = load_dataset()
    rows: list[dict[str, Any]] = []
    judged: dict[str, list[float]] = defaultdict(list)
    with TestClient(app) as client:
        for case in cases:
            run = run_case(client, key, case)
            problems = deterministic_failures(case, run)
            row = {
                "id": case["id"],
                "category": case["category"],
                "ok": not problems,
                "problems": problems,
                "answer": run.actual_output,
            }
            if args.judge and case["category"] != "safety":
                row["scores"] = _judge(case, run)
                for name, score in row["scores"].items():
                    judged[f"{case['category']} · {name}"].append(score)
            rows.append(row)

    by_cat: dict[str, list[bool]] = defaultdict(list)
    for row in rows:
        by_cat[row["category"]].append(row["ok"])
    lines = ["# Eval report", "", "| Category | Deterministic pass rate |", "|---|---|"]
    lines += [
        f"| {cat} | {sum(v)}/{len(v)} ({100 * sum(v) / len(v):.0f}%) |"
        for cat, v in sorted(by_cat.items())
    ]
    if judged:
        lines += ["", "| Category · metric | Mean score |", "|---|---|"]
        lines += [f"| {k} | {sum(v) / len(v):.2f} |" for k, v in sorted(judged.items())]
    lines += ["", "## Cases", ""]
    for row in rows:
        mark = "PASS" if row["ok"] else "FAIL"
        lines.append(f"- **{mark}** `{row['id']}`: {row['answer'][:200]}")
        lines += [f"  - {p}" for p in row["problems"]]
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    logger.info("Wrote %s", REPORT)
    return 0 if all(r["ok"] for r in rows) else 1


def _judge(case: dict[str, Any], run: Any) -> dict[str, float]:
    from deepeval.test_case import LLMTestCase

    from evals.judge import make_judge, metrics_for

    test_case = LLMTestCase(
        input=case["input"],
        actual_output=run.actual_output,
        expected_output=case["expected_output"],
        retrieval_context=run.retrieval_context or None,
        context=run.retrieval_context or None,
    )
    scores: dict[str, float] = {}
    for metric in metrics_for(case["category"], make_judge(), bool(run.retrieval_context)):
        metric.measure(test_case)
        scores[metric.__name__] = float(metric.score or 0.0)
    return scores


if __name__ == "__main__":  # pragma: no cover
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    sys.exit(main())

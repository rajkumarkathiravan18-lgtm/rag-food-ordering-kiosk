"""Guardrails: the layer every AI answer passes through.

    input guards → retrieval → Jev → LLM → output guards

* ``input_guards.check_input`` runs first on raw diner text (search, assistant preview,
  planner text): normalise, redact PII, block prompt-injection patterns, stop abuse.
  Only the redacted text is used afterwards, including in the database logs.
* ``output_guards.check_output`` runs last on the answer: sanitise, verify prices,
  allergen claims and item names against what the generator was given (falling back
  to the rules answer), and add the allergy safety line exactly once.

Everything is deterministic and offline; no external guardrail service is used.
"""

from app.guardrails.input_guards import (
    ABUSIVE_REPLY,
    BLOCKED_REPLY,
    PLAN_MAX_CHARS,
    SEARCH_MAX_CHARS,
    InputCheck,
    check_input,
)
from app.guardrails.output_guards import (
    SAFETY_LINE,
    OutputCheck,
    OutputContext,
    check_output,
    ensure_safety_line,
)

INPUT_BLOCK_FLAGS = frozenset({"injection_pattern", "abusive"})
OUTPUT_FLAGS = frozenset(
    {"ungrounded_price", "false_allergen_claim", "ungrounded_item", "output_sanitised"}
)

__all__ = [
    "ABUSIVE_REPLY",
    "BLOCKED_REPLY",
    "INPUT_BLOCK_FLAGS",
    "OUTPUT_FLAGS",
    "PLAN_MAX_CHARS",
    "SAFETY_LINE",
    "SEARCH_MAX_CHARS",
    "InputCheck",
    "OutputCheck",
    "OutputContext",
    "check_input",
    "check_output",
    "ensure_safety_line",
]

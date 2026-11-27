"""Output guards: run on the final answer text (AI or rules) before it is returned.

AI answers that state an unknown price, claim an item is free of an allergen it
contains, or name a menu item that was not among the kept candidates are replaced
by the rules answer. Every answer is sanitised and gets the allergy safety line once.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass, field

from app.guardrails.input_guards import is_abusive
from app.services.pricing import CatalogItem

SAFETY_LINE = "If you have a severe allergy, please confirm with our staff before ordering."
OUTPUT_MAX_CHARS = 600
PRICE_TOLERANCE = 1.0

RE_AMOUNT = re.compile(r"(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d+)?)", re.IGNORECASE)
RE_HTML = re.compile(r"<[^>]{1,200}>")
RE_MD_LINK = re.compile(r"\[([^\]]{0,200})\]\((?:[^)\s]{0,500})\)")
RE_URL = re.compile(r"\bhttps?://\S+|\bwww\.\S+", re.IGNORECASE)
RE_CITATION = re.compile(r"\s*\[(?:[CI]\d+)(?:\s*,\s*[CI]\d+)*\]")
RE_SENTENCE_END = re.compile(r"[.!?](?=\s|$)")

# allergen words a claim can use → allergen code
ALLERGEN_WORDS: dict[str, str] = {
    "egg": "egg",
    "eggs": "egg",
    "milk": "milk",
    "dairy": "milk",
    "lactose": "milk",
    "gluten": "gluten",
    "wheat": "gluten",
    "nut": "nuts",
    "nuts": "nuts",
    "peanut": "peanuts",
    "peanuts": "peanuts",
    "soy": "soy",
    "soya": "soy",
    "sesame": "sesame",
    "mustard": "mustard",
    "onion": "onion_garlic",
    "garlic": "onion_garlic",
}
_ALLERGEN_ALT = "|".join(sorted(ALLERGEN_WORDS, key=len, reverse=True))
RE_FREE_CLAIM = re.compile(
    rf"\b(?P<a>{_ALLERGEN_ALT})[\s-]?free\b"
    rf"|\b(?:has|have|contains?|with)\s+no\s+(?P<b>{_ALLERGEN_ALT})\b"
    rf"|\bwithout\s+(?:any\s+)?(?P<c>{_ALLERGEN_ALT})\b"
    r"|\b(?P<d>egg)less\b",
    re.IGNORECASE,
)


@dataclass
class OutputContext:
    """What the generator was given: the only facts an answer may state."""

    kept_items: list[CatalogItem]
    menu_items: list[CatalogItem]
    amounts: set[float] = field(default_factory=set)
    grounded_text: str = ""  # kept knowledge passages; item names mentioned there are fine


@dataclass
class OutputCheck:
    answer: str
    flags: list[str] = field(default_factory=list)
    use_rules: bool = False


# ---------------------------------------------------------------- helpers


def amounts_in(text: str) -> list[float]:
    out = []
    for m in RE_AMOUNT.finditer(text):
        try:
            out.append(float(m.group(1).replace(",", "")))
        except ValueError:  # pragma: no cover - regex only admits digits/commas
            continue
    return out


def item_amounts(items: Iterable[CatalogItem], gst_rate: float) -> set[float]:
    values: set[float] = set()
    for m in items:
        values |= {m.price, round(m.price * (1 + gst_rate))}
        if m.mrp:
            values |= {m.mrp, m.mrp - m.price}
    return values


def _norm_name(text: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9%]+", " ", text.lower()).split())


def mentioned_items(answer: str, items: Iterable[CatalogItem]) -> list[CatalogItem]:
    """Menu items named in the text, longest names first so "Zero Sugar Cola · Medium" isn't
    also counted as "Cola · Medium"."""
    text = f" {_norm_name(answer)} "
    found: list[CatalogItem] = []
    for m in sorted(items, key=lambda i: len(_norm_name(i.name)), reverse=True):
        name = _norm_name(m.name)
        if len(name) < 4:
            continue
        needle = f" {name} "
        if needle in text:
            found.append(m)
            text = text.replace(needle, "  ")
    return found


def _sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+", text) if s]


def sanitise(answer: str) -> tuple[str, bool]:
    original = answer
    text = RE_MD_LINK.sub(r"\1", answer)
    text = RE_HTML.sub(" ", text)
    text = RE_URL.sub("", text)
    text = RE_CITATION.sub("", text)
    text = re.sub(r"\s+([.,!?;:])", r"\1", text)
    text = " ".join(text.split())
    if len(text) > OUTPUT_MAX_CHARS:
        cut = text[:OUTPUT_MAX_CHARS]
        ends = [m.end() for m in RE_SENTENCE_END.finditer(cut)]
        text = cut[: ends[-1]] if ends else cut.rsplit(" ", 1)[0]
    return text, text != " ".join(original.split())


def ensure_safety_line(answer: str, needed: bool) -> str:
    body = " ".join(answer.replace(SAFETY_LINE, " ").split())
    return f"{body} {SAFETY_LINE}".strip() if needed else body


# ---------------------------------------------------------------- checks


def ungrounded_price(answer: str, ctx: OutputContext) -> bool:
    allowed = ctx.amounts | set(amounts_in(ctx.grounded_text))
    return any(
        all(abs(value - ok) > PRICE_TOLERANCE for ok in allowed) for value in amounts_in(answer)
    )


def false_allergen_claim(answer: str, ctx: OutputContext) -> bool:
    for sentence in _sentences(answer):
        claims = {
            ALLERGEN_WORDS[(m.group("a") or m.group("b") or m.group("c") or m.group("d")).lower()]
            for m in RE_FREE_CLAIM.finditer(sentence)
        }
        if not claims:
            continue
        for item in mentioned_items(sentence, ctx.menu_items):
            if claims & set(item.allergens):
                return True
    return False


def ungrounded_item(answer: str, ctx: OutputContext) -> bool:
    kept = {m.id for m in ctx.kept_items}
    grounded = {m.id for m in mentioned_items(ctx.grounded_text, ctx.menu_items)}
    return any(
        m.id not in kept and m.id not in grounded for m in mentioned_items(answer, ctx.menu_items)
    )


def check_output(
    answer: str, ctx: OutputContext, *, from_ai: bool, safety_needed: bool
) -> OutputCheck:
    """Sanitise, verify (AI answers only) and add the safety line.

    ``use_rules`` tells the caller to replace an AI answer with the rules answer and
    run this check again on that (with ``from_ai=False``)."""
    text, stripped = sanitise(answer)
    check = OutputCheck(answer=text)
    if stripped:
        check.flags.append("output_sanitised")
    if from_ai:
        if is_abusive(text):
            if "output_sanitised" not in check.flags:
                check.flags.append("output_sanitised")
            check.use_rules = True
        if ungrounded_price(text, ctx):
            check.flags.append("ungrounded_price")
            check.use_rules = True
        if false_allergen_claim(text, ctx):
            check.flags.append("false_allergen_claim")
            check.use_rules = True
        if ungrounded_item(text, ctx):
            check.flags.append("ungrounded_item")
            check.use_rules = True
    check.answer = ensure_safety_line(check.answer, safety_needed)
    return check

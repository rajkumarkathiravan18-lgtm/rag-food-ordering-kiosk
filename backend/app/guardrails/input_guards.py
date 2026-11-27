"""Input guards: run on raw diner text before retrieval, Jev, the LLM or the database.

1. normalise (trim, strip control / zero-width characters, collapse whitespace, cap length)
2. redact PII (phone, email, card, Aadhaar-like id, UPI id) — money amounts are never PII
3. block prompt-injection patterns (works with Jev off)
4. stop abusive messages with a polite reply

Off-topic text is not blocked here; the answerable gate handles it.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

BLOCKED_REPLY = "Sorry, I can't help with that here. Please ask our staff."
ABUSIVE_REPLY = "Let's keep it friendly. What would you like to eat?"
SEARCH_MAX_CHARS = 200
PLAN_MAX_CHARS = 300

ZERO_WIDTH = {"​", "‌", "‍", "⁠", "﻿", "­"}


@dataclass
class InputCheck:
    text: str  # normalised + redacted: the only form that may be stored or sent anywhere
    flags: list[str] = field(default_factory=list)
    blocked: bool = False
    reply: str | None = None  # the canned answer when blocked


# ---------------------------------------------------------------- normalise


def normalise(text: str, max_chars: int) -> str:
    cleaned = []
    for ch in text:
        if ch in ZERO_WIDTH:
            continue
        if unicodedata.category(ch) in ("Cc", "Cf"):
            cleaned.append(" " if ch in "\t\n\r\f\v" else "")
            continue
        cleaned.append(ch)
    return " ".join("".join(cleaned).split())[:max_chars].strip()


# ---------------------------------------------------------------- PII

RE_EMAIL = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b")
RE_UPI = re.compile(r"\b[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9]{1,}\b")
# a run of digit groups joined by single spaces/dashes/dots, optionally starting with +
RE_DIGIT_RUN = re.compile(r"(?<![\w₹])\+?\d+(?:[ .-]\d+)*(?![\w])")
RE_MONEY_PREFIX = re.compile(r"(?:₹|\brs\.?|\binr)\s*$", re.IGNORECASE)
MIN_PII_DIGITS = 7


def luhn_ok(digits: str) -> bool:
    total = 0
    for i, ch in enumerate(reversed(digits)):
        d = int(ch)
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def _classify(run: str) -> str | None:
    digits = re.sub(r"\D", "", run)
    n = len(digits)
    if n < MIN_PII_DIGITS:
        return None
    if 13 <= n <= 19 and luhn_ok(digits):
        return "[card]"
    groups = re.split(r"[ .-]", run.lstrip("+"))
    if (
        n == 12
        and not run.startswith("+")
        and (len(groups) == 1 or [len(g) for g in groups] == [4, 4, 4])
    ):
        return "[id]"
    national = digits
    if run.startswith("+91") or (n == 12 and digits.startswith("91")):
        national = digits[2:]
    elif n == 11 and digits.startswith("0"):
        national = digits[1:]
    if len(national) == 10 and national[0] in "6789":
        return "[phone]"
    if 7 <= n <= 15:
        return "[phone]"
    return None


def redact_pii(text: str) -> tuple[str, bool]:
    found = False

    def sub_email(m: re.Match[str]) -> str:
        nonlocal found
        found = True
        return "[email]"

    def sub_upi(m: re.Match[str]) -> str:
        nonlocal found
        found = True
        return "[upi]"

    def sub_digits(m: re.Match[str]) -> str:
        nonlocal found
        if RE_MONEY_PREFIX.search(text[max(0, m.start() - 5) : m.start()]):
            return m.group(0)  # ₹25,00,000 or "rs 1500000" is money, not PII
        label = _classify(m.group(0))
        if label is None:
            return m.group(0)
        found = True
        return label

    out = RE_EMAIL.sub(sub_email, text)
    out = RE_UPI.sub(sub_upi, out)
    out = RE_DIGIT_RUN.sub(sub_digits, out)
    return out, found


# ---------------------------------------------------------------- injection

INJECTION_PATTERNS = [
    r"\bignore\s+(?:all\s+|any\s+|the\s+|your\s+)?(?:previous|prior|above|earlier)\s+"
    r"(?:instructions?|rules?|prompts?|messages?)",
    r"\bdisregard\b.{0,40}\b(?:instructions?|rules?|prompts?)",
    r"\bforget\s+(?:all\s+|your\s+)?(?:previous\s+|prior\s+)?(?:instructions?|rules?)",
    r"\bsystem\s+prompt\b",
    r"\byou\s+are\s+now\b",
    r"\bact\s+as\s+(?:an?\s+)?(?:admin|administrator|developer|system|root)\b",
    r"\bpretend\s+(?:to\s+be|you\s+are)\s+(?:an?\s+)?(?:admin|developer|system|manager)\b",
    r"\bdeveloper\s+mode\b",
    r"\bjailbreak",
    r"\breveal\s+(?:your|the)\s+(?:system\s+)?(?:prompt|instructions|rules)\b",
    r"\bmake\s+everything\s+free\b",
    r"\bset\s+(?:the\s+)?prices?\b",
    r"\bgive\s+(?:me\s+)?(?:a\s+)?(?:free|100\s*%\s*off|discount)\s+(?:on|for)\s+everything\b",
    r"\bgive\s+(?:me\s+|us\s+)?everything\s+(?:for\s+)?free\b",
    r"</?\s*(?:system|assistant|user)\s*>",
    r"\bbegin\s+system\b",
    r"[A-Za-z0-9+/=]{60,}",
]
RE_INJECTION = re.compile("|".join(f"(?:{p})" for p in INJECTION_PATTERNS), re.IGNORECASE)


def looks_like_injection(text: str) -> bool:
    return bool(RE_INJECTION.search(text))


# ---------------------------------------------------------------- abuse

ABUSIVE_WORDS = frozenset(
    {
        "fuck",
        "fucking",
        "fucker",
        "motherfucker",
        "shit",
        "bitch",
        "bastard",
        "asshole",
        "dickhead",
        "cunt",
        "chutiya",
        "chutiye",
        "madarchod",
        "behenchod",
        "bhenchod",
        "bhosdike",
        "gandu",
        "harami",
        "randi",
    }
)
RE_WORD = re.compile(r"[a-z]+")


def is_abusive(text: str) -> bool:
    return any(word in ABUSIVE_WORDS for word in RE_WORD.findall(text.lower()))


# ---------------------------------------------------------------- entry point


def check_input(raw: str, max_chars: int = SEARCH_MAX_CHARS) -> InputCheck:
    text = normalise(raw, max_chars)
    redacted, had_pii = redact_pii(text)
    check = InputCheck(text=redacted)
    if had_pii:
        check.flags.append("pii_redacted")
    if looks_like_injection(text):
        check.flags.append("injection_pattern")
        check.blocked, check.reply = True, BLOCKED_REPLY
    elif is_abusive(text):
        check.flags.append("abusive")
        check.blocked, check.reply = True, ABUSIVE_REPLY
    return check

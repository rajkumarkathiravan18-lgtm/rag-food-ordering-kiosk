"""Split knowledge documents into retrieval chunks.

Paragraphs are split on blank lines and headings, packed to about TARGET characters with a
one-paragraph overlap, and never split mid-sentence unless a single sentence is longer
than MAX_CHARS.
"""

from __future__ import annotations

import re

TARGET_CHARS = 700
MAX_CHARS = 1200
SAMPLE_NOTICE = "Sample information for the demo store."

RE_HEADING = re.compile(r"^\s{0,3}(#{1,6}\s+.+|[A-Z][^.!?\n]{0,80}:)\s*$")
RE_SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[\"'(\[]?[A-Z0-9₹])")


def paragraphs(body: str) -> list[str]:
    """Blank-line separated blocks; a heading line always starts a new block."""
    text = body.replace("\r\n", "\n").replace("\r", "\n")
    blocks: list[str] = []
    current: list[str] = []
    for line in text.split("\n"):
        stripped = line.strip()
        if not stripped:
            if current:
                blocks.append(" ".join(current))
                current = []
            continue
        if RE_HEADING.match(line) and current:
            blocks.append(" ".join(current))
            current = []
        current.append(stripped.lstrip("#").strip() if stripped.startswith("#") else stripped)
    if current:
        blocks.append(" ".join(current))
    return [b for b in blocks if b]


def sentences(text: str) -> list[str]:
    return [s.strip() for s in RE_SENTENCE.split(text) if s.strip()]


def _hard_split(text: str, limit: int) -> list[str]:
    out: list[str] = []
    while len(text) > limit:
        cut = text.rfind(" ", 0, limit)
        cut = cut if cut > limit // 2 else limit
        out.append(text[:cut].strip())
        text = text[cut:].strip()
    if text:
        out.append(text)
    return out


def _split_long(paragraph: str) -> list[str]:
    """Break a paragraph longer than TARGET into sentence groups."""
    if len(paragraph) <= TARGET_CHARS:
        return [paragraph]
    parts: list[str] = []
    current = ""
    for sentence in sentences(paragraph):
        for piece in _hard_split(sentence, MAX_CHARS):
            if current and len(current) + 1 + len(piece) > TARGET_CHARS:
                parts.append(current)
                current = piece
            else:
                current = f"{current} {piece}".strip()
    if current:
        parts.append(current)
    return parts


def chunk_text(body: str) -> list[str]:
    units = [piece for p in paragraphs(body) for piece in _split_long(p)]
    chunks: list[str] = []
    current: list[str] = []

    def size(parts: list[str]) -> int:
        return len("\n\n".join(parts))

    for unit in units:
        if current and size([*current, unit]) > TARGET_CHARS:
            chunks.append("\n\n".join(current))
            # one-paragraph overlap, only when it still fits and isn't the whole chunk
            last = current[-1]
            overlap = len(current) > 1 and size([last, unit]) <= MAX_CHARS
            current = [last] if overlap else []
        current.append(unit)
    if current:
        chunks.append("\n\n".join(current))
    return [c[:MAX_CHARS] for c in chunks]


def embedding_text(title: str, chunk: str) -> str:
    """What we embed for a chunk: the document title, then the chunk."""
    return f"{title}\n{chunk}"

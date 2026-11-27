from app.services.chunker import (
    MAX_CHARS,
    TARGET_CHARS,
    chunk_text,
    embedding_text,
    paragraphs,
    sentences,
)


def test_paragraphs_split_on_blank_lines_and_headings():
    body = "Intro line one\nline two\n\n# Heading\nUnder heading\nHours:\nOpen daily"
    assert paragraphs(body) == [
        "Intro line one line two",
        "Heading Under heading",
        "Hours: Open daily",
    ]


def test_sentences():
    assert sentences("We open at 11:00. We close at 23:00! Ok? yes") == [
        "We open at 11:00.",
        "We close at 23:00!",
        "Ok? yes",
    ]


def test_short_document_single_chunk():
    assert chunk_text("Hello there.\n\nSecond para.") == ["Hello there.\n\nSecond para."]


def test_packing_and_one_paragraph_overlap():
    paras = [f"Paragraph {i}. " + "word " * 50 for i in range(6)]  # ~265 chars each
    chunks = chunk_text("\n\n".join(p.strip() for p in paras))
    assert len(chunks) >= 3
    assert all(len(c) <= MAX_CHARS for c in chunks)
    # each later chunk starts with the last paragraph of the previous chunk
    for prev, nxt in zip(chunks, chunks[1:]):
        assert nxt.split("\n\n")[0] == prev.split("\n\n")[-1]
    assert all(f"Paragraph {i}." in "".join(chunks) for i in range(6))


def test_long_paragraph_split_on_sentences():
    para = " ".join(f"Sentence number {i} is here with some words." for i in range(40))
    chunks = chunk_text(para)
    assert len(chunks) > 1
    assert all(c.endswith(".") for c in chunks)  # never mid-sentence
    assert all(len(c) <= TARGET_CHARS + 60 for c in chunks)


def test_giant_sentence_hard_split():
    chunks = chunk_text("x" * 3000)
    assert all(len(c) <= MAX_CHARS for c in chunks) and "".join(chunks) == "x" * 3000
    words = chunk_text(("word " * 600).strip())
    assert all(len(c) <= MAX_CHARS for c in words)


def test_embedding_text_prefixes_title():
    assert embedding_text("Allergen guide", "Nuts: none") == "Allergen guide\nNuts: none"

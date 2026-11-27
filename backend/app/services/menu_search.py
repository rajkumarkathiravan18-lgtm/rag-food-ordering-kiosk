"""Menu search (Module 8): query understanding, BM25 retrieval, filter relaxing and rule answers.

Pure Python, no external services. The AI layer (`ai_search`) only re-ranks and explains
the candidates produced here.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass, field

from app.schemas.search import SearchFilters
from app.services.planner import format_inr
from app.services.pricing import Catalog, CatalogItem

MAX_CANDIDATES = 8
MAX_RESULTS = 6
REASON_MAX = 90
LIGHT_KCAL = 450
LIGHT_WORD_KCAL = 400
FILLING_KCAL = 700
HIGH_PROTEIN_G = 25
MIN_PROTEIN_PREF = 20
RELAX_FACTOR = 1.25
SOFT_BONUS = 0.5
TAG_BONUS = 0.1
MIN_PRICE_AMOUNT = 30

WORD_NUMS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
}  # fmt: skip

# Hinglish / colloquial words mapped to the words item documents use.
SYNONYMS: dict[str, list[str]] = {
    "teekha": ["spicy"],
    "teekhi": ["spicy"],
    "masaledar": ["spicy"],
    "meetha": ["sweet", "dessert"],
    "meethi": ["sweet", "dessert"],
    "fizzy": ["cola", "soda"],
    "fizz": ["cola", "soda"],
    "soda": ["cola", "soda"],
    "cheesy": ["cheese"],
    "hungry": ["filling"],
    "starving": ["filling"],
    "chatpata": ["tangy", "spicy"],
    "chatpati": ["tangy", "spicy"],
    "thanda": ["cold", "drink"],
    "thandi": ["cold", "drink"],
    "chai": ["tea"],
    "murgh": ["chicken"],
    "icecream": ["ice", "cream", "soft", "serve"],
    "beverage": ["drink"],
    "snack": ["side"],
    "starter": ["side"],
    "treat": ["sweet"],
    "kid": ["mild"],
    "child": ["mild"],
}

STOPWORDS = {
    "a", "an", "the", "and", "or", "of", "for", "to", "with", "in", "on", "at", "is", "are",
    "it", "its", "me", "my", "i", "we", "us", "our", "you", "your", "please", "pls", "want",
    "need", "get", "give", "show", "have", "has", "any", "anything", "some", "something",
    "what", "whats", "which", "good", "nice", "best", "like", "would", "can", "could", "just",
    "only", "very", "really", "kuch", "koi", "hai", "chahiye", "under", "below", "less", "than",
    "within", "upto", "up", "max", "maximum", "around", "about", "rs", "inr", "rupee", "kcal",
    "cal", "calorie", "people", "person", "ppl", "pax", "friend", "guest", "not", "no",
    "non", "dont", "without", "each", "per", "one", "two", "three", "four", "five", "six",
    "seven", "eight", "nine", "ten", "today", "now", "also", "too", "bit", "little",
}  # fmt: skip

KIND_WORDS: dict[str, str] = {
    "main": "main",
    "combo": "combo meal box share sharing",
    "drink": "drink beverage cold",
    "side": "side snack",
    "dessert": "dessert sweet treat",
}

RE_MONEY_SEP = re.compile(r"(\d),(?=\d{3}\b)")
RE_RUPEE = re.compile(
    r"(?:₹|\brs\.?|\binr)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:rs\b|inr\b|rupees?\b)"
)
RE_KCAL = re.compile(
    r"(?:under|below|less than|within|upto|up to|max|<)\s*(\d{2,4})\s*(?:kcal|cals?|calories)\b"
)
RE_PRICE = re.compile(
    r"(?:under|below|less than|within|upto|up to|max|<)\s*(\d+(?:\.\d+)?)(?![\d.])"
    r"(?!\s*(?:kcal|cals?\b|calories))"
)
RE_PEOPLE = re.compile(
    r"\bfor\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*"
    r"(?:people|persons|person|of us|ppl|pax|friends|guests|members)\b"
)
RE_NONVEG_EXPLICIT = re.compile(r"\bnon[\s-]?veg")
RE_VEG = re.compile(r"\b(?:veg|vegetarian|pure veg|paneer)\b|\bno meat\b")
RE_NONVEG = re.compile(r"\b(?:chicken|meat|wings?|murgh)\b")
RE_SPICE_AVOID = re.compile(
    r"\bnot spicy\b|\bno spice\b|\bnon[\s-]?spicy\b|\bmild\b|\bkids?\b"
    r"|\bchild(?:ren)?\b|\bless spicy\b"
)
RE_SPICE_LOVE = re.compile(r"\b(?:spicy|hot|fiery|teekh[ai]|masaledar)\b")
RE_LIGHT = re.compile(r"\blight\b|\blow[\s-]?cal|\bdiet\b|\bhealthy\b")
RE_PROTEIN = re.compile(r"\bprotein\b|\bgym\b|\bpost[\s-]?workout\b")
RE_DRINK = re.compile(
    r"\b(?:drinks?|beverages?|cold|thand[ai]|shakes?|coffee|tea|chai|lassi|cola)\b"
)
RE_DESSERT = re.compile(r"\b(?:desserts?|sweets?|meeth[ai]|ice ?creams?|cakes?|sundaes?)\b")
RE_SIDE = re.compile(r"\b(?:sides?|snacks?|fries|starters?)\b")
RE_COMBO = re.compile(r"\b(?:combos?|meals?|box(?:es)?|party|family)\b")
RE_SHARE = re.compile(r"\b(?:share|sharing)\b")
RE_TOKEN = re.compile(r"[a-z0-9]+")

ALLERGEN_PATTERNS: dict[str, str] = {
    "nuts": r"(?:tree ?)?nuts?|almonds?|cashews?|walnuts?|pistachios?",
    "peanuts": r"peanuts?|groundnuts?",
    "egg": r"eggs?",
    "milk": r"dairy|milk|lactose",
    "gluten": r"gluten|wheat",
    "soy": r"soya?",
    "sesame": r"sesame",
    "mustard": r"mustard",
    "onion_garlic": r"onions?(?:\s*(?:and|&|/|or)?\s*garlic)?|garlic",
}
RE_QUESTION = re.compile(
    r"\?|\b(?:what|whats|when|how|which|does|do you|can i|is the|is it|are there|any)\b"
)
RE_JAIN = re.compile(r"\bjain\b")
RE_ALLERGY_WORD = re.compile(r"\ballerg(?:y|ies|ic|en|ens)\b")
ALLERGEN_QUERY_WORDS = {
    "free",
    "eggless",
    "allergy",
    "allergie",
    "allergic",
    "allergen",
    "contain",
    "containing",
    "have",
    "item",
    "option",
    "intolerant",
    "intolerance",
    "lactose",
    "dairy",
    "tree",
}
ALLERGEN_TERM_WORDS = {
    "nuts": {"nut", "almond", "cashew", "walnut", "pistachio"},
    "peanuts": {"peanut", "groundnut"},
    "egg": {"egg"},
    "milk": {"milk", "dairy", "lactose"},
    "gluten": {"gluten", "wheat"},
    "soy": {"soy", "soya"},
    "sesame": {"sesame"},
    "mustard": {"mustard"},
    "onion_garlic": {"onion", "garlic"},
}
ALLERGEN_DOC_WORDS = {
    "milk": "milk dairy",
    "egg": "egg",
    "gluten": "gluten wheat",
    "nuts": "nuts",
    "peanuts": "peanuts",
    "soy": "soy",
    "sesame": "sesame",
    "mustard": "mustard",
    "onion_garlic": "onion garlic",
}


def parse_allergens(t: str) -> list[str]:
    """Allergens the diner wants to avoid. Negations, '-free', allergies, or a question
    about an allergen ("which items have nuts?") all count, to err on the safe side."""
    found: list[str] = []
    question = bool(RE_QUESTION.search(t))
    for allergen, pat in ALLERGEN_PATTERNS.items():
        x = f"(?:{pat})"
        patterns = [
            rf"\b(?:no|without|avoid|free of|zero)\s+{x}\b",
            rf"\b{x}[\s-]?free\b",
            rf"\b(?:allergic to|allergy to|intolerant to)\s+{x}\b",
            rf"\b{x}\s+(?:allergy|allergies|intolerance|intolerant)\b",
        ]
        if question:
            patterns.append(rf"\b(?:have|has|contain|contains|containing|with)\s+{x}\b")
        if allergen == "egg":
            patterns.append(r"\beggless\b")
        if allergen == "milk":
            patterns.append(r"\blactose\b")
        if any(re.search(p, t) for p in patterns):
            found.append(allergen)
    if "nuts" in found and "peanuts" not in found:
        found.append("peanuts")  # "no nuts" covers peanuts too, to be safe
    return found


# ---------------------------------------------------------------- normalisation


def normalize_query(query: str) -> str:
    """Lowercase and collapse whitespace (stored for analytics grouping)."""
    return re.sub(r"\s+", " ", query.strip().lower())[:200]


def singular(word: str) -> str:
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def tokenize(text: str) -> list[str]:
    """Lowercase, non-veg → nonveg, strip punctuation, singularise, expand synonyms."""
    t = text.lower().replace("'", "").replace("\u2019", "")
    t = RE_NONVEG_EXPLICIT.sub(" nonveg ", t)
    t = t.replace("ice cream", "icecream")
    tokens: list[str] = []
    for raw in RE_TOKEN.findall(t):
        word = singular(raw)
        tokens.extend(SYNONYMS.get(word, [word]))
    return tokens


def query_terms(text: str) -> list[str]:
    """Content words for BM25 (stopwords and bare numbers removed, de-duplicated)."""
    seen: dict[str, None] = {}
    for tok in tokenize(text):
        if tok in STOPWORDS or tok.isdigit() or len(tok) < 2:
            continue
        seen.setdefault(tok, None)
    return list(seen)


# ---------------------------------------------------------------- query understanding


@dataclass
class ParsedQuery:
    raw: str
    normalized: str
    filters: SearchFilters
    people: int | None = None
    terms: list[str] = field(default_factory=list)

    @property
    def has_intent(self) -> bool:
        f = self.filters
        return any(
            [
                f.is_veg is not None,
                f.max_price is not None,
                f.max_kcal is not None,
                f.min_protein is not None,
                f.spice is not None,
                f.kinds,
                f.categories,
                f.exclude_allergens,
                f.jain,
            ]
        )


def _amount(text: str) -> float | None:
    for m in RE_PRICE.finditer(text):
        value = float(m.group(1))
        if value >= MIN_PRICE_AMOUNT:
            return value
    return None


def parse_query(query: str, category_names: list[str], people: int | None = None) -> ParsedQuery:
    norm = normalize_query(query)
    t = RE_MONEY_SEP.sub(r"\1", norm)
    # "₹200", "rs 200", "200 rupees" → plain number so price phrases read "under 200"
    t = RE_RUPEE.sub(lambda m: f" {m.group(1) or m.group(2)} ", t)
    t = re.sub(r"\s+", " ", t)
    f = SearchFilters()

    if RE_NONVEG_EXPLICIT.search(t):
        f.is_veg = False
    elif RE_VEG.search(t):
        f.is_veg = True
    elif RE_NONVEG.search(t):
        f.is_veg = False

    kcal = RE_KCAL.search(t)
    if kcal:
        f.max_kcal = int(kcal.group(1))
    elif RE_LIGHT.search(t):
        f.max_kcal = LIGHT_KCAL
    f.max_price = _amount(t)

    if RE_PROTEIN.search(t):
        f.min_protein = MIN_PROTEIN_PREF

    if RE_SPICE_AVOID.search(t):
        f.spice = "avoid"
    elif RE_SPICE_LOVE.search(t):
        f.spice = "love"

    exclude = parse_allergens(t)
    if RE_JAIN.search(t):
        f.jain = True
        f.is_veg = True
        exclude += [a for a in ("egg", "onion_garlic") if a not in exclude]
    f.exclude_allergens = exclude  # type: ignore[assignment]

    kinds: list[str] = []
    if RE_DRINK.search(t):
        kinds.append("drink")
    if RE_DESSERT.search(t):
        kinds.append("dessert")
    if RE_SIDE.search(t):
        kinds.append("side")
    if RE_COMBO.search(t) or (RE_SHARE.search(t) and not kinds):
        kinds.append("combo")
    f.kinds = kinds  # type: ignore[assignment]

    # Categories by full name (or singular). Names that are already diet/kind words
    # ("Chicken", "Drinks", "Sides", ...) are handled by the attribute filters instead.
    covered = {"chicken", "drink", "side", "dessert", "combo", "main", "meal"}
    padded = f" {' '.join(tokenize(t))} "
    for name in category_names:
        name_tokens = [singular(w) for w in RE_TOKEN.findall(name.lower()) if w != "and"]
        if not name_tokens or (len(name_tokens) == 1 and name_tokens[0] in covered):
            continue
        if f" {' '.join(name_tokens)} " in padded:
            f.categories.append(name)

    group = RE_PEOPLE.search(t)
    if people is None and group:
        n = group.group(1)
        people = WORD_NUMS.get(n) or int(n)

    terms = query_terms(t)
    if f.spice == "avoid":
        terms = [w for w in terms if w not in {"spicy", "hot", "fiery"}]
    if f.is_veg is False:
        terms = [w for w in terms if w != "veg"]
    if f.exclude_allergens:
        drop = set(ALLERGEN_QUERY_WORDS)
        for a in f.exclude_allergens:
            drop |= ALLERGEN_TERM_WORDS[a]
        terms = [w for w in terms if w not in drop]
    return ParsedQuery(raw=query, normalized=norm, filters=f, people=people, terms=terms)


# ---------------------------------------------------------------- items


def item_kinds(m: CatalogItem) -> set[str]:
    kinds: set[str] = set()
    is_combo = m.serves >= 2 or (m.serves >= 1 and m.drinks >= 1)
    if is_combo:
        kinds.add("combo")
    elif m.serves > 0:
        kinds.add("main")
    if m.drinks > 0 and m.serves == 0:
        kinds.add("drink")
    if m.sides > 0:
        kinds.add("side")
    if m.desserts > 0:
        kinds.add("dessert")
    return kinds


def is_jain(m: CatalogItem) -> bool:
    return m.is_veg and "onion_garlic" not in m.allergens and "egg" not in m.allergens


def item_document_text(m: CatalogItem) -> str:
    """Searchable text for an item: menu fields, derived attribute words, ingredients and
    allergens. Used for BM25 and (as-is) for embeddings."""
    words = [m.name, m.description, m.category, m.tag or ""]
    words.append("veg vegetarian" if m.is_veg else "nonveg chicken")
    if m.spice_level == 0:
        words.append("mild")
    if m.spice_level >= 1:
        words.append("spicy hot")
    if m.spice_level >= 2:
        words.append("fiery very spicy")
    if m.protein_g >= HIGH_PROTEIN_G:
        words.append("high protein")
    if m.kcal <= LIGHT_WORD_KCAL:
        words.append("light")
    if m.kcal >= FILLING_KCAL:
        words.append("filling")
    for kind in sorted(item_kinds(m)):
        words.append(KIND_WORDS[kind])
    if m.desserts >= 2 or m.serves >= 2:
        words.append("share sharing party")
    if m.ingredients:
        words.append(m.ingredients)
    for allergen in m.allergens:
        words.append(f"contains {ALLERGEN_DOC_WORDS.get(allergen, allergen)}")
    if is_jain(m):
        words.append("jain")
    return " ".join(w for w in words if w)


def item_document(m: CatalogItem) -> list[str]:
    return tokenize(item_document_text(m))


class BM25:
    """Okapi BM25 over pre-tokenised documents."""

    def __init__(self, docs: dict[int, list[str]], k1: float = 1.5, b: float = 0.75) -> None:
        self.k1, self.b = k1, b
        self.tf = {doc_id: Counter(toks) for doc_id, toks in docs.items()}
        self.len = {doc_id: len(toks) for doc_id, toks in docs.items()}
        n = len(docs)
        self.avgdl = (sum(self.len.values()) / n) if n else 0.0
        df: Counter[str] = Counter()
        for toks in docs.values():
            df.update(set(toks))
        self.idf = {t: math.log((n - d + 0.5) / (d + 0.5) + 1) for t, d in df.items()}

    def score(self, terms: list[str], doc_id: int) -> float:
        tf = self.tf.get(doc_id)
        if not tf or not self.avgdl:
            return 0.0
        dl = self.len[doc_id]
        total = 0.0
        for term in terms:
            f = tf.get(term, 0)
            if not f:
                continue
            denom = f + self.k1 * (1 - self.b + self.b * dl / self.avgdl)
            total += self.idf.get(term, 0.0) * f * (self.k1 + 1) / denom
        return total


# ---------------------------------------------------------------- retrieval


def price_incl_gst(m: CatalogItem, gst_rate: float) -> float:
    return m.price * (1 + gst_rate)


def passes(m: CatalogItem, f: SearchFilters, gst_rate: float) -> bool:
    if f.is_veg is not None and m.is_veg != f.is_veg:
        return False
    if f.max_price is not None and price_incl_gst(m, gst_rate) > f.max_price + 1e-9:
        return False
    if f.max_kcal is not None and m.kcal > f.max_kcal:
        return False
    if f.spice == "avoid" and m.spice_level != 0:
        return False
    if f.spice == "love" and m.spice_level < 1:
        return False
    if f.exclude_allergens and set(m.allergens) & set(f.exclude_allergens):
        return False
    if f.kinds and not (item_kinds(m) & set(f.kinds)):
        return False
    return not (f.categories and m.category not in f.categories)


@dataclass
class Candidate:
    item: CatalogItem
    score: float


@dataclass
class Retrieval:
    parsed: ParsedQuery
    candidates: list[Candidate]
    mode: str = "keyword"


RRF_K = 60
HYBRID_BOOST_SCALE = 0.01


def _soft_score(m: CatalogItem, parsed: ParsedQuery) -> float:
    f = parsed.filters
    bonus = 0.0
    if f.spice == "love" and m.spice_level >= 1:
        bonus += SOFT_BONUS
    if f.min_protein is not None and m.protein_g >= f.min_protein:
        bonus += SOFT_BONUS
    if f.max_kcal is not None and m.kcal <= min(f.max_kcal, LIGHT_WORD_KCAL):
        bonus += SOFT_BONUS
    if parsed.people and parsed.people > 1 and m.serves >= 2:
        bonus += SOFT_BONUS
    if m.tag:
        bonus += TAG_BONUS
    return bonus


def _relax_steps(f: SearchFilters) -> list[str]:
    steps: list[str] = []
    if f.kinds or f.categories:
        steps.append("kinds")
    if f.spice is not None:
        steps.append("spice")
    if f.max_price is not None:
        steps.append("max_price")
    if f.max_kcal is not None:
        steps.append("max_kcal")
    return steps


def _apply_relax(f: SearchFilters, step: str) -> None:
    if step == "kinds":
        if f.kinds:
            f.kinds = []
            f.relaxed.append("kinds")
        if f.categories:
            f.categories = []
            f.relaxed.append("categories")
    elif step == "spice":
        f.spice = None
        f.relaxed.append("spice")
    elif step == "max_price" and f.max_price is not None:
        f.max_price = round(f.max_price * RELAX_FACTOR, 2)
        f.relaxed.append("max_price")
    elif step == "max_kcal" and f.max_kcal is not None:
        f.max_kcal = int(round(f.max_kcal * RELAX_FACTOR))
        f.relaxed.append("max_kcal")


def rrf(rank: int | None) -> float:
    return 1.0 / (RRF_K + rank) if rank else 0.0


def retrieve(
    parsed: ParsedQuery,
    catalog: Catalog,
    vector_ranks: dict[int, int] | None = None,
    limit: int = MAX_CANDIDATES,
) -> Retrieval:
    """Rank available items, apply hard filters, relax when nothing is left.

    Without ``vector_ranks`` this is Module 8 keyword ranking (BM25 + preference boosts).
    With them (1-based ranks of the nearest items) it is hybrid: Reciprocal Rank Fusion of
    the BM25 and vector rankings plus the preference boosts scaled by 0.01.
    """
    items = catalog.available
    bm25 = BM25({m.id: item_document(m) for m in items})
    gst = catalog.gst_rate
    text_scores = {m.id: bm25.score(parsed.terms, m.id) for m in items}
    hybrid = vector_ranks is not None
    vranks = vector_ranks or {}
    keyword_order = sorted(
        (m for m in items if text_scores[m.id] > 0),
        key=lambda m: (-text_scores[m.id], m.price, m.id),
    )
    kranks = {m.id: i for i, m in enumerate(keyword_order, start=1)}

    def run() -> list[Candidate]:
        out: list[Candidate] = []
        for m in items:
            if not passes(m, parsed.filters, gst):
                continue
            text_score = text_scores[m.id]
            # With no recognised filter, only text (or close vector) matches count,
            # so "caviar" finds nothing.
            if not parsed.has_intent and text_score <= 0 and m.id not in vranks:
                continue
            if hybrid:
                score = (
                    rrf(kranks.get(m.id))
                    + rrf(vranks.get(m.id))
                    + HYBRID_BOOST_SCALE * _soft_score(m, parsed)
                )
            else:
                score = text_score + _soft_score(m, parsed)
            out.append(Candidate(m, score))
        out.sort(key=lambda c: (-c.score, c.item.price, c.item.id))
        return out[:limit]

    found = run()
    if not found and parsed.has_intent:
        for step in _relax_steps(parsed.filters):
            _apply_relax(parsed.filters, step)
            found = run()
            if found:
                break
    return Retrieval(parsed=parsed, candidates=found, mode="hybrid" if hybrid else "keyword")


# ---------------------------------------------------------------- rule answers


def rule_reason(m: CatalogItem) -> str:
    parts = ["Veg" if m.is_veg else "Non-veg"]
    if m.spice_level >= 2:
        parts.append("Very spicy")
    elif m.spice_level == 1:
        parts.append("Spicy")
    if m.serves >= 2:
        parts.append(f"Serves {m.serves:g}")
    parts += [format_inr(m.price), f"{m.kcal} kcal", f"{m.protein_g} g protein"]
    return " · ".join(parts)[:REASON_MAX]


FREE_LABELS = {
    "nuts": "nut-free",
    "peanuts": "peanut-free",
    "egg": "egg-free",
    "milk": "dairy-free",
    "gluten": "gluten-free",
    "soy": "soy-free",
    "sesame": "sesame-free",
    "mustard": "mustard-free",
    "onion_garlic": "onion- and garlic-free",
}

KIND_PLURAL = {
    "drink": "drinks",
    "dessert": "desserts",
    "side": "sides",
    "combo": "combos",
    "main": "mains",
}


def describe(f: SearchFilters, people: int | None) -> tuple[str, str]:
    """(adjectives + noun, trailing constraints) e.g. ('spicy veg picks', ' under ₹200')."""
    adj: list[str] = []
    if f.jain:
        adj.append("Jain")
    for allergen in f.exclude_allergens:
        if f.jain and allergen in ("egg", "onion_garlic"):
            continue
        if allergen == "peanuts" and "nuts" in f.exclude_allergens:
            continue
        adj.append(FREE_LABELS[allergen])
    if f.spice == "love":
        adj.append("spicy")
    elif f.spice == "avoid":
        adj.append("mild")
    if f.is_veg is True and not f.jain:
        adj.append("veg")
    elif f.is_veg is False:
        adj.append("non-veg")
    if f.kinds:
        noun = " and ".join(KIND_PLURAL[k] for k in f.kinds)
    elif f.categories:
        noun = "picks from " + " and ".join(f.categories)
    else:
        noun = "picks"
    tail = ""
    if people and people > 1:
        tail += f" for {people} people"
    if f.max_price is not None:
        tail += f" under {format_inr(f.max_price)}"
    if f.max_kcal is not None:
        tail += f" under {f.max_kcal} kcal"
    if f.min_protein is not None:  # a ranking preference, not a hard filter
        tail += ", highest protein first"
    return " ".join([*adj, noun]), tail


def rule_answer(parsed: ParsedQuery, count: int) -> str:
    f = parsed.filters
    label, tail = describe(f, parsed.people)
    if count == 0:
        return f"We couldn't find “{parsed.raw}” on today's menu. Try one of these instead."
    if f.relaxed:
        return f"No exact match for “{parsed.raw}”, so here are the closest options{tail}."
    if label == "picks" and not tail:
        if count == 1:
            return f"Here's 1 match for “{parsed.raw}”."
        return f"Here are {count} matches for “{parsed.raw}”."
    if count == 1:
        singular_label = label.replace("picks", "pick", 1)
        if not f.categories and label.endswith("s"):
            singular_label = label[:-1]
        return f"Here's 1 {singular_label}{tail}."
    return f"Here are {count} {label}{tail}."


SUGGESTIONS: list[tuple[str, str]] = [
    ("High-protein options", "protein"),
    ("Something light under 400 kcal", "light"),
    ("Veg combos to share", "veg_combo"),
    ("Sweet treats under ₹100", "dessert"),
]


def rule_suggestions(f: SearchFilters) -> list[str]:
    out: list[str] = []
    for text, key in SUGGESTIONS:
        if key == "protein" and f.min_protein is not None:
            continue
        if key == "light" and f.max_kcal is not None:
            continue
        if key == "veg_combo" and f.is_veg is True and "combo" in f.kinds:
            continue
        if key == "dessert" and "dessert" in f.kinds:
            continue
        out.append(text)
    return out[:3]

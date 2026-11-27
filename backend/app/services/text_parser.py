"""Free-text → planner inputs. A port of `parseText` from the prototype."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.schemas.kiosk import PlannerInputs

DEFAULT_BUDGET = 1200.0
DEFAULT_PEOPLE = 4
DEFAULT_VEGETARIANS = 1
DEFAULT_KCAL_CAP = 700

WORDS = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
}
NUM = r"(\d+|one|two|three|four|five|six|seven|eight|nine|ten)"

RE_THOUSANDS = re.compile(r"(\d),(?=\d{3}\b)")
RE_KCAL_NUM = re.compile(r"\d+\s*(?:kcal|cal|calories)\b", re.I)
RE_NUMS = re.compile(r"\d+(?:\.\d+)?\s*k\b|\d+", re.I)
RE_PEOPLE = re.compile(NUM + r"\s*(?:people|persons|of us|friends|members|ppl|pax|guests)\b", re.I)
RE_TEAM = re.compile(r"(?:team|group|family)\s+of\s+(\d+)", re.I)
RE_SOLO = re.compile(r"just me|only me|alone|myself", re.I)
RE_VEG_COUNT = re.compile(
    NUM + r"\s*(?:of us\s*|people\s*|persons\s*|members\s*|ppl\s*)?(?:are|is)?\s*"
    r"(?:pure\s*)?veg(?:etarian)?s?\b",
    re.I,
)
RE_ALL_VEG = re.compile(r"\ball\s*(?:are\s*)?(?:pure\s*)?veg|pure veg only|everyone.*veg", re.I)
RE_VEG = re.compile(r"veg", re.I)
RE_PROTEIN = re.compile(r"protein|gym|muscle|workout|bulk", re.I)
RE_KCAL = re.compile(r"(\d{3,4})\s*(?:kcal|cal|calories)", re.I)
RE_LOWCAL = re.compile(r"low cal|diet|light meal|calorie", re.I)
RE_ANY_GOAL = re.compile(
    r"protein|gym|muscle|workout|bulk|kcal|cal\b|calorie|diet|light meal", re.I
)
RE_SPICE_AVOID = re.compile(r"\b(?:not|no|non|less|without)[\s-]*spic|\bmild\b|\bavoid spic", re.I)
RE_SPICE_LOVE = re.compile(r"spicy|hot|fiery", re.I)


@dataclass
class ParseResult:
    budget: float | None = None
    people: int | None = None
    vegetarians: int | None = None
    goal: str | None = None
    kcal_cap: int | None = None
    spice: str | None = None
    veg_mentioned: bool = False


def _n(s: str) -> int:
    return WORDS.get(s.lower()) or int(s)


def parse_fields(text: str) -> ParseResult:
    """Extract only the fields the text actually mentions."""
    r = ParseResult()
    t2 = RE_THOUSANDS.sub(r"\1", text)

    nums: list[float] = []
    for m in RE_NUMS.finditer(RE_KCAL_NUM.sub("", t2)):
        tok = m.group(0)
        nums.append(float(re.sub(r"[^\d.]", "", tok)) * 1000 if "k" in tok.lower() else float(tok))
    money = [x for x in nums if x >= 200]
    if money:
        r.budget = min(200000.0, max(money))

    pp = [_n(m.group(1)) for m in RE_PEOPLE.finditer(t2)]
    team = RE_TEAM.search(t2)
    if team:
        pp.append(int(team.group(1)))
    if RE_SOLO.search(t2):
        pp.append(1)
    if pp:
        r.people = min(60, max(1, *pp))

    r.veg_mentioned = bool(RE_VEG.search(t2))
    if RE_ALL_VEG.search(t2):
        r.vegetarians = -1  # "everyone": resolved against people later
    else:
        vm = RE_VEG_COUNT.search(t2)
        if vm:
            r.vegetarians = _n(vm.group(1))

    if RE_PROTEIN.search(t2):
        r.goal = "protein"
    kc = RE_KCAL.search(t2)
    if kc:
        r.goal = "calorie"
        r.kcal_cap = min(3000, max(200, int(kc.group(1))))
    elif RE_LOWCAL.search(t2) and r.goal != "protein":
        r.goal = "calorie"
    if not RE_ANY_GOAL.search(t2):
        r.goal = None

    if RE_SPICE_AVOID.search(t2):
        r.spice = "avoid"
    elif RE_SPICE_LOVE.search(t2):
        r.spice = "love"
    return r


def parse_text(text: str) -> PlannerInputs:
    """Parse text into complete planner inputs, using kiosk defaults for missing fields."""
    r = parse_fields(text)
    budget = r.budget if r.budget is not None else DEFAULT_BUDGET
    people = r.people if r.people is not None else DEFAULT_PEOPLE
    if r.vegetarians == -1:
        veg = people
    elif r.vegetarians is not None:
        veg = min(people, r.vegetarians)
    else:
        # Not mentioned: the kiosk default (1 veg) for groups; a solo diner isn't assumed veg.
        veg = min(DEFAULT_VEGETARIANS, people) if people > 1 else 0
    goal = r.goal or "any"
    kcal_cap = (r.kcal_cap or DEFAULT_KCAL_CAP) if goal == "calorie" else None
    return PlannerInputs(
        budget=budget,
        people=people,
        vegetarians=veg,
        goal=goal,  # type: ignore[arg-type]
        kcal_cap=kcal_cap,
        spice=r.spice,  # type: ignore[arg-type]
    )

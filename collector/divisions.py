"""Tag divisions that a rule states. No tag means 'not specified', never 'applies to all'."""

import re

ORDER = [f"{n}U" for n in range(8, 24)] + ["Senior"]
D = r"(\d{1,2}U|Senior)\b"
GIRLS = re.compile(r"\b\d{1,2}U\s+(?:Girls|Women)\b", re.IGNORECASE)
UP = re.compile(rf"\b{D}\s*(?:level\s+)?(?:and|&|or)\s+(?:above|older|up|higher)\b", re.IGNORECASE)
DOWN = re.compile(
    rf"\b{D}\s*(?:level\s+)?(?:and|&|or)\s+(?:below|under|younger|down)\b", re.IGNORECASE
)
SPAN = re.compile(rf"\b{D}\s*(?:to|through|-|–)\s*{D}", re.IGNORECASE)
ONE = re.compile(r"\b(\d{1,2}U)\b", re.IGNORECASE)

# An example names one age, but the rule it explains covers more: "(ie: If an 11U pitcher ...)".
EXAMPLE = re.compile(
    r"\((?:i\.?e|e\.?g)\.?[:,]?\s*if\b[^)]*\)?|\bEx(?:ample)?\.?\s*\d*\s*:.*$", re.IGNORECASE
)


def _pos(name: str) -> int | None:
    name = "Senior" if name.lower() == "senior" else name.upper()
    return ORDER.index(name) if name in ORDER else None


def find_divisions(text: str) -> list[str]:
    text = EXAMPLE.sub(" ", re.sub(r"\s+", " ", text))
    found: set[int] = set()
    girls = bool(GIRLS.search(text))
    text = GIRLS.sub(" ", text)  # "16U Girls" is not the 16U division.

    def add(first, last):
        if first is not None and last is not None:
            found.update(range(first, last + 1))

    for m in UP.finditer(text):
        add(_pos(m[1]), len(ORDER) - 1)
    for m in DOWN.finditer(text):
        add(0, _pos(m[1]))
    for m in SPAN.finditer(text):
        add(_pos(m[1]), _pos(m[2]))
    for m in ONE.finditer(text):
        add(_pos(m[1]), _pos(m[1]))
    return [ORDER[i] for i in sorted(found)] + (["Girls"] if girls else [])

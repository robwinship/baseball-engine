"""Split a document into rules, and each rule into its lettered clauses, using line position."""

import re

from collector.extract import Line

NUMBER = r"(APPENDIX [A-Z](?:\.?\d+)?|[A-Z]{1,3}\d+(?:\.\d+)?|\d+\.\d{2})"
HEADING = re.compile(rf"^{NUMBER}\s*[-–]?\s*(\S.*)$")
CONTENTS = re.compile(rf"^{NUMBER}\s*[-–]?\s*(\S.*?)\s*\.{{4,}}[\s.]*(\d+)$")
MARKER = re.compile(r"^\(?([a-z]{1,5})[.)]\s+(.+)$")
LETTERS = "abcdefghijklmnopqrstuvwxyz"
ROMAN = [
    "i",
    "ii",
    "iii",
    "iv",
    "v",
    "vi",
    "vii",
    "viii",
    "ix",
    "x",
    "xi",
    "xii",
    "xiii",
    "xiv",
    "xv",
]
SAME_COLUMN = 5


class SplitError(Exception):
    pass


def split_clauses(lines: list[Line]) -> list[dict]:
    """Letters share one column and numerals sit deeper, so stray "v." or nested "a." is not split."""
    clauses: list[dict] = []
    used: dict[str, int] = {}
    letter = roman = -1
    column = None
    part = parent = ""

    def start(label, page, context=""):
        if label is not None:
            label = f"{part} › {label}" if part else label
            used[label] = used.get(label, 0) + 1
            if used[label] > 1:
                label = f"{label} [{used[label]}]"
        clauses.append({"label": label, "page": page, "context": context, "lines": []})

    for line in lines:
        text = line.text
        m = MARKER.match(text)
        mark = m[1] if m else None
        in_column = column is None or abs(line.x - column) <= SAME_COLUMN
        if mark == "a" and in_column and letter >= 0:
            # The list restarts. A short line just before it names the new part.
            before = clauses[-1]["lines"]
            part = ""
            if len(before) > 1 and before[-1].x < column and _is_name(before[-1].text):
                part = before.pop().text.rstrip(": ").replace(":", " -")
            letter, roman = 0, -1
            start("a", line.page)
            text = m[2]
        elif mark and len(mark) == 1 and in_column and 0 <= LETTERS.index(mark) - letter - 1 <= 2:
            letter, roman = LETTERS.index(mark), -1
            column = line.x if column is None else column
            start(mark, line.page)
            text = m[2]
        elif (
            mark
            and column is not None
            and line.x > column + SAME_COLUMN
            and mark in ROMAN[roman + 1 : roman + 2]
        ):
            if roman == -1:
                parent = " ".join(x.text for x in clauses[-1]["lines"])
            roman += 1
            start(f"{LETTERS[letter]}({mark})", line.page, parent)
            text = m[2]
        elif not clauses:
            start(None, line.page)
        clauses[-1]["lines"].append(line._replace(text=text))
    return [
        {
            "label": c["label"],
            "page": c["page"],
            "context": c["context"],
            "text": "\n".join(x.text for x in c["lines"]),
        }
        for c in clauses
    ]


def _is_name(text: str) -> bool:
    return len(text) < 70 and not text.endswith((".", ",", ";"))


def _key(title: str) -> str:
    return re.sub(r"[^a-z0-9]", "", title.casefold())


def _finish(rules: list[dict]) -> list[dict]:
    done = []
    for r in rules:
        clauses = split_clauses(r["lines"])
        if clauses:
            done.append(
                {"number": r["number"], "title": r["title"], "page": r["page"], "clauses": clauses}
            )
    return done


def split_by_contents(lines: list[Line]) -> list[dict]:
    """The contents page is the checklist: each entry must match exactly one body heading."""
    contents: dict[str, tuple[str, int]] = {}
    for line in lines:
        if m := CONTENTS.match(line.text):
            contents[m[1]] = (m[2], int(m[3]))
    if not contents:
        raise SplitError("no contents page found")

    rules: list[dict] = []
    for line in lines:
        if re.search(r"\.{4,}[\s.]*\d+$", line.text):
            continue
        m = HEADING.match(line.text)
        # A wrapped cross-reference can start a line, so the title must match too.
        if m and m[1] in contents and _key(m[2]) == _key(contents[m[1]][0]):
            rules.append({"number": m[1], "title": m[2], "page": line.page, "lines": []})
        elif rules:
            rules[-1]["lines"].append(line)

    numbers = [r["number"] for r in rules]
    if numbers != list(contents):
        missing = [n for n in contents if n not in numbers]
        repeated = sorted({n for n in numbers if numbers.count(n) > 1})
        raise SplitError(f"headings differ from contents: missing {missing}, repeated {repeated}")
    wrong = [r["number"] for r in rules if r["page"] != contents[r["number"]][1]]
    if wrong:
        raise SplitError(f"page differs from contents: {wrong}")
    return _finish(rules)


def split_by_headings(lines: list[Line], title: str, bold: bool = True) -> list[dict]:
    """For documents with no contents page: numbered lines at the margin and, if asked, bold lines."""
    margin = min((line.x for line in lines), default=0)
    rules: list[dict] = []
    for line in lines:
        m = HEADING.match(line.text)
        numbered = m and line.x <= margin + SAME_COLUMN and m[2][0].isupper() | m[2][0].isdigit()
        named = bold and line.bold and not MARKER.match(line.text) and _is_name(line.text)
        if named and not numbered and line.text[0].islower():
            # The rest of a heading that wrapped.
            if rules and not rules[-1]["lines"]:
                rules[-1]["title"] += f" {line.text}"
        elif numbered or named:
            number, name = (m[1], m[2]) if numbered else (None, line.text.rstrip(": "))
            rules.append({"number": number, "title": name, "page": line.page, "lines": []})
        else:
            if not rules:
                rules.append({"number": None, "title": title, "page": line.page, "lines": []})
            rules[-1]["lines"].append(line)
    # Policies end with a table of approval dates, which is not a rule.
    return _finish([r for r in rules if not r["title"].startswith("Date Name")])

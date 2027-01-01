"""Turn a PDF into lines that keep their position and weight, which show the document's structure."""

import io
import re
from collections import Counter
from typing import NamedTuple

import pdfplumber


class Line(NamedTuple):
    page: int
    x: int
    bold: bool
    text: str


def extract_lines(pdf: bytes) -> list[Line]:
    lines = []
    with pdfplumber.open(io.BytesIO(pdf)) as doc:
        for number, page in enumerate(doc.pages, 1):
            for raw in page.extract_text_lines():
                chars = [c for c in raw["chars"] if c["text"].strip()]
                bold = sum("bold" in c["fontname"].lower() for c in chars) > len(chars) * 0.8
                lines.append(Line(number, round(raw["x0"]), bold, raw["text"].strip()))
    return drop_page_furniture(lines)


def drop_page_furniture(lines: list[Line]) -> list[Line]:
    """Remove running headers, footers and page numbers."""
    pages: dict[int, list[Line]] = {}
    for line in lines:
        pages.setdefault(line.page, []).append(line)

    def shape(text: str) -> str:
        return re.sub(r"\d+", "#", text).casefold()

    edges = [{shape(x.text) for x in p[:3] + p[-3:]} for p in pages.values()]
    counts = Counter(s for edge in edges for s in edge)
    repeated = {s for s, n in counts.items() if n >= 2 and n > len(pages) * 0.5}
    kept = []
    for page in pages.values():
        for i, line in enumerate(page):
            at_edge = i < 3 or i >= len(page) - 3
            # A clause can look alike on two pages, so never drop anything with a marker.
            marked = re.match(r"([a-z]{1,5}[.)]|[A-Z]{1,3}\d)", line.text)
            page_number = re.fullmatch(r"(page\s*)?\d+(\s*(of|/)\s*\d+)?", line.text, re.IGNORECASE)
            if not (at_edge and not marked and (shape(line.text) in repeated or page_number)):
                kept.append(line)
    return kept

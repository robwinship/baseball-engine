"""Synthetic fixtures only: no real rule text, no live requests."""

import json
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest

from collector import run
from collector.divisions import find_divisions
from collector.extract import Line, drop_page_furniture
from collector.fetch import CollectError, Fetcher, find_link
from collector.split import SplitError, split_by_contents, split_by_headings, split_clauses

PAGE = "https://www.playoba.ca/rules"
CDN = "https://digitalshift-assets.sfo2.cdn.digitaloceanspaces.com"
SHELL = b"<!doctype html><html><body><div id=app></div></body></html>"


def doc(*pages):
    """Pages of "column|text" lines. Columns: 0 margin, 1 letters, 2 numerals."""
    return [
        Line(n, 50 + 30 * int(row[0]), False, row[2:])
        for n, page in enumerate(pages, 1)
        for row in page.split("\n")
        if row
    ]


PAGES = [
    "0|Handbook\n1|B1.01 Snacks ........ 2\n1|B1.02 Water Breaks ...... 2\n1|B2.01 Hats ..... 3",
    "0|B1.01 Snacks\n1|a. Snacks are shared.\n0|B1.02 Water Breaks\n1|a. See\n1|B1.01(a) for snacks.",
    "0|B2.01 Hats\n1|a. Hats for 12U and 13U.",
]


def fetcher(handler, sleeps=None):
    log = sleeps if sleeps is not None else []
    return Fetcher(transport=httpx.MockTransport(handler), sleep=log.append)


def test_split_skips_contents_and_cross_references():
    rules = split_by_contents(doc(*PAGES))
    assert [(r["number"], r["page"]) for r in rules] == [("B1.01", 2), ("B1.02", 2), ("B2.01", 3)]
    assert "B1.01(a) for snacks." in rules[1]["clauses"][0]["text"]


@pytest.mark.parametrize(
    "pages",
    [
        PAGES[:2],
        [*PAGES, "0|B2.01 Hats\n0|again"],
        [PAGES[0], "", PAGES[1], PAGES[2]],
        ["0|B1.01 Snacks\n0|no contents page"],
    ],
    ids=["missing", "repeated", "wrong-page", "no-contents"],
)
def test_split_rejects_mismatch(pages):
    with pytest.raises(SplitError):
        split_by_contents(doc(*pages))


def labels(*rows):
    return [c["label"] for c in split_clauses(doc("\n".join(rows)))]


def test_clauses_nest_and_keep_page_and_context():
    clauses = split_clauses(
        doc("0|Intro.\n1|a. First.\n1|b) Lead for", "1|11U:\n2|(i) One", "2|ii. Two")
    )
    assert [(c["label"], c["page"]) for c in clauses] == [
        (None, 1),
        ("a", 1),
        ("b", 1),
        ("b(i)", 2),
        ("b(ii)", 3),
    ]
    assert clauses[2]["text"] == "Lead for\n11U:"
    assert clauses[4]["context"] == "Lead for 11U:"


def test_letter_i_and_roman_i_are_told_apart_by_column():
    to_h = [f"1|{x}. text" for x in "abcdefgh"]
    assert labels(*to_h, "1|i. text", "1|j. text", "2|i. sub")[8:] == ["i", "j", "j(i)"]
    assert labels(*to_h, "2|i. sub", "1|i. text")[8:] == ["h(i)", "i"]


def test_stray_and_nested_markers_stay_in_the_text():
    rows = ["1|a. one", "1|game. continues", "2|i. sub", "3|a. nested", "3|b. nested", "1|b. two"]
    assert labels(*rows) == ["a", "a(i)", "b"]
    assert labels("1|a. one", "1|c. b was deleted", "1|m. far off") == ["a", "c"]


def test_restarted_list_is_named_and_labels_stay_unique():
    rows = ["1|a. one", "1|b. two", "0|Definitions:", "1|a. first", "1|a. again"]
    assert labels(*rows) == ["a", "b", "Definitions › a", "a [2]"]


def test_headings_from_weight_or_number():
    lines = [
        Line(1, 50, True, "Purpose"), Line(1, 50, False, "Body."),
        Line(1, 50, True, "A heading that"), Line(1, 50, True, "wraps"), Line(1, 50, False, "More."),
        Line(2, 50, True, "Date Name Comments"), Line(2, 50, False, "2026"),
    ]  # fmt: skip
    titles = [r["title"] for r in split_by_headings(lines, "Doc")]
    assert titles == ["Purpose", "A heading that wraps"]
    numbered = doc("0|RQ1.1 9U HATS\n1|a. one\n1|RQ1.2 Not at the margin")
    assert [r["number"] for r in split_by_headings(numbered, "Doc", bold=False)] == ["RQ1.1"]


def test_page_furniture_is_removed_but_clauses_are_not():
    pages = [
        f"0|My League\n1|{x}. same words\n0|text {x}\n0|more {x}\n0|Page {n} of 3"
        for n, x in enumerate("aaa", 1)
    ]
    kept = [x.text for x in drop_page_furniture(doc(*pages))]
    assert "My League" not in kept
    assert not any(t.startswith("Page") for t in kept)
    assert kept.count("a. same words") == 3


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("For 14U and 15U play", ["14U", "15U"]),
        ("11U and\nbelow", ["8U", "9U", "10U", "11U"]),
        ("levels 21U and above", ["21U", "22U", "23U", "Senior"]),
        ("10U to 12U", ["10U", "11U", "12U"]),
        ("10U-12U", ["10U", "11U", "12U"]),
        ("8U/9U", ["8U", "9U"]),
        ("16U Girls only", ["Girls"]),
        ("all players, senior officials", []),
        ("Rest a day. (ie: If an 11U pitcher throws, rest.) Then play.", []),
        ("Rest a day. (ie: If an 11U pitcher throws.) At 15U, two days.", ["15U"]),
        ("Ex1: 22U player throws on Friday", []),
        ("Minor ages (i.e. 10U and 12U)", ["10U", "12U"]),
    ],
)
def test_divisions(text, expected):
    assert find_divisions(text) == expected


@pytest.mark.parametrize(
    ("status", "code", "calls"),
    [
        (401, "AUTH_REQUIRED", 1),
        (403, "FORBIDDEN", 1),
        (404, "NOT_FOUND", 1),
        (429, "RATE_LIMITED", 3),
        (503, "TRANSIENT_ERROR", 3),
    ],
)
def test_http_failures(status, code, calls):
    seen = []

    def handler(request):
        seen.append(request.url)
        return httpx.Response(status)

    with pytest.raises(CollectError) as e:
        fetcher(handler).get(PAGE)
    assert (e.value.code, len(seen)) == (code, calls)


def test_backoff_grows_and_honours_retry_after():
    sleeps = []
    with pytest.raises(CollectError):
        fetcher(lambda r: httpx.Response(429, headers={"retry-after": "3"}), sleeps).get(PAGE)
    assert sleeps == [3, 1, 4, 1]


def test_timeout():
    def handler(request):
        raise httpx.ReadTimeout("slow")

    with pytest.raises(CollectError, match="TRANSIENT_ERROR"):
        fetcher(handler).get(PAGE)


def test_html_shell_with_200_is_not_a_pdf():
    with pytest.raises(CollectError, match="UNEXPECTED_CONTENT"):
        fetcher(lambda r: httpx.Response(200, content=SHELL)).get_pdf(f"{CDN}/a.pdf")


@pytest.mark.parametrize(
    ("target", "code"),
    [("https://example.com/a", "HOST_NOT_ALLOWED"), ("/login", "AUTH_REQUIRED")],
)
def test_redirects_are_checked(target, code):
    with pytest.raises(CollectError, match=code):
        fetcher(lambda r: httpx.Response(302, headers={"location": target})).get(PAGE)


def test_find_link_follows_new_url_and_newest_year():
    html = b"<a href='/old'>2026 Hat  Rules</a><a href='/new'>2027 Hat Rules</a>"
    assert find_link(html, PAGE, "Hat Rules") == ("https://www.playoba.ca/new", "2027")
    with pytest.raises(CollectError, match="LINK_MISSING"):
        find_link(SHELL, PAGE, "Hat Rules")
    with pytest.raises(CollectError, match="LINK_AMBIGUOUS"):
        find_link(b"<a href='/a'>Hat Rules</a><a href='/b'>Hat Rules</a>", PAGE, "Hat Rules")


def test_failed_run_keeps_last_good_copy(tmp_path, monkeypatch):
    source = {
        "id": "hats",
        "title": "Hats",
        "page": PAGE,
        "label": "Hat Rules",
        "stream": "All",
        "category": "Test",
        "mode": "index",
        "split": "contents",
    }
    state = {"url": f"{CDN}/one.pdf", "pdf": b"%PDF-1"}

    def handler(request):
        if str(request.url) == PAGE:
            return httpx.Response(200, text=f"<a href='{state['url']}'>2026 Hat Rules</a>")
        return httpx.Response(200, content=state["pdf"])

    parsed = []
    monkeypatch.setattr(run, "extract_lines", lambda pdf: parsed.append(1) or doc(*PAGES))
    pool = ThreadPoolExecutor(1)
    path = tmp_path / "documents" / "hats.json"
    assert run.main(fetcher(handler), [source], tmp_path, pool) == 0
    first = json.loads(path.read_text(encoding="utf-8"))

    state["url"] = f"{CDN}/two.pdf"
    assert run.main(fetcher(handler), [source], tmp_path, pool) == 0
    moved = json.loads(path.read_text(encoding="utf-8"))
    assert moved["url"].endswith("two.pdf")
    assert moved["changed_at"] == first["changed_at"]

    assert len(parsed) == 1  # The same file is not parsed twice.

    state["pdf"] = b"%PDF-2"
    monkeypatch.setattr(
        run, "extract_lines", lambda pdf: doc(PAGES[0].split("\n1|B1.02")[0], PAGES[1])
    )
    assert run.main(fetcher(handler), [source], tmp_path, pool) == 1
    status = json.loads((tmp_path / "status.json").read_text(encoding="utf-8"))
    assert status["documents"][0]["error"] == "RULE_COUNT_DROP"
    assert json.loads(path.read_text(encoding="utf-8")) == moved

    state["pdf"] = SHELL
    assert run.main(fetcher(handler), [source], tmp_path, pool) == 1
    assert json.loads(path.read_text(encoding="utf-8")) == moved
    status = json.loads((tmp_path / "status.json").read_text(encoding="utf-8"))
    assert status["documents"][0]["error"] == "UNEXPECTED_CONTENT"
    assert status["documents"][0]["last_success_at"] == moved["checked_at"]


def test_link_only_sources_are_located_but_never_downloaded(tmp_path):
    base = {"page": PAGE, "stream": "All", "category": "Test", "mode": "link_only"}
    sources = [
        {**base, "id": "form", "title": "Form", "label": "Form"},
        {**base, "id": "bad", "title": "Bad", "label": "Bad"},
    ]
    seen = []

    def handler(request):
        seen.append(str(request.url))
        html = "<a href='https://ondeck.baseballontario.com/page/1'>Form</a><a href='http://evil.test'>Bad</a>"
        return httpx.Response(200, text=html)

    assert run.main(fetcher(handler), sources, tmp_path, ThreadPoolExecutor(1)) == 1
    assert seen == [PAGE]
    status = json.loads((tmp_path / "status.json").read_text(encoding="utf-8"))["documents"]
    assert [s["error"] for s in status] == [None, "HOST_NOT_ALLOWED"]


def test_fresh_machine_compares_with_the_published_status(tmp_path, monkeypatch):
    source = {
        "id": "hats", "title": "Hats", "page": PAGE, "label": "Hats",
        "stream": "All", "category": "Test", "mode": "index", "split": "contents",
    }  # fmt: skip

    def handler(request):
        if str(request.url) == PAGE:
            return httpx.Response(200, text=f"<a href='{CDN}/a.pdf'>Hats</a>")
        return httpx.Response(200, content=b"%PDF-1")

    monkeypatch.setattr(run, "extract_lines", lambda pdf: doc(*PAGES))
    pool = ThreadPoolExecutor(1)
    assert run.main(fetcher(handler), [source], tmp_path / "one", pool) == 0
    first = json.loads((tmp_path / "one/documents/hats.json").read_text(encoding="utf-8"))

    def run_with(name, **changes):
        entry = {
            "id": "hats", "hash": first["hash"], "method": first["method"], "rules": 3,
            "changed": "2026-01-01T00:00:00Z", **changes,
        }  # fmt: skip
        cache = tmp_path / name
        run.write_json(cache / "published.json", {"documents": [entry]})
        code = run.main(fetcher(handler), [source], cache, pool)
        path = cache / "documents" / "hats.json"
        return code, json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    assert run_with("same")[1]["changed_at"] == "2026-01-01T00:00:00Z"
    assert run_with("changed", hash="other")[1]["changed_at"] != "2026-01-01T00:00:00Z"
    assert run_with("dropped", rules=30) == (1, None)

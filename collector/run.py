"""Collect every registered document. A failure keeps the last good copy and is reported."""

import hashlib
import json
import sys
from concurrent.futures import Executor, ProcessPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit

from collector.divisions import find_divisions
from collector.extract import extract_lines
from collector.fetch import ALLOWED_HOSTS, CollectError, Fetcher, find_link
from collector.split import SplitError, split_by_contents, split_by_headings

ROOT = Path(__file__).parent
CACHE = ROOT / ".cache"
LINK_HOSTS = ALLOWED_HOSTS | {"ondeck.baseballontario.com"}  # Linked to, never requested.
PARSER = hashlib.sha256(
    b"".join((ROOT / f).read_bytes() for f in ("extract.py", "split.py", "divisions.py", "run.py"))
).hexdigest()


def parse(pdf: bytes, source: dict) -> list[dict]:
    lines = extract_lines(pdf)
    if source["split"] == "contents":
        rules = split_by_contents(lines)
    else:
        rules = split_by_headings(lines, source["title"], bold=source["split"] == "headings")
    if not rules:
        raise SplitError("no text could be extracted")
    for r in rules:
        for c in r["clauses"]:
            # Nearest statement wins: the clause, its parent, its heading, then the document.
            c["divisions"] = (
                find_divisions(c["text"])
                or find_divisions(c["context"])
                or find_divisions(f"{r['title']} {c['label'] or ''}")
                or source.get("divisions", [])
            )
    return rules


def locate(source: dict, fetcher: Fetcher, pages: dict[str, bytes]) -> tuple[str, str | None]:
    if source["page"] not in pages:
        pages[source["page"]] = fetcher.get(source["page"])
    url, season = find_link(pages[source["page"]], source["page"], source["label"])
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in LINK_HOSTS:
        raise CollectError("HOST_NOT_ALLOWED", str(parts.hostname))
    return url, season or source.get("season")


def load_published(cache: Path) -> dict[str, dict]:
    """A fresh machine has no earlier copies, so compare with the published status instead."""
    path = cache / "published.json"
    try:
        documents = json.loads(path.read_text(encoding="utf-8"))["documents"]
        return {
            d["id"]: {
                "hash": d["hash"],
                "method": d["method"],
                "count": d["rules"],
                "changed_at": d["changed"],
            }
            for d in documents
        }
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def finish(source, url, season, rules, fingerprint, previous, now) -> dict:
    method = hashlib.sha256((PARSER + json.dumps(source, sort_keys=True)).encode()).hexdigest()
    # Only compare like with like: a new splitter may rightly find fewer rules.
    comparable = previous and previous.get("method") == method
    before = previous.get("count", len(previous.get("rules", []))) if previous else 0
    if comparable and len(rules) < before * 0.7:
        raise CollectError("RULE_COUNT_DROP", f"{before} to {len(rules)}")
    digest = hashlib.sha256(json.dumps(rules, sort_keys=True).encode()).hexdigest()
    same = previous and previous["hash"] == digest
    return {
        **{k: source[k] for k in ("id", "title", "stream", "category", "page", "mode")},
        "divisions": source.get("divisions", []),
        "season": season,
        "url": url,
        "hash": digest,
        "fingerprint": fingerprint,
        "method": method,
        "checked_at": now,
        "changed_at": previous["changed_at"] if same else now,
        "rules": rules,
    }


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    temp.replace(path)


def main(fetcher=None, sources=None, cache: Path = CACHE, pool: Executor | None = None) -> int:
    fetcher = fetcher or Fetcher()
    if sources is None:
        sources = json.loads((ROOT / "sources.json").read_text(encoding="utf-8"))["documents"]
    now = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    pages: dict[str, bytes] = {}
    published = load_published(cache)
    jobs, status = [], []
    own_pool = pool is None
    pool = pool or ProcessPoolExecutor(max_workers=4)
    try:
        # Downloads stay one at a time to be polite; only the parsing runs in parallel.
        for source in sources:
            path = cache / "documents" / f"{source['id']}.json"
            previous = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
            job = {"source": source, "path": path, "previous": previous}
            jobs.append(job)
            try:
                job["url"], job["season"] = locate(source, fetcher, pages)
                if source["mode"] == "link_only":
                    job["fingerprint"], job["rules"] = "", []
                    continue
                pdf = fetcher.get_pdf(job["url"])
                key = pdf + PARSER.encode() + json.dumps(source, sort_keys=True).encode()
                job["fingerprint"] = hashlib.sha256(key).hexdigest()
                if previous and previous.get("fingerprint") == job["fingerprint"]:
                    job["rules"] = previous["rules"]
                else:
                    job["future"] = pool.submit(parse, pdf, source)
            except Exception as e:  # noqa: BLE001 - One bad document must not stop the others.
                job["error"] = e

        for job in jobs:
            source, previous = job["source"], job["previous"]
            row = {"id": source["id"], "title": source["title"], "attempted_at": now}
            try:
                if "error" in job:
                    raise job["error"]
                rules = job["rules"] if "rules" in job else job["future"].result()
                baseline = previous or published.get(source["id"])
                doc = finish(
                    source, job["url"], job["season"], rules, job["fingerprint"], baseline, now
                )
                write_json(job["path"], doc)
                row |= {"ok": True, "error": None, "rules": len(rules), "last_success_at": now}
                print(f"OK {source['id']}: {len(rules)} rules, season {doc['season']}")
            except Exception as e:  # noqa: BLE001 - Reported below and in status.json.
                fallback = "SPLIT_FAILED" if isinstance(e, SplitError) else "EXTRACT_FAILED"
                code = getattr(e, "code", fallback)
                row |= {
                    "ok": False,
                    "error": code,
                    "rules": len(previous["rules"]) if previous else 0,
                    "last_success_at": previous["checked_at"] if previous else None,
                }
                print(f"FAILED {source['id']}: {code}: {e}", file=sys.stderr)
            status.append(row)
    finally:
        if own_pool:
            pool.shutdown()
    write_json(cache / "status.json", {"run_at": now, "documents": status})
    return 0 if all(r["ok"] for r in status) else 1


if __name__ == "__main__":
    sys.exit(main())

"""Polite public retrieval. An HTTP 200 is never trusted without checking the content."""

import re
import time
from urllib.parse import urljoin, urlsplit

import httpx
from bs4 import BeautifulSoup

ALLOWED_HOSTS = {
    "www.playoba.ca",
    "digitalshift-assets.sfo2.cdn.digitaloceanspaces.com",
}
MAX_BYTES = 25 * 1024 * 1024
MAX_REDIRECTS = 5
MAX_WAIT = 60
RETRIES = 3
USER_AGENT = "rules-index-collector/0.1"


class CollectError(Exception):
    def __init__(self, code: str, detail: str):
        super().__init__(f"{code}: {detail}")
        self.code = code


class Fetcher:
    def __init__(self, transport=None, sleep=time.sleep):
        self.client = httpx.Client(
            transport=transport, timeout=30, headers={"User-Agent": USER_AGENT}
        )
        self.sleep = sleep
        self.started = False

    def get(self, url: str) -> bytes:
        for _ in range(MAX_REDIRECTS + 1):
            parts = urlsplit(url)
            if parts.scheme != "https" or parts.hostname not in ALLOWED_HOSTS:
                raise CollectError("HOST_NOT_ALLOWED", str(parts.hostname))
            status, headers, body = self._request(url)
            if status in (301, 302, 303, 307, 308):
                url = urljoin(url, headers.get("location", ""))
                if re.search(r"/(login|sign-?in)\b", url, re.IGNORECASE):
                    raise CollectError("AUTH_REQUIRED", "redirected to a sign-in page")
                continue
            return body
        raise CollectError("TRANSIENT_ERROR", "too many redirects")

    def _request(self, url: str):
        failure = CollectError("TRANSIENT_ERROR", "no attempt made")
        for attempt in range(RETRIES):
            if self.started:
                self.sleep(1)
            self.started = True
            wait = 2 ** (attempt + 1)
            try:
                with self.client.stream("GET", url) as r:
                    status = r.status_code
                    if status < 400:
                        body = bytearray()
                        for chunk in r.iter_bytes():
                            body += chunk
                            if len(body) > MAX_BYTES:
                                raise CollectError("TOO_LARGE", "size limit exceeded")
                        return status, r.headers, bytes(body)
                    retry_after = r.headers.get("retry-after", "")
            except httpx.TransportError as e:
                failure = CollectError("TRANSIENT_ERROR", type(e).__name__)
            else:
                known = {401: "AUTH_REQUIRED", 403: "FORBIDDEN", 404: "NOT_FOUND", 410: "NOT_FOUND"}
                if status in known:
                    raise CollectError(known[status], f"HTTP {status}")
                if status != 429 and status < 500:
                    raise CollectError("UNKNOWN_FAILURE", f"HTTP {status}")
                code = "RATE_LIMITED" if status == 429 else "TRANSIENT_ERROR"
                failure = CollectError(code, f"HTTP {status}")
                if retry_after.isdigit():
                    if int(retry_after) > MAX_WAIT:
                        raise failure  # Server wants a long pause: try again next run.
                    wait = max(wait, int(retry_after))
            if attempt < RETRIES - 1:
                self.sleep(wait)
        raise failure

    def get_pdf(self, url: str) -> bytes:
        body = self.get(url)
        if b"%PDF-" not in body[:1024]:
            raise CollectError("UNEXPECTED_CONTENT", "response is not a PDF")
        return body


def _split_year(label: str) -> tuple[str, str | None]:
    text = re.sub(r"\s+", " ", label).strip()
    m = re.match(r"(20\d\d)\s+(.*)", text)
    return (m[2].casefold(), m[1]) if m else (text.casefold(), None)


def find_link(html: bytes, page_url: str, label: str) -> tuple[str, str | None]:
    """Find the document by its label, ignoring a leading year. Newest year wins."""
    wanted = _split_year(label)[0]
    found = {}
    for a in BeautifulSoup(html, "html.parser").find_all("a", href=True):
        text, year = _split_year(a.get_text(" "))
        if text == wanted:
            found[urljoin(page_url, a["href"])] = year
    if not found:
        raise CollectError("LINK_MISSING", f"no link labelled '{label}'")
    newest = max(y or "" for y in found.values())
    urls = [u for u, y in found.items() if (y or "") == newest]
    if len(urls) > 1:
        raise CollectError("LINK_AMBIGUOUS", f"{len(urls)} links labelled '{label}'")
    return urls[0], newest or None

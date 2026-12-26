"""Read a fixed public wire. Scope, prompts and private activity never enter a request."""

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from html import unescape
from html.parser import HTMLParser
from http.client import HTTPException
from textwrap import shorten
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET


FEEDS = {
    "ai": {
        "Claude Code": "https://github.com/anthropics/claude-code/releases.atom",
        "Claude Platform": "https://platform.claude.com/docs/en/release-notes/feed.xml",
        "Codex": "https://developers.openai.com/codex/changelog/rss.xml",
        "OpenAI": "https://openai.com/news/rss.xml",
        "Gemini": "https://blog.google/products-and-platforms/products/gemini/rss/",
    },
    "world": {
        "BBC World": "https://feeds.bbci.co.uk/news/world/rss.xml",
        "The Guardian": "https://www.theguardian.com/world/rss",
    },
    "tech": {"BBC Technology": "https://feeds.bbci.co.uk/news/technology/rss.xml"},
    "science": {
        "BBC Science": "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
        "NASA": "https://www.nasa.gov/news-release/feed/",
    },
}


class Excerpt(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def handle_endtag(self, tag):
        if tag in ("li", "p", "div", "h2", "h3"):
            self.parts.append(" ")


def item_story(item, source, name, cutoff):
    iso = item.findtext("{*}published") or item.findtext("{*}updated")
    try:
        when = (datetime.fromisoformat(iso.replace("Z", "+00:00")) if iso
                else parsedate_to_datetime(item.findtext("pubDate") or ""))
        if not when.tzinfo or not cutoff - timedelta(days=7) < when <= cutoff:
            return
        link = (item.findtext("link") or next((node.get("href") for node in item.findall("{*}link")
                if node.get("rel", "alternate") == "alternate"), "") or "").strip()
        url = urlsplit(link)
    except (ValueError, OverflowError, TypeError):
        return
    host = urlsplit(FEEDS[source][name]).netloc
    allowed = {host, host.removeprefix("www.")}
    if host == "feeds.bbci.co.uk":
        allowed = {"www.bbc.co.uk", "www.bbc.com"}
        link = link.split("?at_medium=RSS")[0]
    if name == "NASA":
        allowed.add("science.nasa.gov")
    if url.scheme != "https" or url.netloc not in allowed or len(link) > 2048:
        return

    title = " ".join(unescape(item.findtext("{*}title") or "").split())
    body = (item.findtext("{*}encoded") or item.findtext("description")
            or item.findtext("{*}content") or item.findtext("{*}summary") or "")
    first = re.search(r"<(?:li|p)\b[^>]*>(.*?)</(?:li|p)>", body, re.S | re.I)
    excerpt = Excerpt()
    excerpt.feed(first[1] if first else body)
    excerpt.close()
    text = " ".join("".join(excerpt.parts).split())
    text = re.sub(r"\s*\(#[\d, #]+\)", "", text)
    if name == "Claude Platform":
        title = "Claude Platform update"
    if name == "Claude Code":
        title = f"Claude Code {title}"
    if not title or not text or text.lower().startswith("bug fixes and reliability improvements"):
        return
    return {"source": source, "byline": name, "date": when.astimezone(cutoff.tzinfo).date().isoformat(),
            "title": shorten(title, 138, placeholder="…"), "text": shorten(text, 280, placeholder="…"), "url": link}


def read_feed(source, name, cutoff):
    request = Request(FEEDS[source][name], headers={"User-Agent": "Dayprint/1.0"})
    parser = ET.XMLPullParser()
    stories = []
    count = 0
    with urlopen(request, timeout=8) as response:
        # Some release feeds contain years of entries. Stop at 24 items or 4 MiB.
        for _ in range(128):
            chunk = response.read(32768)
            if not chunk:
                parser.close()
                break
            parser.feed(chunk)
            for _, item in parser.read_events():
                if item.tag.split("}")[-1] not in {"entry", "item"}:
                    continue
                count += 1
                story = item_story(item, source, name, cutoff)
                if story:
                    stories.append(story)
                item.clear()
                if count == 24:
                    return stories
    if not count:
        raise ValueError("No RSS or Atom entries")
    return stories


def gather(sources, cutoff, focus, seen, repeats):
    topics = [source for source in sources if source in FEEDS]
    common = "and are as at be by for from has have in is it me my new of on or that the this to with".split()
    matches = set(re.findall(r"\w{2,}", focus.casefold())).difference(common)

    def priority(story):
        text = " ".join(story[k] for k in ("source", "byline", "title", "text"))
        words = set(re.findall(r"\w+", text.casefold()))
        return story["url"] not in repeats, len(matches & words), story["date"]

    buckets = {source: [] for source in topics}
    health = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        jobs = [(source, name, pool.submit(read_feed, source, name, cutoff))
                for source in topics for name in FEEDS[source]]
        for source, name, job in jobs:
            try:
                stories = [s for s in job.result() if s["url"] not in seen]
            except (OSError, ValueError, HTTPException, LookupError, ET.ParseError):
                health[name] = "unavailable"
                continue
            health[name] = "read" if stories else "quiet"
            buckets[source].extend(stories)

    # Give each desk a place before filling the remaining columns. Vary the bylines.
    for bucket in buckets.values():
        bucket.sort(key=priority, reverse=True)
    picked, bylines, headlines = [], set(), set()
    while len(picked) < 7:
        choices = []
        for bucket in buckets.values():
            fresh = [s for s in bucket if s["url"] not in seen and s["title"] not in headlines]
            if fresh:
                choices.append(next((s for s in fresh if s["byline"] not in bylines), fresh[0]))
        if not choices:
            break
        for story in sorted(choices, key=priority, reverse=True):
            if story["url"] in seen or story["title"] in headlines or len(picked) >= 7:
                continue
            picked.append(story)
            bylines.add(story["byline"])
            seen.add(story["url"])
            headlines.add(story["title"])
    return {"stories": picked, "feeds": health}

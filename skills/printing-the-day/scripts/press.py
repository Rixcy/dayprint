"""Consent, edition planning and the local, text-only archive."""

import json
import os
import sqlite3
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from wire import FEEDS, gather


HOME = Path(os.environ.get("DAYPRINT_HOME", "~/.dayprint")).expanduser().resolve()
PRIVATE = ("github", "slack", "notion", "calendar", "threads", "other")
ACTIONS = ("update", "new", "tomorrow", "daily")
PLATES = ("train", "dish", "beacon")


def connect():
    HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(HOME / "press.sqlite3")
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, revision INTEGER, data TEXT);
        CREATE TABLE IF NOT EXISTS editions (
            id INTEGER PRIMARY KEY, day TEXT, edition INTEGER, revision INTEGER, preview INTEGER,
            data TEXT, UNIQUE (day, edition)
        );
    """)
    return db


def string(value, limit, name, required=True):
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise ValueError(f"Check {name} (up to {limit} characters).")
    return value.strip()


def paper_style(config):
    layout = config.get("layout")
    if layout not in ("broadsheet", "magazine", "comic", "brief", "custom"):
        raise ValueError("Choose a layout.")
    clean = {"title": string(config.get("title"), 40, "paper name"), "layout": layout}
    if layout == "custom":
        custom = config.get("custom")
        options = {"mast": ("blackletter", "serif", "sans"), "lead": ("split", "cover", "compact"),
                   "ink": ("blue", "red", "green", "black", "plum"), "columns": (1, 2, 3)}
        if (not isinstance(custom, dict) or type(custom.get("columns")) is not int
                or any(custom.get(k) not in v for k, v in options.items())):
            raise ValueError("Choose a nameplate, lead layout, ink and column count.")
        clean["custom"] = {key: custom[key] for key in options}
    return clean


def save(db, config):
    if not isinstance(config, dict):
        raise ValueError("Expected a setup object.")
    sources = config.get("sources")
    if not sources or not isinstance(sources, dict) or set(sources) - FEEDS.keys() - set(PRIVATE):
        raise ValueError("Choose at least one listed source.")
    zone = string(config.get("timezone"), 80, "time zone")
    try:
        ZoneInfo(zone)
    except (ValueError, ZoneInfoNotFoundError):
        raise ValueError("Choose a time zone from the list.") from None
    window = config.get("window")
    if window not in ("today", "yesterday"):
        raise ValueError("Choose a day to review.")
    clean = {
        **paper_style(config), "timezone": zone, "window": window,
        "focus": string(config.get("focus", ""), 500, "editorial notes", False),
        "sources": {s: string(scope, 250, f"{s} scope") if s in PRIVATE else "" for s, scope in sources.items()},
    }
    with db:
        db.execute("""INSERT INTO settings VALUES (1, 1, ?)
                      ON CONFLICT(id) DO UPDATE SET data = excluded.data, revision = revision + 1""",
                   (json.dumps(clean),))


def issue(db, issue_id=None):
    row = db.execute("SELECT id, day, edition, data FROM editions WHERE id = ? OR ? IS NULL ORDER BY id DESC LIMIT 1",
                     (issue_id, issue_id)).fetchone()
    if not row:
        raise ValueError("No such edition. Print a paper first.")
    return {"id": row["id"], "day": row["day"], "edition": row["edition"], **json.loads(row["data"])}


def plan(db, action=None, now=None):
    settings = db.execute("SELECT revision, data FROM settings WHERE id = 1").fetchone()
    if not settings:
        return {"state": "setup"}
    config = json.loads(settings["data"])
    zone = ZoneInfo(config["timezone"])
    local = (now or datetime.now(timezone.utc)).astimezone(zone)
    preview = action == "tomorrow"
    day = local.date() + timedelta(days=int(preview))
    previous = db.execute("SELECT id, edition, revision, preview FROM editions WHERE day = ? ORDER BY edition DESC LIMIT 1",
                          (day.isoformat(),)).fetchone()
    info = {"day": day.isoformat(), "config": config}
    if action is not None and action not in ACTIONS:
        raise ValueError("Choose update, new, tomorrow or daily.")
    if action == "update" and not previous:
        raise ValueError("There is no paper to update. Print a new edition.")
    if previous and action is None:
        return {**info, "state": "choose", "latest": previous["id"], "choices": ["update", "new", "tomorrow"]}
    if previous and action == "daily" and not previous["preview"]:
        return {**info, "state": "skipped", "latest": previous["id"]}

    replacing = action == "update"
    number = previous["edition"] + int(not replacing) if previous else 1
    revision = previous["revision"] + 1 if replacing else 1
    start = datetime.combine(day, time.min, zone)
    if not preview and config["window"] == "yesterday":
        start -= timedelta(days=1)
    end = start + timedelta(days=1) if preview else min(local, start + timedelta(days=1))
    return {
        **info, "state": "ready", "edition": number, "preview": preview,
        "target": f"{day}.{number}.{revision}.{settings['revision']}.{int(preview)}",
        "replace": previous["id"] if replacing else None,
        "as_of": local.isoformat(timespec="seconds"),
        "work": {"from": start.isoformat(), "until": end.isoformat(), "plans_only": preview},
    }


def public_wire(db, job):
    seen, repeats = set(), set()
    day = date.fromisoformat(job["day"])
    rows = db.execute("SELECT day, data FROM editions WHERE day BETWEEN ? AND ? AND id != ?",
                      ((day - timedelta(days=7)).isoformat(), job["day"], job["replace"] or 0))
    for row in rows:
        # A second printing can reuse today's stories if the wire is quiet.
        links = repeats if row["day"] == job["day"] else seen
        links.update(s["url"] for s in json.loads(row["data"])["stories"] if s["source"] in FEEDS)
    cfg = job["config"]
    return gather(cfg["sources"].keys(), datetime.fromisoformat(job["as_of"]), cfg["focus"], seen, repeats)


def story_rows(draft):
    rows = draft.get("stories")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 10 or not all(isinstance(s, dict) for s in rows):
        raise ValueError("Supply 1 to 10 stories or try the feeds again later.")
    return rows


def credit(raw, required=True):
    if not isinstance(raw, dict):
        raise ValueError("Expected a credit with a byline and URL.")
    url = string(raw.get("url", ""), 2048, "source link", required)
    if url:
        parsed = urlsplit(url)
        if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
                or "\\" in url or any(c.isspace() for c in url)):
            raise ValueError("Use an HTTPS permalink without credentials.")
    return {"url": url, "byline": string(raw.get("byline", ""), 65, "byline", required)}


def attribution(raw, today, *, public):
    stamp = string(raw.get("date", ""), 10, "publication date", public)
    if stamp:
        published = date.fromisoformat(stamp)
        if published.isoformat() != stamp or not 0 <= (today - published).days <= 7:
            raise ValueError("Use a YYYY-MM-DD source date within the week ending on the issue's cutoff date.")
    return {
        **credit(raw, public), "date": stamp,
        "note": string(raw.get("note", ""), 220, "reading tip", False),
    }


def supplied_issue(draft):
    """Typeset another app's clippings without opening or populating a reader's archive."""
    if not isinstance(draft, dict):
        raise ValueError("Expected a JSON object with title, day and stories.")
    stamp = string(draft.get("day"), 10, "issue date")
    day = date.fromisoformat(stamp)
    if day.isoformat() != stamp:
        raise ValueError("Use YYYY-MM-DD for the issue date.")
    art = draft.get("art", "train")
    if art not in PLATES:
        raise ValueError("Choose train, dish or beacon for the illustration.")
    stories = []
    for raw in story_rows(draft):
        story = {
            **attribution(raw, day, public=True),
            "section": string(raw.get("section"), 40, "section"),
            "title": string(raw.get("title"), 400, "headline"),
            "text": string(raw.get("text", ""), 600, "story", False),
        }
        if "via" in raw:
            story["via"] = credit(raw["via"])
        stories.append(story)
    return {"paper": paper_style({"layout": "broadsheet", **draft}), "day": stamp,
            "id": day.timetuple().tm_yday, "edition": 1, "art": art, "stories": stories}


def publish(db, action=None, draft=None, now=None):
    job = plan(db, action, now)
    if job["state"] != "ready":
        return {k: v for k, v in job.items() if k != "config"}
    cfg = job["config"]
    sources = cfg["sources"]
    automatic = draft is None
    if automatic:
        if not FEEDS.keys() & sources.keys():
            raise ValueError("Your sources need your agent. Ask it to print your Dayprint.")
        draft = public_wire(db, job)
    elif not isinstance(draft, dict) or draft.get("target") != job["target"]:
        raise ValueError("The edition or setup changed. Get a fresh brief before printing.")

    today = date.fromisoformat(job["as_of"][:10])
    stories = []
    for raw in story_rows(draft):
        source = raw.get("source")
        if not isinstance(source, str) or source not in sources:
            raise ValueError("Each story must use an enabled source ID. Check your brief.")
        stories.append({"source": source, **attribution(raw, today, public=source in FEEDS),
                        "title": string(raw.get("title"), 140, "headline"),
                        "text": string(raw.get("text"), 600, "story")})
    covered = {s["source"] for s in stories}
    if job["replace"]:
        old = issue(db, job["replace"])
        if any(s["source"] in PRIVATE and s["source"] not in covered for s in old["stories"]):
            raise ValueError("That update would drop private coverage. Use your agent or make a separate edition.")

    quiet = draft.get("quiet", [])
    if not isinstance(quiet, list) or any(not isinstance(s, str) or s not in sources or s in covered for s in quiet):
        raise ValueError("Only mark an enabled source quiet when it has no stories.")
    health = {}
    for source in sources:
        if source in covered:
            health[source] = "read"
        elif automatic and source in PRIVATE:
            health[source] = "agent required"
        elif source in quiet or (automatic and any(draft["feeds"].get(name) != "unavailable" for name in FEEDS[source])):
            health[source] = "quiet"
        else:
            health[source] = "unavailable"
    allowed_feeds = {name for s in sources for name in FEEDS.get(s, {})}
    feeds = draft.get("feeds", {})
    if not isinstance(feeds, dict) or any(k not in allowed_feeds or v not in ("read", "quiet", "unavailable")
                                         for k, v in feeds.items()):
        raise ValueError("Use only feed statuses returned by the brief.")
    art = draft.get("art")
    if art is None:
        art = {"ai": "dish", "science": "dish", "world": "beacon"}.get(stories[0]["source"], "train")
        last = db.execute("SELECT data FROM editions ORDER BY id DESC LIMIT 1").fetchone()
        if last and art == json.loads(last[0])["art"] and not job["replace"]:
            art = PLATES[(PLATES.index(art) + 1) % len(PLATES)]
    if art not in PLATES:
        raise ValueError("Choose train, dish or beacon for the illustration.")
    data = {
        "paper": {k: cfg[k] for k in ("title", "layout", "custom") if k in cfg},
        "preview": job["preview"], "printed": job["as_of"], "art": art,
        "stories": stories, "sources": health, "feeds": feeds,
    }
    # Never hold a lock during network requests. Check the target again under the write lock.
    with db:
        db.execute("BEGIN IMMEDIATE")
        if plan(db, action, now).get("target") != job["target"]:
            raise ValueError("Another printing or setup change intervened. Please refresh.")
        issue_id = job["replace"]
        if issue_id:
            db.execute("UPDATE editions SET data = ?, preview = 0, revision = revision + 1 WHERE id = ?",
                       (json.dumps(data), issue_id))
        else:
            issue_id = db.execute("INSERT INTO editions (day, edition, revision, preview, data) VALUES (?, ?, 1, ?, ?)",
                                  (job["day"], job["edition"], job["preview"], json.dumps(data))).lastrowid
    return {"state": "printed", "id": issue_id, "day": job["day"], "edition": job["edition"],
            "preview": job["preview"], "stories": len(stories), "sources": health}

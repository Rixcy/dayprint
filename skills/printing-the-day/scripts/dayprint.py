"""Dayprint's local browser, agent handoff and offline reader. Python 3.10+."""

import argparse
import base64
import html
import json
import mimetypes
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import webbrowser
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import available_timezones

import press


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
WEB = ROOT / "web"
MIME = {".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2"}


def asset(name):
    file = ASSETS / name
    return f"data:{MIME[file.suffix]};base64," + base64.b64encode(file.read_bytes()).decode()


def standalone(issue):
    css = re.sub(r'url\("assets/([\w.-]+)"\)', lambda m: f'url("{asset(m[1])}")',
                 (WEB / "paper.css").read_text(encoding="utf-8"))
    licenses = "\n".join(f.read_text(encoding="utf-8") for f in sorted(ASSETS.glob("*-OFL.txt")))
    script = (WEB / "paper.js").read_text(encoding="utf-8")
    data = json.dumps(issue).replace("<", "\\u003c")
    layout = issue["paper"]["layout"]
    if layout == "comic":
        illustrations = [f"panel-{i}" for i in range(1, len(issue["stories"]) + 1)]
    elif layout == "magazine":
        illustrations = [f'cover-{issue["art"]}']
    else:
        illustrations = [issue["art"]] if layout == "brief" else [issue["art"], "coffee"]
    images = json.dumps({key: asset(f"{key}.webp") for key in illustrations})
    title = html.escape(issue["paper"]["title"])
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'">
<title>{title} · {issue['day']}</title><style>{css}</style></head>
<body class="offline"><main class="reading"></main>
<script>{script}
document.querySelector('main').innerHTML = paperPage({data}, {images});</script>
<!-- Embedded typeface licences:\n{licenses} -->
</body></html>'''.encode()


def write_copy(issue, output, launch):
    path = Path(output).expanduser().absolute() if output else press.HOME / "latest.html"
    path.parent.mkdir(parents=True, exist_ok=True)
    page = standalone(issue)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(page)
    os.replace(f.name, path)
    if launch:
        webbrowser.open(path.as_uri())
    return str(path)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, body, mime="application/json", status=200, download=None):
        if mime == "application/json":
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        cache = "no-store" if self.path.startswith("/api/") else "no-cache"
        if status == 200 and self.path.startswith("/assets/"):
            cache = "private, max-age=300"
        self.send_header("Cache-Control", cache)
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "object-src 'none'; base-uri 'none'; form-action 'none'; "
                         "frame-ancestors 'self' https://ampcode.com")
        self.send_header("X-Amp-Review-Widget", "off")
        if download:
            self.send_header("Content-Disposition", f'attachment; filename="{download}"')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") not in self.server.hosts:
            return self.send({"error": "Unknown host"}, status=403)
        path = self.path.split("?")[0]
        if path in self.server.files:
            file = self.server.files[path]
            return self.send(file.read_bytes(), MIME.get(file.suffix) or mimetypes.guess_type(file.name)[0])
        with closing(press.connect()) as db:
            if path == "/api/state":
                archive = db.execute("SELECT id, day, edition, preview FROM editions ORDER BY day DESC, edition DESC")
                return self.send({**press.plan(db), "archive": [dict(row) for row in archive],
                                  "zones": self.server.zones, "tools": self.server.tools})
            match = re.fullmatch(r"/api/editions/(\d{1,12})(\.html)?", path)
            if match:
                try:
                    issue = press.issue(db, int(match[1]))
                except ValueError as err:
                    return self.send({"error": str(err)}, status=404)
                if match[2]:
                    name = f"dayprint-{issue['day']}-{issue['edition']}.html"
                    return self.send(standalone(issue), "text/html; charset=utf-8", download=name)
                return self.send(issue)
        self.send({"error": "Not found"}, status=404)

    def do_POST(self):
        if (self.headers.get("Host") not in self.server.hosts or self.headers.get("Origin") not in self.server.origins
                or self.headers.get_content_type() != "application/json"):
            return self.send({"error": "Save from the Dayprint window."}, status=403)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 16384:
                raise ValueError("Invalid form size.")
            data = json.loads(self.rfile.read(size))
            with closing(press.connect()) as db:
                if self.path == "/api/setup":
                    press.save(db, data)
                    return self.send({"saved": True})
                if self.path == "/api/print" and isinstance(data, dict):
                    action = data.get("action")
                    if action == "update" and press.plan(db).get("latest") != data.get("latest"):
                        raise ValueError("Today’s latest edition changed. Refresh before updating.")
                    return self.send(press.publish(db, action))
            self.send({"error": "Not found"}, status=404)
        except (ValueError, RecursionError) as err:
            self.send({"error": str(err)}, status=400)
        except (OSError, sqlite3.Error):
            self.send({"error": "Could not save locally. Check the Dayprint folder and try again."}, status=500)


def serve(args):
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        local = f"http://127.0.0.1:{server.server_port}"
        server.origins = {local, f"http://localhost:{server.server_port}"}
        if args.portal:
            public = urlsplit(os.environ.get("PUBLIC_URL", ""))
            if public.scheme != "https" or not public.netloc:
                raise ValueError("--portal requires the HTTPS PUBLIC_URL supplied by the host.")
            server.origins.add(f"https://{public.netloc}")
        server.hosts = {urlsplit(url).netloc for url in server.origins}
        server.files = {"/": WEB / "index.html"}
        for folder in (WEB, ASSETS):
            for file in folder.iterdir():
                if file.suffix in (*MIME, ".js", ".css", ".svg"):
                    server.files[("/assets/" if folder == ASSETS else "/") + file.name] = file
        server.zones = sorted(available_timezones())
        server.tools = {name: "Tool detected" for name in args.tools.split(",") if name in press.PRIVATE}
        if shutil.which("gh"):
            server.tools.setdefault("github", "CLI detected")
        url = local + ("/#setup" if args.setup else "/")
        print(f"Dayprint: {url}", flush=True)
        if not args.no_open and not args.portal:
            webbrowser.open(url)
        server.serve_forever()


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    web = commands.add_parser("serve", help="Open setup or read the archive in a local browser")
    web.add_argument("--port", type=int, default=0, help="Loopback port (default: choose a free port)")
    web.add_argument("--no-open", action="store_true", help="Print the address without opening a browser")
    web.add_argument("--setup", action="store_true", help="Open preferences even if an edition exists")
    web.add_argument("--portal", action="store_true", help="Also accept the host's HTTPS PUBLIC_URL")
    web.add_argument("--tools", default="", help="Comma-separated tool IDs detected by the host, never keys")
    brief = commands.add_parser("brief", help="Get setup, choice or an editorial brief as JSON")
    brief.add_argument("--wire", action="store_true", help="Include a shortlist from enabled public feeds")
    publish = commands.add_parser("print", help="Print from feeds or a JSON draft and save an offline copy")
    publish.add_argument("--from-agent", action="store_true", help="Use the agent's JSON on stdin instead of feeds")
    export = commands.add_parser("export", help="Rebuild a saved edition without contacting sources")
    export.add_argument("--id", type=int, help="Archive ID (default: last created)")
    commands.add_parser("render", help="Typeset supplied stories without setup, feeds or an archive",
                        description="Read JSON (title, day, stories) on stdin and write offline HTML to stdout. "
                                    "Each story needs section, title, byline, date and an HTTPS url.")
    for cmd in (brief, publish):
        cmd.add_argument("--action", choices=press.ACTIONS, help="Default: ask if today's paper already exists")
    for cmd in (publish, export):
        cmd.add_argument("--output", help="Offline HTML path (default: latest.html in the Dayprint folder)")
        cmd.add_argument("--open", action="store_true", help="Open the result in your browser")
    args = parser.parse_args()
    if args.command == "serve":
        return serve(args)
    if args.command == "render":
        issue = press.supplied_issue(json.load(sys.stdin.buffer))
        sys.stdout.buffer.write(standalone(issue))
        return
    with closing(press.connect()) as db:
        if args.command == "brief":
            result = press.plan(db, args.action)
            if args.wire and result["state"] == "ready":
                result["wire"] = press.public_wire(db, result)
        elif args.command == "print":
            draft = None
            if args.from_agent:
                draft = json.load(sys.stdin)
                if not isinstance(draft, dict):
                    raise ValueError("Expected a JSON draft with target and stories.")
            result = press.publish(db, args.action, draft)
        else:
            result = {"state": "exported", "id": args.id}
        if result["state"] in ("printed", "exported"):
            edition = press.issue(db, result["id"])
            result["id"] = edition["id"]
            result["file"] = write_copy(edition, args.output, args.open)
        print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, sqlite3.Error, RecursionError) as err:
        sys.exit(f"Dayprint: {err}")
    except KeyboardInterrupt:
        pass

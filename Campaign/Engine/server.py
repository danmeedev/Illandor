"""Run the local Illandor playtest server with Python's standard library."""

import argparse
import json
import os
from pathlib import Path
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock

from game import GameError, apply, authorize, make_state, snapshot


ROOT = Path(__file__).resolve().parent
ASSETS = {
    "/": ("index.html", "text/html"),
    "/index.html": ("index.html", "text/html"),
    "/app.js": ("app.js", "text/javascript"),
    "/style.css": ("style.css", "text/css"),
}


def serve(host, port, path):
    lock = Lock()

    def save(state):
        path.parent.mkdir(parents=True, exist_ok=True)
        staging = path.with_suffix(path.suffix + ".tmp")
        staging.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        staging.replace(path)

    if path.exists():
        state = json.loads(path.read_text(encoding="utf-8"))
    else:
        state = make_state()
        save(state)

    class Handler(BaseHTTPRequestHandler):
        def reply(self, payload, status=200, content_type="application/json"):
            self.send_response(status)
            self.send_header("Content-Type", content_type + "; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(payload)

        def json_reply(self, payload, status=200):
            self.reply(json.dumps(payload).encode(), status)

        def do_GET(self):
            if self.path in ASSETS:
                name, content_type = ASSETS[self.path]
                self.reply((ROOT / "web" / name).read_bytes(), content_type=content_type)
            elif self.path == "/api/state":
                self.api()
            else:
                self.json_reply({"error": "Page not found."}, 404)

        def do_POST(self):
            if self.path == "/api/command":
                self.api(write=True)
            else:
                self.json_reply({"error": "Page not found."}, 404)

        def log_message(self, format, *args):
            if self.path not in {"/api/state", "/api/command"}:
                super().log_message(format, *args)

        def api(self, write=False):
            nonlocal state
            with lock:
                try:
                    actor = authorize(state, self.headers.get("X-Table-Key"))
                except GameError as error:
                    self.json_reply({"error": str(error)}, 401)
                    return
                try:
                    if write:
                        size = int(self.headers.get("Content-Length", "0"))
                        if not 0 < size <= 16000:
                            raise GameError("Command is missing or too large.")
                        data = json.loads(self.rfile.read(size))
                        updated = apply(state, actor, data)
                        save(updated)
                        state = updated
                    view = snapshot(state, actor)
                    if actor == "dm":
                        view["join_origin"] = join_origin
                    self.json_reply(view)
                except (ValueError, TypeError, UnicodeError) as error:
                    self.json_reply({"error": str(error)}, 400)
                except OSError:
                    self.json_reply({"error": "Could not save this change. Try again."}, 500)

    with ThreadingHTTPServer((host, port), Handler) as httpd:
        actual_port = httpd.server_address[1]
        join_origin = f"http://localhost:{actual_port}"
        if host == "0.0.0.0":
            try:
                with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
                    probe.connect(("192.0.2.1", 80))
                    join_origin = f"http://{probe.getsockname()[0]}:{actual_port}"
            except OSError:
                pass
        elif host not in {"127.0.0.1", "localhost"}:
            join_origin = f"http://{host}:{actual_port}"
        print(f"DM screen: http://localhost:{actual_port}/#{state['dm_key']}", flush=True)
        print(f"Player links use {join_origin}. Open the DM screen to copy them.", flush=True)
        print(f"Campaign record: {path}", flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1", help="Use 0.0.0.0 for laptops on your local network.")
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--state", type=Path, default=Path(os.environ.get("LOCALAPPDATA", Path.home())) /
                        "Illandor" / "table-state.json")
    args = parser.parse_args()
    serve(args.host, args.port, args.state.resolve())

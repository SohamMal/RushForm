"""Local two-browser race launcher. Python standard library only."""
import json
import re
import threading
import time
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

rooms = {}
changed = threading.Condition()
route = re.compile(r"/_race/([a-f0-9]{24})/(host|guest)$")


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        pass

    def reply(self, status, body=None):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/_race/"):
            return self.race(None)
        return super().do_GET()

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 65536:
                return self.reply(400)
            messages = json.loads(self.rfile.read(size))
            if not isinstance(messages, list) or len(messages) > 32 or any(
                not isinstance(m, str) or len(m) > 2048 for m in messages
            ):
                return self.reply(400)
        except (ValueError, UnicodeError):
            return self.reply(400)
        return self.race(messages)

    def race(self, messages):
        match = route.fullmatch(self.path)
        token = self.headers.get("X-Race-Token", "")
        origin = self.headers.get("Origin")
        if not match or not re.fullmatch("[a-f0-9]{32}", token):
            return self.reply(400)
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}" or (
            origin and urlsplit(origin).netloc != self.headers["Host"]
        ):
            return self.reply(403)
        room_id, side = match.groups()
        other = "guest" if side == "host" else "host"
        with changed:
            now = time.monotonic()
            for key in list(rooms):
                if all(now - p["seen"] > 120 for p in rooms[key].values()):
                    del rooms[key]
            if room_id not in rooms and (side != "host" or messages is not None):
                return self.reply(404)
            room = rooms.setdefault(room_id, {})
            if side not in room and messages is not None:
                return self.reply(403)
            player = room.setdefault(side, {"token": token, "seen": now, "queue": []})
            if player["token"] != token:
                return self.reply(409)
            player["seen"] = now
            if messages is not None:
                if other not in room or len(room[other]["queue"]) + len(messages) > 256:
                    return self.reply(409)
                room[other]["queue"].extend(messages)
                changed.notify_all()
                body = {}
            else:
                if other in room and not player["queue"]:
                    changed.wait_for(lambda: bool(player["queue"]), timeout=1)
                body = {"connected": other in room,
                        "lost": other in room and time.monotonic() - room[other]["seen"] > 20,
                        "messages": player["queue"]}
                player["queue"] = []
        self.reply(200, body)


if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    if (root / "dist/index.html").exists():
        root = root / "dist"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(root))) as server:
        url = f"http://127.0.0.1:{server.server_port}/?duel=new&transport=local"
        print("Local multiplayer on this computer. Keep this window open.\n" + url, flush=True)
        webbrowser.open(url)
        server.serve_forever()

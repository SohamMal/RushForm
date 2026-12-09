"""Serve the Apex GP 2.0 production build (dist/) on a free loopback port and open the browser.

Build first with `npm run build` (requires Node.js). Players without Node can use a copied dist/.
The legacy prototype is kept in legacy/ and can still be served with legacy/launch.py.
"""
from functools import partial
from http.server import ThreadingHTTPServer
from multiplayer import Handler as MultiplayerHandler
from pathlib import Path
import sys
import webbrowser


class Handler(MultiplayerHandler):
    extensions_map = {**MultiplayerHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript",
                      ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".json": "application/json"}

    def log_message(self, *_args):
        pass


def main():
    root = Path(__file__).resolve().parent / "dist"
    if not (root / "index.html").exists():
        print("No production build found at", root)
        print("Build it first:  npm install  then  npm run build")
        sys.exit(1)
    serve = partial(Handler, directory=str(root))
    with ThreadingHTTPServer(("127.0.0.1", 0), serve) as server:
        url = f"http://127.0.0.1:{server.server_port}/?transport=local"
        print(f"Apex GP 2.0 is serving at {url}\nKeep this window open while playing.", flush=True)
        webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

"""Open the archived sampler and its bundled translation worker over loopback."""

import argparse
import functools
import http.server
from pathlib import Path
import webbrowser


class Assets(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def list_directory(self, path):
        return self.send_error(404)

    def log_message(self, format, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-browser", action="store_true", help="Print the local URL only")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1] / "archive" / "extras" / "daughter"
    if not (root / "index.html").is_file():
        raise SystemExit("This checkout does not include the private research archive.")
    handler = functools.partial(Assets, directory=str(root))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/index.html"
        print(url, flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

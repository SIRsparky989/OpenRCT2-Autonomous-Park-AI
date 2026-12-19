"""Public read-only release version endpoint for SIRsparky989's OpenRCT2 plugins.

WSGI application, Python 3.10+, standard library only. No credentials. No downloads.
"""
import contextlib
import fcntl
import json
import logging
import os
from pathlib import Path
import re
import tempfile
import time
from urllib import error, request

REPOSITORIES = {
    "/parkai.php": "SIRsparky989/OpenRCT2-Autonomous-Park-AI",
    "/touch.php": "SIRsparky989/OpenRCT2-Touch-Mod",
    "/benchwarmer.php": "SIRsparky989/OpenRCT2-Benchwarmer-Extended-",
}
VERSION_PATTERN = re.compile(r"v?(\d{1,6}\.\d{1,6}\.\d{1,6})", flags=re.I)
CACHE_DIR = Path.home() / ".rct2-release-gateway-cache"
TTL_SECONDS = 600
RETRY_SECONDS = 120
FETCH_TIMEOUT = 2.5
MAX_JSON = 1024 * 1024
LOG = logging.getLogger("rct2-release-gateway")


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = request.build_opener(NoRedirect())


def parse_version(value):
    if not isinstance(value, str):
        return None
    match = VERSION_PATTERN.fullmatch(value.strip())
    return match.group(1) if match else None


def fetch_version(repository):
    # Always query a fixed GitHub HTTPS endpoint; never accept a URL from a client.
    req = request.Request(
        "https://api.github.com/repos/" + repository + "/releases/latest",
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "SIRsparky989-OpenRCT2-Release-Gateway/1.0",
            "X-GitHub-Api-Version": "2022-11-28",
        },
        method="GET",
    )
    with OPENER.open(req, timeout=FETCH_TIMEOUT) as response:
        if response.status != 200:
            raise ValueError("unexpected upstream status")
        raw = response.read(MAX_JSON + 1)
    if len(raw) > MAX_JSON:
        raise ValueError("upstream JSON too large")
    release = json.loads(raw)
    if not isinstance(release, dict) or release.get("draft") or release.get("prerelease"):
        raise ValueError("not a public stable release")
    version = parse_version(release.get("tag_name"))
    if version is None:
        raise ValueError("invalid release tag")
    return version


def read_cache(path):
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(value, dict):
            return value
    except (OSError, ValueError):
        pass
    return {}


def write_cache(path, value):
    fd, filename = tempfile.mkstemp(prefix=".cache-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(value, file, separators=(",", ":"))
        os.replace(filename, path)
    finally:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(filename)


def usable(data, now):
    version = parse_version(data.get("version"))
    checked = data.get("checked", 0)
    if version and isinstance(checked, (int, float)) and 0 <= now - checked < TTL_SECONDS:
        return version
    return None


def get_version(path, repository):
    CACHE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    name = path.removeprefix("/").removesuffix(".php")
    cachefile = CACHE_DIR / (name + ".json")
    lockfile = CACHE_DIR / (name + ".lock")
    now = time.time()
    data = read_cache(cachefile)
    fresh = usable(data, now)
    if fresh:
        return fresh
    retry_at = data.get("retry_at", 0)
    if isinstance(retry_at, (int, float)) and now < retry_at:
        return None
    with lockfile.open("a", encoding="utf-8") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            # Another WSGI worker is refreshing: do not hammer GitHub or block sockets.
            return usable(read_cache(cachefile), time.time())
        try:
            now = time.time()
            data = read_cache(cachefile)
            fresh = usable(data, now)
            if fresh:
                return fresh
            retry_at = data.get("retry_at", 0)
            if isinstance(retry_at, (int, float)) and now < retry_at:
                return None
            try:
                version = fetch_version(repository)
            except (OSError, ValueError, error.URLError):
                LOG.warning("GitHub release unavailable for %s", repository)
                write_cache(cachefile, {"retry_at": time.time() + RETRY_SECONDS})
                return None
            write_cache(cachefile, {"version": version, "checked": time.time()})
            return version
        finally:
            fcntl.flock(lock, fcntl.LOCK_UN)


def respond(start_response, status, message, head=False):
    body = message.encode("ascii")
    headers = [
        ("Content-Type", "text/plain; charset=us-ascii"),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
    ]
    if status.startswith("405"):
        headers.append(("Allow", "GET, HEAD"))
    if status.startswith("503"):
        headers.append(("Retry-After", str(RETRY_SECONDS)))
    start_response(status, headers)
    return [b"" if head else body]


def application(environ, start_response):
    method = environ.get("REQUEST_METHOD", "GET")
    head = method == "HEAD"
    if method not in ("GET", "HEAD"):
        return respond(start_response, "405 Method Not Allowed", "method not allowed\n")
    path = environ.get("PATH_INFO", "/")
    if environ.get("QUERY_STRING"):
        return respond(start_response, "400 Bad Request", "query not supported\n", head)
    if path == "/health":
        return respond(start_response, "200 OK", "ok\n", head)
    repository = REPOSITORIES.get(path)
    if repository is None:
        return respond(start_response, "404 Not Found", "not found\n", head)
    try:
        version = get_version(path, repository)
    except OSError:
        LOG.exception("Version cache unavailable")
        version = None
    if version is None:
        return respond(start_response, "503 Service Unavailable", "version unavailable\n", head)
    return respond(start_response, "200 OK", version + "\n", head)


if __name__ == "__main__":
    import threading
    from socketserver import ThreadingMixIn
    from wsgiref.simple_server import WSGIServer, WSGIRequestHandler, make_server

    class GatewayServer(ThreadingMixIn, WSGIServer):
        daemon_threads = True
        _slots = threading.BoundedSemaphore(12)

        def get_request(self):
            sock, address = super().get_request()
            sock.settimeout(8)
            return sock, address

        def process_request(self, sock, address):
            if not self._slots.acquire(blocking=False):
                self.shutdown_request(sock)
                return
            try:
                super().process_request(sock, address)
            except BaseException:
                self._slots.release()
                raise

        def process_request_thread(self, sock, address):
            try:
                super().process_request_thread(sock, address)
            finally:
                self._slots.release()

    # Fixed port normally, with PORT override for Railway.
    port = int(os.environ.get("PORT", "8080"))
    logging.basicConfig(level=logging.INFO)
    with make_server("0.0.0.0", port, application,
                     server_class=GatewayServer,
                     handler_class=WSGIRequestHandler) as server:
        LOG.info("Listening on port %d", port)
        server.serve_forever()

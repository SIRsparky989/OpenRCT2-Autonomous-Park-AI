import io
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import URLError
import gateway


def invoke(path, method="GET", query=""):
    result = {}
    def start_response(status, headers):
        result["status"] = status
        result["headers"] = dict(headers)
    body = b"".join(gateway.application({
        "REQUEST_METHOD": method, "PATH_INFO": path, "QUERY_STRING": query
    }, start_response))
    return result["status"], result["headers"], body


class Tests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        p = patch.object(gateway, "CACHE_DIR", Path(self.temp.name))
        p.start()
        self.addCleanup(p.stop)

    def test_exact_repo_paths(self):
        self.assertEqual(len(gateway.REPOSITORIES), 3)
        for path, repo in gateway.REPOSITORIES.items():
            with patch.object(gateway, "fetch_version", return_value="0.20.17") as fetch:
                status, headers, body = invoke(path)
                self.assertEqual(status, "200 OK")
                self.assertEqual(body, b"0.20.17\n")
                self.assertEqual(int(headers["Content-Length"]), len(body))
                self.assertEqual(headers["Cache-Control"], "no-store")
                fetch.assert_called_once_with(repo)

    def test_health(self):
        self.assertEqual(invoke("/health")[2], b"ok\n")

    def test_reject_arbitrary_urls_and_queries(self):
        with patch.object(gateway, "fetch_version") as fetch:
            self.assertTrue(invoke("/https://example.com")[0].startswith("404"))
            self.assertTrue(invoke("/parkai.php", query="url=https://example.com")[0].startswith("400"))
            self.assertTrue(invoke("/parkai.php", method="POST")[0].startswith("405"))
            fetch.assert_not_called()

    def test_cache(self):
        with patch.object(gateway, "fetch_version", return_value="0.20.17") as fetch:
            self.assertEqual(invoke("/parkai.php")[2], b"0.20.17\n")
            self.assertEqual(invoke("/parkai.php")[2], b"0.20.17\n")
            fetch.assert_called_once()

    def test_new_release_after_cache_expiry(self):
        file = gateway.CACHE_DIR / "parkai.json"
        gateway.write_cache(file, {"version": "0.20.17", "checked": time.time()-gateway.TTL_SECONDS-1})
        with patch.object(gateway, "fetch_version", return_value="0.20.18"):
            self.assertEqual(invoke("/parkai.php")[2], b"0.20.18\n")

    def test_failed_release_check_is_not_up_to_date(self):
        file = gateway.CACHE_DIR / "parkai.json"
        gateway.write_cache(file, {"version": "0.20.17", "checked": time.time()-gateway.TTL_SECONDS-1})
        with patch.object(gateway, "fetch_version", side_effect=URLError("timeout")) as fetch:
            self.assertTrue(invoke("/parkai.php")[0].startswith("503"))
            self.assertTrue(invoke("/parkai.php")[0].startswith("503"))
            fetch.assert_called_once()

    def test_head(self):
        with patch.object(gateway, "fetch_version", return_value="0.20.17"):
            status, headers, body = invoke("/parkai.php", method="HEAD")
            self.assertEqual(status, "200 OK")
            self.assertEqual(body, b"")
            self.assertEqual(headers["Content-Length"], "8")

    def test_semver(self):
        self.assertEqual(gateway.parse_version("v0.20.18"), "0.20.18")
        self.assertEqual(gateway.parse_version(" 1.0.33 "), "1.0.33")
        for value in (None, {}, "v1.0", "v0.20.18-beta", "<html>", "v1234567.0.0"):
            self.assertIsNone(gateway.parse_version(value))

    def test_upstream_request(self):
        class MockResponse(io.BytesIO):
            status = 200
        with patch.object(gateway.OPENER, "open", return_value=MockResponse(json.dumps({"tag_name":"v0.20.17", "draft":False, "prerelease":False}).encode())) as open_mock:
            self.assertEqual(gateway.fetch_version(gateway.REPOSITORIES["/parkai.php"]), "0.20.17")
            request = open_mock.call_args.args[0]
            self.assertEqual(request.full_url, "https://api.github.com/repos/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/latest")
            self.assertIsNone(request.get_header("Authorization"))
            self.assertEqual(open_mock.call_args.kwargs["timeout"], gateway.FETCH_TIMEOUT)

    def test_prerelease_fail_closed(self):
        class MockResponse(io.BytesIO):
            status = 200
        with patch.object(gateway.OPENER, "open", return_value=MockResponse(b'{"tag_name":"v0.20.18","prerelease":true}')):
            with self.assertRaises(ValueError):
                gateway.fetch_version(gateway.REPOSITORIES["/parkai.php"])

if __name__ == "__main__":
    unittest.main(verbosity=2)

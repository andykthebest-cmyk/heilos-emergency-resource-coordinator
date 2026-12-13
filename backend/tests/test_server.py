import json
import threading
import urllib.request
import urllib.error
from http.server import ThreadingHTTPServer

from backend.server import Handler


def post(server, path, payload):
    url = f"http://127.0.0.1:{server.server_port}{path}"
    request = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(request) as response:
        return response.status, json.loads(response.read())


def test_health_endpoint():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{server.server_port}/api/health") as response:
            data = json.loads(response.read())
        assert data["ok"] is True
    finally:
        server.shutdown()
        server.server_close()


def test_allocation_endpoint():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        status, data = post(server, "/api/allocate", {
            "resources": [{"id": "stock", "category": "Water", "quantity": 8, "availableQuantity": 8, "condition": "good", "status": "available", "location": "North"}],
            "requests": [{"id": "need", "category": "Water", "quantity": 5, "priority": "high", "status": "open", "location": "North"}],
        })
        assert status == 200
        assert data["summary"]["proposedUnits"] == 5
    finally:
        server.shutdown()
        server.server_close()


def test_allocation_endpoint_rejects_invalid_coordinates():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        payload = {
            "resources": [{"id": "stock", "category": "Water", "quantity": 8, "availableQuantity": 8, "condition": "good", "status": "available", "coordinates": {"lat": 100, "lon": 78}}],
            "requests": [],
        }
        request_obj = urllib.request.Request(f"http://127.0.0.1:{server.server_port}/api/allocate", data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"}, method="POST")
        try:
            urllib.request.urlopen(request_obj)
            assert False, "Invalid coordinates should be rejected"
        except urllib.error.HTTPError as error:
            body = json.loads(error.read())
            assert error.code == 400
            assert "latitude" in body["error"].lower()
    finally:
        server.shutdown()
        server.server_close()


def test_analysis_endpoint_returns_all_analysis_sections():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        status, data = post(server, "/api/analyse", {
            "resources": [], "requests": [], "volunteers": [], "tasks": []
        })
        assert status == 200
        assert set(data) == {"duplicates", "availability", "efficiency", "workload"}
    finally:
        server.shutdown()
        server.server_close()


def test_distance_endpoint_uses_supplied_coordinates_only():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        status, data = post(server, "/api/distance", {"lat1": 0, "lon1": 0, "lat2": 0, "lon2": 1})
        assert status == 200
        assert 111.0 < data["distanceKm"] < 111.3
    finally:
        server.shutdown()
        server.server_close()

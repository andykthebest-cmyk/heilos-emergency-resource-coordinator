"""Local-only HTTP server for HEILOS' Python decision-support engine."""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import math
import mimetypes
import os
from urllib.parse import unquote, urlparse

try:
    from .allocator import (
        balance_volunteer_workload, calculate_efficiency, detect_duplicate_requests,
        haversine_km, plan_allocations, analyse_resource_availability,
    )
except ImportError:  # Support direct execution: python backend/server.py
    from allocator import (
        balance_volunteer_workload, calculate_efficiency, detect_duplicate_requests,
        haversine_km, plan_allocations, analyse_resource_availability,
    )

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "frontend" / "dist"
MAX_BODY = 2 * 1024 * 1024


def _safe_array(payload: dict, key: str, limit: int = 5000) -> list:
    value = payload.get(key, [])
    if not isinstance(value, list) or len(value) > limit:
        raise ValueError(f"'{key}' must be an array with at most {limit} items.")
    if any(not isinstance(item, dict) for item in value):
        raise ValueError(f"Every item in '{key}' must be an object.")
    return value


def _valid_number(value, label: str, minimum: float = 0.0, maximum: float | None = None) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{label} must be a number.")
    if not math.isfinite(number) or number < minimum or (maximum is not None and number > maximum):
        bound = f" and at most {maximum}" if maximum is not None else ""
        raise ValueError(f"{label} must be at least {minimum}{bound}.")
    return number


def _validate_coordinates(record: dict, label: str):
    coordinates = record.get("coordinates")
    if coordinates is None:
        return
    if not isinstance(coordinates, dict):
        raise ValueError(f"Coordinates for {label} must be an object.")
    _valid_number(coordinates.get("lat"), f"{label} latitude", -90, 90)
    _valid_number(coordinates.get("lon"), f"{label} longitude", -180, 180)


def _validate_resources(rows: list[dict]):
    seen = set()
    for row in rows:
        rid = row.get("id")
        if not isinstance(rid, str) or not rid.strip() or rid in seen:
            raise ValueError("Resources must have unique, non-empty string IDs.")
        seen.add(rid)
        if not isinstance(row.get("category"), str) or not row["category"].strip():
            raise ValueError(f"Resource '{rid}' needs a category.")
        quantity = _valid_number(row.get("quantity"), f"Resource '{rid}' quantity")
        available = _valid_number(row.get("availableQuantity", quantity), f"Resource '{rid}' available quantity", 0, quantity)
        if row.get("status", "available") not in {"available", "partial", "unavailable"}:
            raise ValueError(f"Resource '{rid}' has an unknown availability status.")
        if row.get("condition", "good") not in {"good", "fair", "poor"}:
            raise ValueError(f"Resource '{rid}' has an unknown condition.")
        _validate_coordinates(row, f"resource '{rid}'")


def _validate_requests(rows: list[dict]):
    seen = set()
    for row in rows:
        rid = row.get("id")
        if not isinstance(rid, str) or not rid.strip() or rid in seen:
            raise ValueError("Requests must have unique, non-empty string IDs.")
        seen.add(rid)
        if not isinstance(row.get("category"), str) or not row["category"].strip():
            raise ValueError(f"Request '{rid}' needs a category.")
        quantity = _valid_number(row.get("quantity"), f"Request '{rid}' quantity", 0.000001)
        _valid_number(row.get("allocatedQuantity", 0), f"Request '{rid}' allocated quantity", 0, quantity)
        if row.get("priority", "low") not in {"critical", "high", "medium", "low"}:
            raise ValueError(f"Request '{rid}' has an unknown priority.")
        if row.get("status", "open") not in {"open", "in_progress", "partially_fulfilled", "fulfilled", "cancelled", "rejected"}:
            raise ValueError(f"Request '{rid}' has an unknown status.")
        _validate_coordinates(row, f"request '{rid}'")


def _validate_volunteers(rows: list[dict]):
    seen = set()
    for row in rows:
        vid = row.get("id")
        if not isinstance(vid, str) or not vid.strip() or vid in seen:
            raise ValueError("Volunteers must have unique, non-empty string IDs.")
        seen.add(vid)
        if row.get("availability", "unavailable") not in {"available", "busy", "unavailable"}:
            raise ValueError(f"Volunteer '{vid}' has an unknown availability state.")
        if not isinstance(row.get("skills", []), list) or len(row.get("skills", [])) > 40:
            raise ValueError(f"Volunteer '{vid}' skills must be an array of at most 40 items.")


def _validate_tasks(rows: list[dict]):
    seen = set()
    for row in rows:
        tid = row.get("id")
        if not isinstance(tid, str) or not tid.strip() or tid in seen:
            raise ValueError("Tasks must have unique, non-empty string IDs.")
        seen.add(tid)
        if not isinstance(row.get("requiredSkills", []), list) or len(row.get("requiredSkills", [])) > 40:
            raise ValueError(f"Task '{tid}' required skills must be an array of at most 40 items.")


class Handler(BaseHTTPRequestHandler):
    server_version = "HEILOS-Local/1.0"

    def log_message(self, fmt, *args):
        if os.environ.get("HEILOS_LOG", "0") == "1":
            super().log_message(fmt, *args)

    def _json(self, status: int, data: dict):
        body = json.dumps(data, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Allow", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            return self._json(200, {"ok": True, "service": "HEILOS local analysis engine", "version": "1.0.0"})
        self._serve_static(path)

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in {"/api/allocate", "/api/analyse", "/api/distance"}:
            return self._json(404, {"error": "Endpoint not found."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BODY:
                return self._json(413, {"error": "Request body must be between 1 byte and 2 MB."})
            raw = self.rfile.read(length)
            payload = json.loads(raw.decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError("Request body must be a JSON object.")
            if path == "/api/allocate":
                resources = _safe_array(payload, "resources")
                requests = _safe_array(payload, "requests")
                _validate_resources(resources)
                _validate_requests(requests)
                return self._json(200, plan_allocations(resources, requests, criteria=payload.get("criteria")))
            if path == "/api/analyse":
                resources = _safe_array(payload, "resources")
                requests = _safe_array(payload, "requests")
                volunteers = _safe_array(payload, "volunteers")
                tasks = _safe_array(payload, "tasks")
                _validate_resources(resources)
                _validate_requests(requests)
                _validate_volunteers(volunteers)
                _validate_tasks(tasks)
                return self._json(200, {
                    "duplicates": detect_duplicate_requests(requests),
                    "availability": analyse_resource_availability(resources),
                    "efficiency": calculate_efficiency(requests),
                    "workload": balance_volunteer_workload(volunteers, tasks),
                })
            return self._json(200, {"distanceKm": haversine_km(
                float(payload["lat1"]), float(payload["lon1"]),
                float(payload["lat2"]), float(payload["lon2"]),
            )})
        except (ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
            return self._json(400, {"error": str(exc)[:300]})
        except Exception:
            # Do not leak stack traces or local filesystem details to the client.
            return self._json(500, {"error": "The local analysis engine encountered an unexpected error."})

    def _serve_static(self, raw_path: str):
        if not DIST.exists():
            return self._json(503, {"error": "Frontend is not built yet. Run npm install and npm run build in the frontend directory."})
        path = unquote(raw_path)
        if path == "/":
            path = "/index.html"
        target = (DIST / path.lstrip("/")).resolve()
        if not target.is_relative_to(DIST.resolve()) or not target.is_file():
            target = DIST / "index.html"
        if not target.is_file():
            return self._json(404, {"error": "Not found."})
        content = target.read_bytes()
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in {"application/javascript", "application/json", "image/svg+xml"}:
            ctype += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'")
        self.end_headers()
        self.wfile.write(content)


def main():
    host = os.environ.get("HEILOS_HOST", "127.0.0.1")
    port = int(os.environ.get("HEILOS_PORT", "8765"))
    if host not in {"127.0.0.1", "localhost", "::1"} and os.environ.get("HEILOS_ALLOW_LAN", "0") != "1":
        raise SystemExit("HEILOS binds to localhost by default. Set HEILOS_ALLOW_LAN=1 only on a trusted network.")
    httpd = ThreadingHTTPServer((host, port), Handler)
    print(f"HEILOS local server listening at http://{host}:{port}")
    print("Keep this terminal open while using the application. Press Ctrl+C to stop.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping HEILOS.")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()

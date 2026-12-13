"""Deterministic, explainable resource coordination algorithms.

This module intentionally avoids probabilistic decisions and external services.
It is a decision-support engine: operators remain responsible for reviewing and
confirming every proposed allocation.
"""
from __future__ import annotations

from datetime import datetime, timezone
from difflib import SequenceMatcher
from math import asin, cos, radians, sin, sqrt
import re
from typing import Any, Iterable

PRIORITY_BASE = {"critical": 100.0, "high": 75.0, "medium": 50.0, "low": 25.0}
USABLE_CONDITIONS = {"good", "fair"}
ACTIVE_REQUEST_STATUSES = {"open", "in_progress", "partially_fulfilled"}


def _number(value: Any, default: float = 0.0) -> float:
    try:
        number = float(value)
        return number if number == number and abs(number) != float("inf") else default
    except (TypeError, ValueError):
        return default


def _iso_age_hours(value: Any, now: datetime | None = None) -> float:
    """Return non-negative age in hours; malformed timestamps safely score as 0."""
    if not value:
        return 0.0
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        current = now or datetime.now(timezone.utc)
        if current.tzinfo is None:
            current = current.replace(tzinfo=timezone.utc)
        return max(0.0, (current - parsed).total_seconds() / 3600.0)
    except (TypeError, ValueError, OverflowError):
        return 0.0


def _normalise_criteria(criteria: dict[str, Any] | None) -> dict[str, Any]:
    """Validate operator-configurable ranking preferences and apply defaults."""
    config = {
        "priorityWeights": dict(PRIORITY_BASE),
        "waitingTimeBonus": 15.0,
        "unmetNeedBonus": 10.0,
        "preferSameArea": True,
        "preferNearest": True,
    }
    if criteria is None:
        return config
    if not isinstance(criteria, dict):
        raise ValueError("Allocation criteria must be an object.")
    weights = criteria.get("priorityWeights", {})
    if not isinstance(weights, dict):
        raise ValueError("priorityWeights must be an object.")
    for priority in PRIORITY_BASE:
        if priority in weights:
            value = _number(weights[priority], float("nan"))
            if not 0 <= value <= 500:
                raise ValueError(f"Priority weight '{priority}' must be between 0 and 500.")
            config["priorityWeights"][priority] = value
    for key, maximum in (("waitingTimeBonus", 100), ("unmetNeedBonus", 100)):
        if key in criteria:
            value = _number(criteria[key], float("nan"))
            if not 0 <= value <= maximum:
                raise ValueError(f"{key} must be between 0 and {maximum}.")
            config[key] = value
    for key in ("preferSameArea", "preferNearest"):
        if key in criteria:
            if not isinstance(criteria[key], bool):
                raise ValueError(f"{key} must be a boolean.")
            config[key] = criteria[key]
    return config


def calculate_priority_score(request: dict[str, Any], now: datetime | None = None, criteria: dict[str, Any] | None = None) -> float:
    """Score a request using operator-supplied weights and capped bonuses.

    Formula: configured priority base + up to configured waiting-time points
    + up to configured unmet-need points. Defaults are easy to audit.
    """
    config = _normalise_criteria(criteria)
    priority = str(request.get("priority", "low")).lower()
    base = config["priorityWeights"].get(priority, config["priorityWeights"]["low"])
    age_hours = _iso_age_hours(request.get("createdAt"), now)
    waiting_bonus = min(age_hours / 24.0, 1.0) * config["waitingTimeBonus"]
    requested = max(0.0, _number(request.get("quantity")))
    allocated = max(0.0, _number(request.get("allocatedQuantity")))
    unmet_ratio = max(0.0, min(1.0, (requested - allocated) / requested)) if requested else 0.0
    unmet_bonus = unmet_ratio * config["unmetNeedBonus"]
    return round(base + waiting_bonus + unmet_bonus, 3)


def _resource_is_usable(resource: dict[str, Any], now: datetime | None = None) -> bool:
    if str(resource.get("status", "available")).lower() not in {"available", "partial"}:
        return False
    if str(resource.get("condition", "good")).lower() not in USABLE_CONDITIONS:
        return False
    available = _number(resource.get("availableQuantity", resource.get("quantity", 0)))
    if available <= 0:
        return False
    expiry = resource.get("expiresAt")
    if expiry:
        try:
            expiry_dt = datetime.fromisoformat(str(expiry).replace("Z", "+00:00"))
            current = now or datetime.now(timezone.utc)
            if expiry_dt.tzinfo is None:
                expiry_dt = expiry_dt.replace(tzinfo=timezone.utc)
            if current.tzinfo is None:
                current = current.replace(tzinfo=timezone.utc)
            if expiry_dt <= current:
                return False
        except (TypeError, ValueError):
            # Unknown expiry is not treated as proof that an item is expired.
            pass
    return True


def _location_match(resource: dict[str, Any], request: dict[str, Any]) -> bool:
    r = str(resource.get("location", "")).strip().casefold()
    q = str(request.get("location", "")).strip().casefold()
    return bool(r and q and r == q)



def _distance_if_available(resource: dict[str, Any], request: dict[str, Any]) -> float | None:
    rc, qc = resource.get("coordinates"), request.get("coordinates")
    if not isinstance(rc, dict) or not isinstance(qc, dict):
        return None
    try:
        return haversine_km(float(rc["lat"]), float(rc["lon"]), float(qc["lat"]), float(qc["lon"]))
    except (KeyError, TypeError, ValueError):
        return None


def plan_allocations(
    resources: Iterable[dict[str, Any]],
    requests: Iterable[dict[str, Any]],
    now: datetime | None = None,
    criteria: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Create a deterministic, quantity-safe allocation proposal.

    Exact category matches are required. Same-area resources rank first, then
    good condition, then the resource's stable ID. Inventory is decremented in
    a private planning copy, so one unit cannot satisfy multiple requests.
    """
    config = _normalise_criteria(criteria)
    resource_rows = [dict(item) for item in resources]
    request_rows = [dict(item) for item in requests]
    available: dict[str, float] = {}
    by_id: dict[str, dict[str, Any]] = {}
    for resource in resource_rows:
        rid = str(resource.get("id", ""))
        if not rid or rid in by_id or not _resource_is_usable(resource, now):
            continue
        by_id[rid] = resource
        available[rid] = max(0.0, _number(resource.get("availableQuantity", resource.get("quantity", 0))))

    eligible = [r for r in request_rows if str(r.get("status", "open")).lower() in ACTIVE_REQUEST_STATUSES]
    eligible.sort(key=lambda item: (-calculate_priority_score(item, now, config), str(item.get("createdAt", "")), str(item.get("id", ""))))

    allocations: list[dict[str, Any]] = []
    request_results: list[dict[str, Any]] = []
    for request in eligible:
        request_id = str(request.get("id", ""))
        category = str(request.get("category", "")).casefold()
        requested = max(0.0, _number(request.get("quantity")))
        already_allocated = max(0.0, _number(request.get("allocatedQuantity")))
        remaining = max(0.0, requested - already_allocated)
        candidates = [
            resource for resource in by_id.values()
            if str(resource.get("category", "")).casefold() == category and available[str(resource["id"])] > 0
        ]
        candidates.sort(key=lambda resource: (
            0 if (config["preferSameArea"] and _location_match(resource, request)) else 1,
            (_distance_if_available(resource, request) if _distance_if_available(resource, request) is not None else float("inf")) if config["preferNearest"] else 0.0,
            0 if str(resource.get("condition", "")).lower() == "good" else 1,
            str(resource.get("id", "")),
        ))
        created: list[dict[str, Any]] = []
        for resource in candidates:
            if remaining <= 0:
                break
            rid = str(resource["id"])
            qty = min(remaining, available[rid])
            if qty <= 0:
                continue
            location_reason = ("same area preference" if config["preferSameArea"] else "same area (preference disabled)") if _location_match(resource, request) else "category match; other area"
            condition_reason = "good condition" if str(resource.get("condition", "")).lower() == "good" else "fair condition"
            distance = _distance_if_available(resource, request)
            distance_reason = f"; {distance} km by supplied coordinates" if distance is not None else ""
            allocation = {
                "id": f"alloc-{request_id}-{rid}",
                "requestId": request_id,
                "resourceId": rid,
                "quantity": round(qty, 3),
                "reason": f"Exact category match; {location_reason}{distance_reason}; {condition_reason}; available quantity was sufficient for this portion.",
            }
            allocations.append(allocation)
            created.append(allocation)
            available[rid] = round(available[rid] - qty, 3)
            remaining = round(remaining - qty, 3)
        request_results.append({
            "requestId": request_id,
            "priorityScore": calculate_priority_score(request, now, config),
            "requestedQuantity": requested,
            "previouslyAllocated": already_allocated,
            "proposedQuantity": round(sum(a["quantity"] for a in created), 3),
            "remainingQuantity": round(max(0.0, remaining), 3),
            "status": "fully_allocated" if remaining <= 0 else ("partially_allocated" if created else "unmatched"),
        })

    total_need = sum(max(0.0, _number(r.get("quantity"))) for r in eligible)
    prior = sum(max(0.0, _number(r.get("allocatedQuantity"))) for r in eligible)
    proposed = sum(a["quantity"] for a in allocations)
    efficiency = min(100.0, ((prior + proposed) / total_need) * 100.0) if total_need else 100.0
    return {
        "allocations": allocations,
        "requests": request_results,
        "summary": {
            "eligibleRequests": len(eligible),
            "proposedAllocations": len(allocations),
            "proposedUnits": round(proposed, 3),
            "remainingUnits": round(sum(r["remainingQuantity"] for r in request_results), 3),
            "projectedFulfilmentRate": round(efficiency, 1),
        },
        "disclaimer": "Planning proposal only. Review quantities, condition, location and safety before confirming an allocation.",
    }


def _normalise_text(value: Any) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").casefold()).strip()


def detect_duplicate_requests(requests: Iterable[dict[str, Any]], threshold: float = 0.72) -> list[dict[str, Any]]:
    """Flag likely duplicates using category/location, description and quantity.

    This is a review aid, not an automatic merge. Description similarity uses
    a blend of token overlap and sequence similarity.
    """
    rows = sorted((dict(r) for r in requests), key=lambda x: str(x.get("id", "")))
    matches: list[dict[str, Any]] = []
    for i, first in enumerate(rows):
        for second in rows[i + 1:]:
            if str(first.get("status", "")).lower() in {"cancelled", "rejected"} or str(second.get("status", "")).lower() in {"cancelled", "rejected"}:
                continue
            if str(first.get("category", "")).casefold() != str(second.get("category", "")).casefold():
                continue
            loc_a = _normalise_text(first.get("location"))
            loc_b = _normalise_text(second.get("location"))
            if loc_a and loc_b and loc_a != loc_b:
                continue
            a, b = _normalise_text(first.get("description")), _normalise_text(second.get("description"))
            seq = SequenceMatcher(None, a, b).ratio() if a and b else 0.0
            ta, tb = set(a.split()), set(b.split())
            overlap = len(ta & tb) / len(ta | tb) if ta | tb else 0.0
            similarity = 0.6 * seq + 0.4 * overlap
            q1, q2 = _number(first.get("quantity")), _number(second.get("quantity"))
            qty_similar = abs(q1 - q2) <= max(1.0, max(q1, q2) * 0.2)
            if similarity >= threshold and qty_similar:
                matches.append({
                    "requestIds": [str(first.get("id", "")), str(second.get("id", ""))],
                    "similarity": round(similarity, 3),
                    "reason": "Same category and compatible location, similar descriptions and comparable quantities.",
                })
    return matches


def analyse_resource_availability(resources: Iterable[dict[str, Any]]) -> dict[str, Any]:
    rows = [dict(r) for r in resources]
    by_category: dict[str, dict[str, float]] = {}
    for row in rows:
        category = str(row.get("category", "Uncategorised"))
        item = by_category.setdefault(category, {"total": 0.0, "available": 0.0, "unusable": 0.0})
        total = max(0.0, _number(row.get("quantity")))
        item["total"] += total
        if _resource_is_usable(row):
            item["available"] += max(0.0, _number(row.get("availableQuantity", total)))
        else:
            item["unusable"] += total
    return {key: {k: round(v, 3) for k, v in value.items()} for key, value in sorted(by_category.items())}


def balance_volunteer_workload(volunteers: Iterable[dict[str, Any]], tasks: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """Greedy skill-aware assignment with a penalty for current workload."""
    people = {str(v.get("id")): dict(v) for v in volunteers if v.get("id")}
    workload = {vid: max(0, int(_number(v.get("assignedTaskCount")))) for vid, v in people.items()}
    pending = [dict(t) for t in tasks if str(t.get("status", "pending")).lower() in {"pending", "unassigned"}]
    priority_order = {"critical": 4, "high": 3, "medium": 2, "low": 1}
    pending.sort(key=lambda t: (-priority_order.get(str(t.get("priority", "low")).lower(), 1), str(t.get("id", ""))))
    assignments: list[dict[str, Any]] = []
    for task in pending:
        required = {str(s).casefold() for s in task.get("requiredSkills", [])}
        choices = []
        for vid, volunteer in people.items():
            if str(volunteer.get("availability", "unavailable")).lower() != "available":
                continue
            maximum = max(1, int(_number(volunteer.get("maxTasks", 3))))
            if workload[vid] >= maximum:
                continue
            skills = {str(s).casefold() for s in volunteer.get("skills", [])}
            coverage = len(required & skills) / len(required) if required else 1.0
            if required and not required.issubset(skills):
                continue
            score = coverage * 100.0 - workload[vid] * 12.0
            choices.append((-score, workload[vid], vid, volunteer))
        if choices:
            choices.sort(key=lambda x: (x[0], x[1], x[2]))
            _, _, vid, volunteer = choices[0]
            workload[vid] += 1
            assignments.append({"taskId": str(task.get("id", "")), "volunteerId": vid, "volunteerName": volunteer.get("name", "Volunteer"), "score": round(-choices[0][0], 2), "reason": "All required skills matched; lowest current eligible workload was preferred."})
    return {"assignments": assignments, "unassignedTaskIds": [str(t.get("id", "")) for t in pending if str(t.get("id", "")) not in {a["taskId"] for a in assignments}], "workload": workload}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance. Coordinates are validated, never geocoded."""
    values = [lat1, lon1, lat2, lon2]
    if not all(-180 <= value <= 180 for value in values):
        raise ValueError("Coordinates must be within valid latitude/longitude bounds.")
    if not (-90 <= lat1 <= 90 and -90 <= lat2 <= 90):
        raise ValueError("Latitude must be between -90 and 90 degrees.")
    d_lat, d_lon = radians(lat2 - lat1), radians(lon2 - lon1)
    a = sin(d_lat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(d_lon / 2) ** 2
    return round(6371.0088 * 2 * asin(sqrt(a)), 3)


def calculate_efficiency(requests: Iterable[dict[str, Any]]) -> dict[str, float]:
    rows = [dict(r) for r in requests if str(r.get("status", "open")).lower() != "cancelled"]
    demanded = sum(max(0.0, _number(r.get("quantity"))) for r in rows)
    allocated = sum(min(max(0.0, _number(r.get("quantity"))), max(0.0, _number(r.get("allocatedQuantity")))) for r in rows)
    return {"demandedUnits": round(demanded, 3), "allocatedUnits": round(allocated, 3), "fulfilmentRate": round(allocated / demanded * 100.0, 1) if demanded else 100.0}

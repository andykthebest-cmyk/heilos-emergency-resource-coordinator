from datetime import datetime, timezone, timedelta
import math
import pytest

from backend.allocator import (
    calculate_priority_score, plan_allocations, detect_duplicate_requests,
    analyse_resource_availability, balance_volunteer_workload,
    haversine_km, calculate_efficiency,
)

NOW = datetime(2026, 12, 13, 12, 0, tzinfo=timezone.utc)

def resource(id, quantity=10, category="Water", location="North", **extra):
    return {"id": id, "quantity": quantity, "availableQuantity": quantity,
            "category": category, "location": location, "condition": "good",
            "status": "available", **extra}

def request(id, quantity=5, category="Water", location="North", **extra):
    return {"id": id, "quantity": quantity, "category": category,
            "location": location, "priority": "medium", "status": "open",
            "createdAt": (NOW - timedelta(hours=4)).isoformat(), **extra}

def test_priority_score_is_bounded_and_higher_for_critical():
    low = calculate_priority_score(request("l", priority="low"), NOW)
    high = calculate_priority_score(request("h", priority="critical"), NOW)
    assert high > low
    assert calculate_priority_score(request("x", priority="unknown"), NOW) >= 25

def test_priority_waiting_bonus_caps_at_15():
    fresh = request("f", createdAt=NOW.isoformat())
    old = request("o", createdAt=(NOW - timedelta(days=100)).isoformat())
    assert calculate_priority_score(old, NOW) - calculate_priority_score(fresh, NOW) == 15

def test_allocator_exact_category_and_same_area_first():
    resources = [resource("far", 5, location="South"), resource("near", 5, location="North")]
    result = plan_allocations(resources, [request("r", 5)], NOW)
    assert result["allocations"][0]["resourceId"] == "near"
    assert "same area" in result["allocations"][0]["reason"]

def test_allocator_splits_partial_allocation_without_overdraw():
    result = plan_allocations([resource("a", 2), resource("b", 3)], [request("r", 7)], NOW)
    assert sum(a["quantity"] for a in result["allocations"]) == 5
    assert result["requests"][0]["status"] == "partially_allocated"
    assert result["requests"][0]["remainingQuantity"] == 2

def test_allocator_never_allocates_unavailable_damaged_or_empty_resource():
    rows = [
        resource("offline", status="unavailable"),
        resource("damaged", condition="poor"),
        resource("empty", quantity=0),
    ]
    result = plan_allocations(rows, [request("r", 4)], NOW)
    assert result["allocations"] == []
    assert result["requests"][0]["status"] == "unmatched"

def test_allocator_rejects_wrong_category():
    result = plan_allocations([resource("food", category="Food")], [request("r", category="Water")], NOW)
    assert not result["allocations"]

def test_allocator_inventory_is_consumed_across_requests():
    result = plan_allocations([resource("only", 5)], [request("r1", 4, priority="critical"), request("r2", 4, priority="low")], NOW)
    assert sum(a["quantity"] for a in result["allocations"] if a["resourceId"] == "only") == 5
    assert result["requests"][0]["requestId"] == "r1"

def test_allocator_skips_expired_items():
    rows = [resource("expired", expiresAt=(NOW - timedelta(days=1)).isoformat())]
    assert not plan_allocations(rows, [request("r")], NOW)["allocations"]

def test_duplicate_detection_flags_similar_same_category_and_area():
    rows = [request("a", description="Need clean drinking water for shelter"), request("b", description="Need clean drinking water at shelter")]
    matches = detect_duplicate_requests(rows)
    assert len(matches) == 1
    assert matches[0]["requestIds"] == ["a", "b"]

def test_duplicate_detection_does_not_merge_different_areas():
    rows = [request("a", location="North", description="Need blankets for family shelter"), request("b", location="South", description="Need blankets for family shelter")]
    assert detect_duplicate_requests(rows) == []

def test_duplicate_detection_does_not_match_different_categories():
    rows = [request("a", category="Water", description="Need clean drinking water"), request("b", category="Food", description="Need clean drinking water")]
    assert detect_duplicate_requests(rows) == []

def test_availability_analysis_uses_actual_inventory():
    data = analyse_resource_availability([resource("a", 10), resource("b", 4, condition="poor")])
    assert data["Water"] == {"total": 14.0, "available": 10.0, "unusable": 4.0}

def test_workload_balancing_respects_skills_availability_and_capacity():
    volunteers = [
        {"id": "v1", "name": "A", "availability": "available", "skills": ["medical"], "assignedTaskCount": 1, "maxTasks": 2},
        {"id": "v2", "name": "B", "availability": "available", "skills": ["medical"], "assignedTaskCount": 0, "maxTasks": 2},
        {"id": "v3", "name": "C", "availability": "unavailable", "skills": ["medical"], "maxTasks": 5},
    ]
    result = balance_volunteer_workload(volunteers, [{"id": "t1", "requiredSkills": ["medical"], "priority": "high"}])
    assert result["assignments"][0]["volunteerId"] == "v2"

def test_workload_does_not_assign_without_skill_match():
    result = balance_volunteer_workload([{"id": "v", "availability": "available", "skills": ["driving"]}], [{"id": "t", "requiredSkills": ["medical"]}])
    assert result["assignments"] == []
    assert result["unassignedTaskIds"] == ["t"]

def test_haversine_distance_between_known_points():
    distance = haversine_km(0, 0, 0, 1)
    assert distance == pytest.approx(111.195, abs=0.02)

def test_haversine_rejects_invalid_coordinates():
    with pytest.raises(ValueError):
        haversine_km(91, 0, 0, 0)

def test_efficiency_caps_allocated_quantity_at_demand():
    result = calculate_efficiency([request("r", 10, allocatedQuantity=20)])
    assert result == {"demandedUnits": 10.0, "allocatedUnits": 10.0, "fulfilmentRate": 100.0}

def test_closed_requests_are_not_in_allocation_plan():
    result = plan_allocations([resource("a")], [request("r", status="fulfilled")], NOW)
    assert result["summary"]["eligibleRequests"] == 0
    assert result["allocations"] == []


def test_operator_priority_weights_change_ranking():
    critical = request("critical", priority="critical")
    high = request("high", priority="high")
    criteria = {"priorityWeights": {"critical": 10, "high": 200, "medium": 20, "low": 5}}
    assert calculate_priority_score(high, NOW, criteria) > calculate_priority_score(critical, NOW, criteria)

def test_operator_bonus_caps_are_applied():
    old = request("old", createdAt=(NOW - timedelta(days=20)).isoformat())
    criteria = {"waitingTimeBonus": 30, "unmetNeedBonus": 5}
    fresh = request("fresh", createdAt=NOW.isoformat())
    assert calculate_priority_score(old, NOW, criteria) - calculate_priority_score(fresh, NOW, criteria) == 30

def test_invalid_operator_criteria_are_rejected():
    with pytest.raises(ValueError):
        plan_allocations([], [], NOW, {"priorityWeights": {"critical": 501}})

def test_nearest_coordinate_match_is_preferred_after_area_match():
    stock = [
        resource("far", 5, location="South", coordinates={"lat": 17.50, "lon": 78.50}),
        resource("near", 5, location="South", coordinates={"lat": 17.3851, "lon": 78.4868}),
    ]
    need = request("q", 3, location="North", coordinates={"lat": 17.385, "lon": 78.4867})
    result = plan_allocations(stock, [need], NOW)
    assert result["allocations"][0]["resourceId"] == "near"
    assert "km by supplied coordinates" in result["allocations"][0]["reason"]


def test_efficiency_excludes_cancelled_requests_from_demand():
    rows = [request("active", 10, allocatedQuantity=5), request("cancelled", 20, allocatedQuantity=0, status="cancelled")]
    assert calculate_efficiency(rows) == {"demandedUnits": 10.0, "allocatedUnits": 5.0, "fulfilmentRate": 50.0}

# HEILOS allocation and analysis algorithms

## 1. Priority score

For request `r`, the engine computes:

```text
score(r) = priority_base(r)
         + min(wait_hours(r) / 24, 1) * 15
         + unmet_ratio(r) * 10
```

The default priority bases are Critical = 100, High = 75, Medium = 50 and Low = 25. Operators can configure each base (bounded from 0 to 500), the two bonus caps (bounded from 0 to 100), and whether same-area and nearest-coordinate preferences are used. The defaults are 15 waiting-time points and 10 unmet-need points. The unmet ratio is `max(0, requested - previously_allocated) / requested`, bounded to `[0, 1]`. Invalid timestamps safely receive zero waiting-time bonus. Ties are broken by creation timestamp and stable request ID. This produces deterministic ordering for the same records, criteria and clock value.

The score is a queue-ordering heuristic, not a validated measure of human need. Priority values are operator-entered and should be governed by the organisation's own documented policy. Changes to ranking criteria alter ordering and should be approved as part of that policy.

## 2. Resource eligibility

A resource is a candidate only when:

- status is `available` or `partial`;
- condition is `good` or `fair`;
- calculated available quantity is positive; and
- if a parseable expiry timestamp is present, it has not expired.

An unparseable expiry is not treated as proof of expiration; the user must check the record. Poor-condition and unavailable resources are excluded. The application does not infer medical, food-safety or equipment suitability from the category field.

## 3. Resource-to-request matching

Only exact, case-insensitive category matches qualify. With both location preferences enabled, candidate ordering uses the following tuple:

```text
(same_area_first, supplied_coordinate_distance_km, good_condition_first, resource_id)
```

If an area preference is disabled, the same-area component is neutral; if nearest-coordinate preference is disabled, the distance component is neutral. Missing or invalid coordinates rank after valid distances when proximity is enabled. Distance is calculated with the Haversine great-circle formula using an Earth mean radius of 6,371.0088 km. It is not road distance or a travel-time estimate. Manual area equality is an operator-provided label and is checked before coordinate proximity.

## 4. Quantity allocation

Requests are processed in priority order. For each request, the engine walks its ordered resource candidates and proposes:

```text
allocation_qty = min(request_remaining, resource_available)
```

Both local planning balances are reduced after every proposal. The algorithm therefore cannot propose more stock than the input's available quantity or more units than the request's unmet quantity. A request may be satisfied by multiple resource records; any unmet balance is reported as partial or unmatched.

The Python service returns a proposal only. The browser rechecks current local balances before confirmation and then commits the accepted quantities to IndexedDB. The allocation transaction is not a distributed transaction with a warehouse or external system.

### Complexity

Let `R` be resource count and `Q` be eligible request count. Candidate construction and sorting are approximately `O(Q * R log R)` in the straightforward implementation. This is reasonable for the intended small community dataset; it is not intended for a national-scale inventory. For larger inputs, profile first and consider category indexes, heaps or an optimised compiled core.

## 5. Duplicate request detection

Pairs must first share a category and cannot have conflicting non-empty location labels. The description score combines:

- 60% `SequenceMatcher` character-sequence similarity; and
- 40% token Jaccard similarity.

Quantity difference must be within the larger of one unit or 20% of the larger quantity. A combined description score of at least 0.72 produces a candidate pair. Cancelled/rejected records are skipped. This is a review signal only: false positives and false negatives are expected, and no records are automatically merged.

Pairwise comparison is `O(Q²)`; keep imported request counts bounded and review candidates before acting.

## 6. Volunteer workload balancing

Pending tasks are processed by priority. Only available volunteers below their `maxTasks` limit and possessing every required skill are eligible. The score is:

```text
skill_coverage * 100 - current_assigned_task_count * 12
```

Since all required skills must be present, skill coverage is normally 1.0. The current workload penalty favours volunteers with fewer assignments. Stable tie-breaks use current load and volunteer ID. This does not model shift duration, geography, fatigue, credentials expiry, language or interpersonal factors.

## 7. Availability and fulfilment

Category analysis sums total quantity and usable available quantities by category. Fulfilment is measured as the sum of request allocations capped at each request's demand divided by total demand. A zero-demand dataset reports 100% by convention; this should not be interpreted as evidence of operational readiness.

## 8. Known limitations

- Greedy prioritisation and exact-category matching are not a global optimisation solver.
- No fairness or geographic-equity constraints are enforced.
- The engine does not infer urgency, validate the truth of a request, or determine whether an item is safe for a particular person.
- It does not model transport capacity, transit time, road closures, warehouse handling, cold chain, stock reservation outside HEILOS, or real-time changes.
- Distance is a geometric comparison from manually supplied coordinates, not routing.
- Operator review and official response procedures remain mandatory.

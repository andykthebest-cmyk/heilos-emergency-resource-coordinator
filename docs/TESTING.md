# Testing guide

## Local checks

Run commands from the repository root unless noted.

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q backend/tests

cd frontend
npm install
npm test
npm run build
```

## Test scope

### Python

- Priority base values, waiting bonus cap and malformed timestamp behaviour.
- Exact category matching and same-area preference.
- Partial allocation, cross-request stock depletion and no inventory overdraw.
- Unavailable, poor-condition, empty and expired stock exclusion.
- Duplicate request candidates and incompatible-location/category rejection.
- Availability summaries, volunteer skill eligibility and capacity limits.
- Haversine known-distance and invalid-coordinate handling.
- Fulfilment calculation and closed request exclusion.
- Local HTTP health and allocation endpoints.

### Frontend

- Supported JSON backup schema validation.
- Invalid quantities, duplicate IDs and invalid coordinates.
- CSV quoting and empty-value serialisation.
- Locale-aware formatting helpers.

## Manual acceptance checklist

1. Start the Python process and open the app; the engine indicator should show online.
2. Load demo records and check that overview counts reflect the records.
3. Add, edit and delete one resource; reload the page and verify persistence.
4. Add a request with an invalid coordinate pair; the form should reject it.
5. Generate an allocation proposal and verify the reason text. Discard it, then regenerate and confirm; stock and request balances should update.
6. Run coordination checks, inspect duplicate candidates and apply volunteer assignments.
7. Create a task and verify it appears on the board; change its state.
8. Export CSV and JSON, reset the workspace, restore the backup, and verify data.
9. Toggle themes, resize to mobile width and use keyboard navigation to inspect the controls.
10. Build production assets, load the app once, then test the cached application shell with network access disabled while keeping the local Python process available.

## Operational test caution

The app has not been validated for emergency-response use. Manual acceptance is not a substitute for security review, accessibility audit, load testing, backup recovery drills, field trials or official approval.

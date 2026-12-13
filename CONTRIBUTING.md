# Contributing to HEILOS

Thanks for considering a contribution. HEILOS is a local-first planning tool; reliability, clarity and safe operator workflows take priority over feature count.

## Before opening a change

1. Open an issue describing the problem or proposed change.
2. For algorithm changes, include the policy assumption, deterministic tie-break behaviour, failure modes and tests.
3. Do not add external APIs, hosted services, telemetry, analytics, authentication vendors or runtime network dependencies without a documented requirement and maintainer review.
4. Avoid storing sensitive personal, health or identity information.

## Development setup

- Python 3.10+
- Node.js 20+
- npm

Follow the setup steps in `README.md`. Run the Python tests, frontend tests and production build before submitting a pull request.

## Code expectations

- Keep business rules in small, testable functions.
- Validate all imported and user-entered data at trust boundaries.
- Prefer deterministic outcomes with explicit tie-breaks.
- Explain allocation decisions in user-readable terms.
- Never allocate more than the request's remaining need or resource's available balance.
- Do not silently merge duplicate requests or commit proposals without operator confirmation.
- Keep accessibility, keyboard use, responsive behaviour, offline behaviour and empty/error states in scope.
- Add/update docs when a workflow, API, data schema or algorithm changes.
- Avoid unnecessary abstractions and avoid claiming safety or optimality the software does not establish.

## Pull requests

Include the motivation, design summary, test commands and actual results, screenshots for material UI changes, and any known limitations. Keep changes focused. Do not include secrets, real beneficiary data, or personally identifying demo records.

## Commit guidance

Use concise imperative commit subjects, for example `Add request history timeline` or `Validate imported coordinates`.

## Reporting vulnerabilities

Do not disclose exploitable issues in public issues. Follow `SECURITY.md` for private reporting guidance.

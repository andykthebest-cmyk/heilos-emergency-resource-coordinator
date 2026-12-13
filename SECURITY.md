# Security policy

## Supported versions

The current `main` branch is the only supported development line.

## Reporting a vulnerability

Please do not report security vulnerabilities in public issues. Use GitHub's private vulnerability reporting feature for the repository, or contact the repository owner through a verified private contact route configured on GitHub. Do not include beneficiary information, real-world incident details or other sensitive records in a report.

## Deployment boundary

HEILOS is designed for a single operator on a trusted device. The Python service binds to loopback by default and has no remote authentication. Do not expose it to the public internet or an untrusted network. Backups contain all saved records and should be protected like other sensitive operational documents.

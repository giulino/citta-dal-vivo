# Security & Privacy Policy

## Supported Versions

Only the latest `main` branch deployed on [cittadalvivo.it](https://cittadalvivo.it) is actively supported with security updates.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately using **GitHub Security Advisories**:
- https://github.com/giulino/citta-dal-vivo/security/advisories/new

Include as much detail as possible:
- Affected file(s) or endpoint(s)
- Steps to reproduce or a proof of concept
- Potential impact and any suggested fix

We aim to acknowledge reports within **72 hours** and coordinate a fix before public disclosure.

## Built-in Privacy & Safety Guarantees

Contributions must preserve these invariants:

- **No raw visitor IPs persisted:** visitor IP addresses are hashed with a server-side secret (`COMMUNITY_SECRET` or auto-generated `CACHE_DIR/.community-secret`) solely for rate-limiting and spam/duplicate prevention.
- **No EXIF metadata retained:** uploaded photos pass through binary JPEG/WebP metadata stripping before storage.
- **No user tracking or accounts:** no third-party ad trackers, no personal names/emails collected.
- **Fail closed:** invalid paths, traversal attempts, malformed city configs, oversized payloads, and invalid images are rejected explicitly.
- **Emergency safety:** citizen reports never replace emergency services — the UI directs users in danger to call **112**.

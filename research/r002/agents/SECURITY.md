# SECURITY (R002 security review, read-only)

Saved by the coordinator from the security-review agent's reply (the agent is read-only and cannot write files).
Agent id 203ae493-232a-4890-bb42-38d001721d7f, 2026-11-28, about 7 minutes of review.

## Question
Can an attacker (a hostile shared puzzle code, a web page, another app, or the device user) cause code execution,
data theft, or free entitlements through the WebView bridge, manifest, workshop decoder, services.js or the dev backend?

## Results
- WebView and bridge: file and content access are off, network loads are blocked, and navigation away from the app is refused.
  Only app assets matching a strict filename pattern are served. The CSP allows only same-origin scripts.
  The bridges `DeviceFeedback` / `PuzzleKernel` do not write files or start external intents; inputs are clamped or size-checked.
- Manifest: only the launcher activity is exported; the reminder receiver is not exported; `allowBackup="false"`; cleartext traffic is off.
- Workshop codes: capped at 256 KiB, parsed with `JSON.parse`; advanced puzzles capped at 30 arrows and the solver refuses > 18.
  Code names and extra fields are never inserted as HTML.
- `innerHTML` at `game.js:1191`, `:1231`, `:1240` only receives built-in constants or the app's own local save (no import feature, backup off). CSP would also block injected inline script.
- Entitlements: a user who edits their own save, or presses "Buy (Sandbox)", can grant themselves items. Not a real risk now (no money, no server). A real billing integration must verify purchases on a server.
- `tools\local-backend.cjs`: binds 127.0.0.1 only and serves no files, so there is no path traversal.

## Findings
| ID | Sev | File:line | Problem (input -> wrong outcome) | Status | Test |
|---|---|---|---|---|---|
| — | — | — | No verified exploitable findings | — | — |

Not counted as a security issue: a hostile 18-arrow advanced code makes `M.solveAStar(puzzle, 50000)` (`workshop.js:205`)
block the main thread for seconds (availability/UX only). Routed to WORKSHOP-DOS (see `WORKSHOP-DOS.md`) and A04L P3.

## Verdict
NO-CHANGE-NEEDED for security. Lifecycle: ANALYZED.

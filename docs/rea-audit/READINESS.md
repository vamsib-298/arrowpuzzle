# REA readiness · 27 November 2026

REA 6.10.1 is registered for Codex. The approved changes added the server registration to the user's Codex configuration and installed the bundled skill. The installer identified a config backup path and recorded its applied actions. The registration points into this project's `.work/rea-setup-cache`. Moving the project or cleaning that cache requires re-registering from a durable location. [Setup receipt](setup-plan.json)

The system Node is 24.12.0. An initial default-runtime npm attempt reported a cache-lock failure and an unsupported runtime. An isolated npm cache supplied Node 24.22.3 and the current REA. The dry run used `npm exec --yes --package=node@24 --package=rea-agents@latest -- rea setup --client codex --dry-run --format json`. After explicit review and approval, the same runtime ran `rea setup --client codex --yes --format json`. The scoped doctor passed. Optional provider availability accounts for the separate environment status. [Doctor](slice-doctor.json)

A fresh stdio client sent MCP initialize, notifications/initialized and tools/list to the registered executable. REA identified itself as 6.10.1 and advertised 263 tools. A newly opened Codex chat can load the registration. [Handshake](mcp-handshake.json)

The reviewed local target was our existing JavaScript gameplay kernel. Reproduce with `rea analyze-javascript-application app/src/main/assets --source-path engine.js --artifact-format directory --format json`. The provider inspected source without executing it. Scope covered a single selected module. The runtime evidence for gameplay is the independent JVM, browser and Android test suite. The full latest analyzer output is in `.work/rea-latest-engine.json`. [Latest evidence projection](slice-analysis.json)

Earlier investigation used REA 6.7.0 with the system Node. Its snapshot remains available for comparison. [Earlier evidence](kernel-analysis.json)

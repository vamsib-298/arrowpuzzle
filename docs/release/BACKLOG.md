# Production qualification backlog

Current as of 27 November 2026. Priority P0 gates distribution, P1 gates the first production-quality gameplay claim, and P2 concerns later expansion. Severity describes the impact if shipped. The earlier phase registry records a historical checkpoint.

| Priority | Severity | Work | Acceptance and evidence |
|---|---|---|---|
| P0 | High | Qualify low-end and mid-range Android performance | Run the same touch and animation workload on identified devices from both tiers. Capture frame presentation and sustained play on dense boards, device temperature, input latency and renderer memory. Current evidence covers a short run on one API 35 phone. [Measurements](../benchmarks/SLICE.md) |
| P0 | High | Release signing and distribution test | Use the owner's release identity, install from an internal track and verify fresh install, update and offline cold launch. The current Android artifact is a debug APK and the distribution bundle is unsigned. [Artifacts](ARTIFACTS.md) |
| P1 | High | Older WebView and accessibility qualification | Exercise minimum API 26 with a supported WebView, TalkBack, switch access, large text and reduced motion. Confirm all puzzle actions and pause/recovery states are reachable. [Control rules](../game-design/RULES.md) |
| P1 | Medium | Calibrate curriculum and adaptive steps | Collect observed solves, retries and incorrect selections across tutorial, recovery and milestone boards. Compare the stored score and opening options with player outcomes before claiming a difficulty or accuracy improvement. [Catalog](../level-generation/CERTIFICATION.md) |
| P1 | Medium | Validate save recovery under external process termination and low storage | Kill the background process at the prior-copy and primary-write boundaries, cold-launch and verify progress and completion keys. Browser corruption and Android recreation have automated coverage. [Test procedure](../testing/SLICE.md) |
| P2 | Medium | Complete reference runtime observations | On an authorized reference installation, record controlled touch, pan, pinch, blocked motion, hint, restart and offline-launch observations with version and network state. [Research boundaries](../research/REFERENCE.md) |
| P2 | Medium | Playtest advanced mechanics outside Classic | Validate discoverability, transitions and interactions on a separate player-facing experimental surface. The current six mechanics have tested host rules and a replaying search solver. [Prototype rules](../game-design/RULES.md) |

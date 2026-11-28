# Android gameplay architecture

The Android activity serves packaged assets at a local HTTPS origin. The WebView handles pointer geometry, camera transforms, SVG drawing, accessibility, sound and persistence. The JVM module `:engine` owns legal moves, lives, undo, hints and completion. Its production sources import only Kotlin and the Java standard library.

## Command boundary

`PuzzleBridge.start` receives the side length, ordered paths and mode, constructs a board, rejects a partial topological sort, then starts a session. Every subsequent gameplay attempt, pause, resume, undo or restart goes through `move(sequence, type, id)`. Each result contains the event, the nearest live blocker and a state snapshot for the renderer. The bridge runs synchronously on the WebView interface thread. Touch movement and animation frames use local coordinates without crossing the bridge. Browser play and the content tools use the existing JavaScript rules implementation. The JVM corpus and seed tests check agreement with independently replayed JavaScript witnesses.

The board compiler checks disjoint unit-length orthogonal steps and rejects self-facing arrows. An ordered set records the distinct arrow IDs along each head ray. Topological sorting costs O(V + E) after ray compilation. A session filters stored blockers by live status. A legal move removes the entire arrow before presentation begins. `Session.dispatch` accepts only the next sequence number. An ignored command leaves the sequence unchanged. History stores the selected ID and the preceding life count. Undo makes that arrow live and restores that count. This also handles a blocked attempt on an already-live arrow.

## Save and restore

A profile contains preferences, puzzle identities, active attempt histories, camera coordinates and completion keys. Epoch-day selects Daily in UTC. Endless persists its tier alongside the puzzle index. Classic geometry and record ordering from the existing catalog are preserved. Old records without tier or pause fields use the original tier schedule and active state.

Each changed profile is serialized before a write. The client stores the previous readable JSON in a second localStorage key, then atomically replaces the primary value. Recovery from malformed primary JSON tries the previous record. With two unreadable records it initializes a fresh profile. Replay validates IDs, move outcomes and history length. A structurally invalid session restarts that board. Wins are keyed by mode/session and index. Replaying a win writes the same key. The Android host suspends audio and saves when backgrounded.

The renderer rebuilds the board after a command. Animation updates one moving path per frame. Full snapshots include the undo stack, which makes serialization cost grow with session length. The 48-cell import limit permits much larger boards than the catalog. Large imports and older WebView versions still need device profiling.

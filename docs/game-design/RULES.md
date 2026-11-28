# Player rules and progression

## Classic, Zen, Endless and Daily

Follow the final segment beyond the arrowhead. Every cell until the grid boundary must be free of live arrows. The tail follows the original path as the arrow exits. The nearest obstacle receives a dashed outline after a blocked tap. Classic starts with three lives and ends when all arrows escape or all lives are lost. Zen permits unlimited blocked attempts. Undo restores the previous committed attempt, including its life cost. Restart uses the same geometry. Pause disables attempts and survives a saved reload.

Daily uses a UTC date and a certified board in the offline library. Everyone on this content version receives the same board for that date. Endless uses deterministic candidate selection. Its first board uses tier 1. After a win, three remaining lives raise the next tier by one, two hold the tier, and one lowers it by one. Tiers range from 0 to 4. Reloading an active session restores its recorded tier. The first hint highlights a legal exit with a preference for immediate unlocks. A repeat hint explains an unlocked arrow or the clear route to the edge.

The first three Classic puzzles introduce the exit rule, the direction of a bend and hints. Starting with puzzle 31, the catalog cycles opening-choice and dependency families. Generous openings are recovery boards. A cascade is marked as a milestone every 32 entries starting at puzzle 36. Difficulty combines depth, opening choices, occupied area and dependencies per arrow. Human difficulty calibration remains a playtest task.

## Input and motion

The nearest polyline or arrowhead within 17 CSS pixels is eligible with assist enabled, or 10 pixels otherwise. Ambiguity within the configured four-pixel margin suppresses the move. A drag exceeding seven pixels, a cancelled pointer and a multi-touch sequence suppress selection. A hold of at least 550 ms identifies the arrow. A second tap within eight pixels and 300 ms is debounced. Pauses and explicit undo clear the tap debounce. Pinch keeps the midpoint's board position anchored as bounds permit. Camera zoom ranges from 1× to 3.5×. The zoom button alternates fit and 2×. Keyboard and accessibility activation use semantic arrow buttons with direction, row and column.

Paper, Night, High contrast, Neon, Pastel and Nature share the same arrow geometry. Hints and blockers have a dashed outline as well as a color change. Reduced motion suppresses travel and completion particles. Short synthesized tones and optional system haptics indicate outcomes.

## Experimental rules 2

The host prototype accepts `rules: 2`, the board side `n`, and tail-to-head `paths`. Fixtures in `tools/test-mechanics.cjs` demonstrate the following optional fields.

| Field | Rule |
|---|---|
| `locks: [[arrow,key]]` | The arrow may escape once all of its specified key arrows have left. |
| `links: [[a,b,...]]` | Selecting any member attempts an atomic group escape. Each member must satisfy locks, gates and its exit ray. Peers vacate together. The moving member's own body still blocks its ray. Groups must be disjoint. |
| `rotating: [arrow]` | A rotate command turns the exit direction clockwise by 90° around the fixed head. The cells occupied by the shaft stay fixed. Four rotations return to the original orientation. |
| `portals: [[entry,exit]]` | A ray entering either empty endpoint resumes one step beyond its mate in the same direction. An occupied segment or a repeated ray cell blocks escape. |
| `gates: [[cell,key]]` | The gate blocks rays until its key arrow leaves. All tests for a linked escape inspect the pre-move state. |
| `mask: [cells...]` | The silhouette limits shaft placement. Empty cells outside the silhouette remain traversable on the way to the rectangular board edge. |

Only escape and rotate advance experimental search. Breadth-first search keys by live mask and per-arrow orientation and resets orientations on removal. A returned witness is replayed before acceptance. An exhausted frontier proves deadlock. Hitting the state limit reports a budget result. The prototype supports up to 16 arrows and defaults to 100,000 visited states. Run `node tools/mechanics.cjs board.json`. Classic and the player-facing import editor use rules 1.

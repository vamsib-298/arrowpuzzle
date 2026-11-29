# Classic campaign: how challenge changes with level

The level number identifies a puzzle; it is **not** a difficulty score. The continuation uses bounded piece counts and varies dependency structure on the same board size. This avoids making targets smaller merely because the player reached a large number. It does not show that players find a particular level easy, hard, or comfortable.

## What ships

Use the **one-based** level number `L` throughout. Levels 1–1,000 retain their stored paths. Later levels use the versioned recipe in [campaign.js](../../app/src/main/assets/campaign.js):

| Level | Grid | Normal target | Reserved recovery target |
|---|---:|---:|---:|
| 1–1,000 | Stored | Stored | Stored |
| 1,001–2,000 | 15 × 15 | 22 | 20 |
| 2,001–10,000 | 15 × 15 | 24 | 20 |
| 10,001 onward | 15 × 15 | 26 | 20 |

An eight-level block starts at 1,001. Its requested templates, in order, are **cascade, gateway, island, knot, cascade, spiral, knot, breather**. The first seven have the stage's normal target; the eighth always requests 20 arrows. This is a fixed recovery *opportunity*, not an inference about player skill, and a template is not a guaranteed property of the result. The seed can change both path shapes and their blocking relationships. A failed candidate can return a certified catalog board instead. Neither the layout nor its difficulty depends on purchases, telemetry, prior mistakes or the date.

## Why not add pieces indefinitely?

A 15 × 15 board has 225 cells. Each arrow needs at least two distinct cells that no other arrow occupies; **112 arrows is an absolute upper bound**, not a packing guarantee. Even a slow hypothetical `22 + floor((L − 1001) / 1000)` schedule (one additional arrow per 1,000 levels) asks for 113 at level 92,001, 120 at 100,000, and 1,020 at 1,000,000. The last would need at least 2,040 cells, or a square of side at least 46. Enlarging the grid to keep up spends space, tap precision or zoom/pan effort; it has no demonstrated cognitive benefit.

A fixed count would avoid that failure but offer no count-based stage change. A logarithmic ramp without a cap only postpones it. A *capped* logarithmic ramp or the current three stages keeps the late-game workload bounded. The shipped stages use exact comparisons rather than floating-point logs of potentially enormous identifiers. Distinct layouts can still have different longest chains and numbers of independent choices at the same count. These alternatives are counterfactual arithmetic, not timed generator or player experiments.

## Interpreting the sample

See the [machine-readable sample](../testing/evidence/v5/campaign-generation.json) and [sampling, witness and duplicate definitions](./PUZZLE_GENERATION_CERTIFICATION.md). **Depth** counts arrows on the longest mandatory chain. **Width** is maximum antichain size (the most pairwise independent arrows), not the number of immediately legal moves. **Opening** counts actually legal first moves. Density is occupied cells divided by total cells.

The round-number milestones 10,000, 100,000 and 1,000,000 all land in the eighth slot. Testing only those numbers would misrepresent the continuation as a stream of 20-arrow breathers. The stratified sample includes whole eight-slot blocks at every measured magnitude.

| One-based level | Source/request | Side | Arrows | Depth | Width | Opening |
|---:|---|---:|---:|---:|---:|---:|
| 1 | catalog | 5 | 4 | 2 | 3 | 3 |
| 10 | catalog | 7 | 5 | 3 | 3 | 3 |
| 50 | catalog | 9 | 9 | 5 | 5 | 5 |
| 100 | catalog | 10 | 9 | 5 | 4 | 4 |
| 500 | catalog | 12 | 17 | 7 | 7 | 4 |
| 1,000 | catalog | 15 | 26 | 10 | 7 | 7 |
| 1,001 | cascade | 15 | 22 | 6 | 10 | 10 |
| 10,000 | breather | 15 | 20 | 4 | 13 | 13 |
| 10,001 | cascade | 15 | 26 | 7 | 11 | 10 |
| 100,000 | breather | 15 | 20 | 3 | 11 | 11 |
| 1,000,000 | breather | 15 | 20 | 3 | 14 | 12 |
| 4,294,967,296 | breather | 15 | 20 | 4 | 14 | 13 |
| 4,294,967,297 | cascade | 15 | 26 | 6 | 9 | 8 |
| 9,007,199,254,740,992 | breather | 15 | 20 | 3 | 12 | 10 |
| 9,007,199,254,740,993 | cascade | 15 | 26 | 10 | 8 | 7 |
| 10⁶⁰ | breather | 15 | 20 | 4 | 13 | 12 |

Across 2,067 continuation IDs, width ranged from **5–21** (median 11), depth **2–16** (median 7), opening **3–20** (median 11) and occupied density **20.9–49.3%** (median 39.1%). The catalog census had median depth 8, width 7, opening 6 and density 50.4%. In particular, level 1,001 is a *step down* in arrows and chain depth from 1,000. Once the size plateaus, median depth per sampled magnitude band is 6 or 7, not a rising function of the level number.

| Requested continuation template | Boards | Median arrows | Median depth | Median width | Median opening | Median free cleanup fraction¹ |
|---|---:|---:|---:|---:|---:|---:|
| Cascade | 518 | 26 | 8 | 10 | 10 | 0.115 |
| Gateway | 258 | 26 | 8 | 10 | 10 | 0.115 |
| Island | 256 | 26 | 3 | 16 | 14 | 0.545 |
| Knot | 514 | 26 | 8 | 10 | 10 | 0.077 |
| Spiral | 256 | 26 | 4 | 15 | 14 | 0.500 |
| Breather | 265 | 20 | 3 | 13 | 12 | 0.600 |

¹ Terminal fraction for which all remaining moves are free along the deterministic DNA hint policy, **not** elapsed time or human effort. Counts include extra anchors and the one knot request that used its packaged fallback.

**Decision:** keep the count cap. Recovery requests yielded fewer arrows, shorter typical chains and more unconstrained cleanup than knots. They are not guaranteed easier: breather depth ranged from 2 to 7, and islands also had median depth 3. Cascade, gateway and knot had the same median depth/width/opening here; six names do not prove six perceptibly distinct experiences. If the goal is stronger perceived progression, first compare player solve time, errors, retries and voluntary hints at the same board size in a consented study, including the 1,000→1,001 transition and recovery slots. Do not silently change existing IDs to force a difficulty ladder.

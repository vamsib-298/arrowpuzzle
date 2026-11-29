# Classic rules-1 campaign: sampled generation certificate

**Result:** 3,067 of 3,067 witnesses cleared the board (67,732 removals). All 2,067 continuation IDs reproduced from a cold generator cache. One deliberately supported outcome was observed: generation returned a packaged fallback. It remained solvable and reproducible, but was a duplicate layout, not a new puzzle. No production identity adjustment is indicated by these checks.

## Reproduce offline

From the repository root, using Node and the checked-out files (no build, network, device, save or database required):

```powershell
node tools\measure-campaign.cjs --check
```

`--check` recomputes the sample and compares **all deterministic results** with [the recorded JSON](../testing/evidence/v5/campaign-generation.json). It does not edit the evidence. Use `--write` instead only to record a new baseline, including that run's timings. The JSON separates repeatable `measurement` from host-dependent `observation`. It fingerprints the tool, production inputs and canonicalization helper as UTF-8 normalized to LF; these are not APK hashes.

## Which boards were tested?

- **Census:** every stored level from 1 through 1,000, compiled from its existing paths. No catalog board is generated from a historical seed.
- **Continuation:** eight successive bands ending at levels 2,000; 10,000; 100,000; 1,000,000; 2³²; 2⁵³; 2⁶⁴; and 10⁶⁰, inclusive. Each starts one level beyond the previous endpoint (first starts at 1,001). Divide its complete, cycle-aligned eight-level blocks into 32 equally spaced integer bins; choose one block per bin using a fixed SHA-256 fraction and test all eight levels. This yields 2,048 stratified picks, covering every reserved slot. Add explicit milestones and both sides of index-representation boundaries, then deduplicate by exact level. All level arithmetic uses `BigInt` before routing through the production converter.
- **Representative lookup:** `measurement.representatives` lists the one-based decimal level, ID, source, seed/template where applicable, structural metrics and ordered-layout SHA-256. For example, user level 2³² has index 2³²−1; 2³²+1 has index 2³². User level 2⁵³ still has a safe numeric index (2⁵³−1); 2⁵³+1 uses the first non-safe index, represented by a decimal string.

This is a fixed, reproducible stratification, **not** uniform random sampling over all levels, player traffic, digit lengths or seeds. An observation in one band does not certify every level between samples. Loading a very long decimal string costs time proportional at least to its length even though board size is capped.

## What was certified?

1. For a continuation ID, call the shipped `Campaign.describe` and `Campaign.generate`. Use the production solver's witness for a generated board. Use the shipped **stored** witness for a catalog board or packaged fallback. If the reported source is a fallback, compare the actual layout with the named stored board. No output is patched to make it pass.
2. Independently validate the path geometry on a fresh cell grid: every segment is orthogonally adjacent, in bounds and non-overlapping. Replay the entire witness, once per surviving arrow. From the last segment, step along its heading to the edge, reject any occupied cell, erase only that arrow's cells and require the board to end empty. This checker has no engine calls, blocker edges or solver metadata. Negative controls reject a blocked first move, a repeated arrow and a truncated witness.
3. Check distinct level IDs. For every sampled continuation level, empty the process-local generator cache, request the board again and compare a fingerprint including the full descriptor, source, ordered layout and witness. The sample digest commits to those results in numeric order. A correct witness proves a way to clear the sampled board, not a unique solution.
4. Compute depth and exact poset width using [PuzzleDNA](../../app/src/main/assets/dna.js). Also record opening choice count, occupied density and the ratio of terminal moves where every remaining arrow is free along PuzzleDNA's hint-policy replay. These are structural measurements; the independent checker verifies witnesses, not the matching algorithm or the suitability of hints.

**Duplicate definitions:** `exact` hashes side length and ordered, directed paths; `equivalent` hashes the catalog tool's directed-path canonical form after translation, rotation/reflection and path reordering (ignoring empty margins, including grid size). `structuralSignature` groups equal arrow count, depth, component count and sorted blocker/dependent degree pairs; matches need not be isomorphic or look alike. Each duplicate count is the number of observations after the first in its group, not the number of matching pairs. Seed repetition is tracked separately from board repetition.

**Timing boundary:** first-pass catalog time is compilation from stored paths. Continuation time includes `describe` plus `generate` and its built-in certification/fallback, but not parsing the user's input, the harness's subsequent witness creation/replay, DNA, canonicalization, or rendering. These are single-process monotonic wall-clock observations with normal JIT, cache, scheduling and GC effects; percentile ranks use the nearest rank, not interpolation. No cold-start SLA, FPS, touch-target, Android or human difficulty result follows from these numbers.

## Result details and limits

| Check | Observation |
|---|---|
| Source | 1,000 catalog; 2,066 new generated-source outputs; 1 packaged fallback out of 2,067 continuation IDs (0.048% of this sample, not a population failure rate). |
| Observed fallback | Level `2113357115087061268`, requested knot, seed `333820653`, fell back to the exact paths of catalog level 998. Its distinct campaign ID was preserved; the stored witness passed independent replay. |
| Identity and repeats | All 3,067 level IDs distinct, all 2,067 continuation seeds distinct. 3,066 different ordered layouts; 3,066 different canonical layouts. The one repeat in each case was the catalog fallback. |
| Structural repeats | 3,055 different degree/depth signatures across 3,067 levels; 12 repeated observations including the fallback. Different signatures establish a difference under this metric; equal signatures alone do not establish equal puzzles. |
| Node v26.13.0, Windows x64, first-pass time | Catalog compilation p50 **0.058 ms**, p95 **0.114 ms**, max **4.603 ms**. Continuation description/generation p50 **0.326 ms**, p95 **0.701 ms**, max **8.100 ms**. The first generated lookup (1,001) took **4.627 ms**. These measurements do not include rendering and are not upper bounds. |
| Deterministic sample SHA-256 | `9ef0b75b53a230e5e25c3fab92fdf00da72dc6cb036bee257f0c3881a61920e9` (separate from file-content hashes and timing). |

See [the difficulty growth model](./DIFFICULTY_GROWTH_MODEL.md) for milestones, width/depth and template comparisons. An address space extending past safe JS integers is **not** a promise of infinitely many different puzzles: the hashed seed is 32 bits and there are finitely many stage/template configurations. The generator's internal bounded placement/fill strategy may fail, and the final campaign fallback reuses one of 16 stored boards. Even a non-colliding seed can yield geometrically or visually similar output.

This evidence is for Classic rules-1 board generation under the exact measured inputs. It does not certify every ID, absence of near-duplicates or implementation defects, uniform randomness, saves, active-board pinning, worker cancellation, UI progression, concurrency, physical-device performance, or players' perceived difficulty. Those require separate observations.

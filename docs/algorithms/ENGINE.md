# Algorithms and evidence

The Android rules now run in the Kotlin module. Board construction validates geometry and indexes ordered blockers. The Kotlin solver and the JavaScript generator agree on all packaged solution orders and the accepted boards in the 100,000-seed test. Experimental rotations, locks, links, gates, portals and masks use an independent bounded search over removal and orientation states. [Engine architecture](../architecture/KOTLIN-SLICE.md) · [Mechanic semantics](../game-design/RULES.md) · [Test procedure](../testing/SLICE.md)
| Algorithm | Cost | Implementation | Verification |
|---|---|---|---|
| Occupancy, geometry validation and ray indexing | O(n² + C + A·n) time and O(n² + C + E) space | engine.js compile | Hand fixtures and 4,899,909 live blocker comparisons with an independent coordinate oracle |
| Kahn sorting and longest DAG depth | O(A + E) time and space | engine.js solve | Independent solution replay and small-board reference search |
| Strongly connected components | O(A + E) | tools/lab.cjs components | Mutual block cycle separated from an unblocked component |
| Exhaustive reference search | O(2^A) subsets, polynomial work per subset; bounded to 12 arrows | tools/lab.cjs brute | 811 solvable and 189 unsolvable small boards agreed with graph solver |
| Reverse construction | At most 360 attempts per candidate; each bounded by path and ray length | tools/content.cjs generate | Certify reverse insertion order and independent solver order; replay through live command reducer |
| Canonical fingerprint | Eight transforms, O(8(C + A log A)) plus string comparison costs | tools/content.cjs canonical | Translation-normalized rotated and reflected geometry, compared over accepted content |
| Hit testing | O(C) per tap | touch.js pick | 100,000 proximity cases compared to analytic segment distances |
| Arc-length travel | O(path length) per rendered arrow frame | touch.js samplePath | 61 bend-crossing samples preserve length |
| Structural descriptors and simulations | 8 model runs per sampled board; bounded turns | tools/lab.cjs | Fixed seeds and repeated trace equality; real-player calibration remains open |

n is board side, C occupied cells, A arrows, E distinct blocker edges. The stress report measures complete generation and certification on the host; these figures include more than the graph sort. No Android frame or input latency measurement is inferred.

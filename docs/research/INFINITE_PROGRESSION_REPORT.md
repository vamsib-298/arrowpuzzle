# Infinite Progression Comparison Report (C006-06)

- **Raw outputs:** [`research/v6/results_gen_solver_prog.json`](../../research/v6/results_gen_solver_prog.json), [`docs/testing/evidence/v5/campaign-generation.json`](../testing/evidence/v5/campaign-generation.json), [`docs/testing/evidence/v5/campaign-browser.json`](../testing/evidence/v5/campaign-browser.json).
- **Related specification:** [`INFINITE_PROGRESSION_ARCHITECTURE.md`](./INFINITE_PROGRESSION_ARCHITECTURE.md).

## 1. Formula Comparison at Scale (`Level 1` to `Level 1,000,000+`)

Skein's `LevelProgression.kt:7-29` computes:
$$h = \max\!\left(1,\; 5 + \lfloor(L-1)/2\rfloor - 3\lfloor L/10\rfloor\right),\quad w = \max\!\left(1,\; 5 + \lfloor L/2\rfloor - 3\lfloor L/10\rfloor\right),\quad \text{lives} = \max(1, 5 - \lfloor L/10\rfloor)$$

Because $\lfloor L/2 \rfloor - 3\lfloor L/10 \rfloor \approx 0.2 L$, **Skein's board dimensions grow linearly without bound**:

| Level $L$ | Skein Grid ($W \times H$) | Skein Cells | Skein Max Len | Skein Lives | Arrow Atlas `campaign.js` Grid & Cap | Arrow Atlas Lives |
|---:|---|---:|---:|---:|---|---:|
| `1` | `5 × 5` | `25` | `4` | `5` | Packaged `atlas-0001`: `5 × 5` (`4` arrows) | `3` |
| `10` | `7 × 6` | `42` | `8` | `4` | Packaged `atlas-0010`: `7 × 7` (`5` arrows) | `3` |
| `50` | `15 × 14` | `210` | `28` | `1` | Packaged `atlas-0050`: `9 × 9` (`9` arrows) | `3` |
| `100` | `25 × 24` | `600` | `30` | `1` | Packaged `atlas-0100`: `10 × 10` (`9` arrows) | `3` |
| `500` | `105 × 104` | `10,920` | `30` | `1` | Packaged `atlas-0500`: `12 × 12` (`17` arrows) | `3` |
| `1,000` | `205 × 204` | `41,820` | `30` | `1` | Packaged `atlas-1000`: `15 × 15` (`26` arrows) | `3` |
| `1,001` | `205 × 205` | `42,025` | `30` | `1` | Deterministic `campaign:1:g2:r1:1001`: `15 × 15` (`<= 26` arrows) | `3` |
| `10,000` | `2,005 × 2,004` | `4,018,020` | `30` | `1` | Deterministic `campaign:1:g2:r1:10000`: `15 × 15` (`<= 26` arrows) | `3` |
| `100,000` | **`20,005 × 20,004`** | **`400,180,020` (OOM)** | `30` | `1` | Deterministic `campaign:1:g2:r1:100000`: `15 × 15` (`<= 26` arrows) | `3` |
| `1,000,000` | **`200,005 × 200,004`** | **`40,001,800,020` (Overflow)** | `30` | `1` | Deterministic `campaign:1:g2:r1:1000000`: `15 × 15` (`<= 26` arrows) | `3` |
| `9,007,199,254,740,993` | Int32 overflow (`Int` max `2.14B`) | Impossible | — | — | **Verified live** via `BigInt`-safe decimal string index + exact snapshot persistence (`CampaignProgressionTest` & `test-campaign-browser.cjs`) | `3` |

## 2. Key Engineering Findings

1. **Skein becomes unplayable at high levels:** Dropping to **1 life** permanently at Level 40+ punishes a single accidental touch with immediate failure, and unbounded linear grid growth causes `41,820`-cell boards by Level 1,000 (requiring 51 s entry stagger before Skein added its 1.5 s cap) and guaranteed OOM at `100,000+`.
2. **Arrow Atlas stays device-certified indefinitely:** Packaged levels `1..1,000` remain preserved byte-for-byte (with `1,000/1,000` witnesses verified), and levels `1,001+` use deterministic `campaign:1:g2:r1:<decimal>` FNV-1a seeds bounded at `15×15`, `<= 26` arrows, constant `3` lives, single-successor worker prefetch, and certified fallback.
3. **Honest mathematical limit:** A bounded `15×15` configuration space with a 32-bit FNV-1a seed cannot yield infinitely many *unique* layouts (exact seed collisions exist, e.g., levels `951579239` and `3972092464` share seed `4174078576`, tested explicitly in `test-campaign.cjs`), while maintaining distinct level IDs, save keys, and idempotent reward keys indefinitely.

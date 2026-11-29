# ARROW ATLAS — COMPETITOR BLACK-BOX RESEARCH (V5-02)

Sections 1–7 preserve the initial storefront scan and its limitations.
**[Section 8](#8-follow-up-evidence)** adds publisher screenshots, dated review
testimony, additional store checks and a directly exercised web tutorial.
No native competitor was installed or played.

**Date accessed:** 2026-11-28 (all sources below).

---

## 1. Method, Evidence Classes & Limitations (initial scan)

| Class | Meaning | Used here |
|---|---|---|
| `STORE-DESC` | Developer-authored text on an official store listing (Google Play page, or Apple App Store record via Apple's iTunes Search/Lookup API) | Yes |
| `STORE-META` | Store-generated metadata (version, size, min OS, rating count, Data-safety form, "Updated on") | Yes |
| `HANDS-ON` | Direct observation of the running app | **None.** No software installed, no account used, no emulator or personal browser touched. |
| `TRAILER/SCREENSHOT` | Developer-published images/video | **Not analysed.** Screenshot URLs appeared in Play pages, but no review was done and no creative asset is copied. |

- **No hands-on facts.** Every "visible" cell is a statement in a developer's own listing, not an observed behaviour. Anything absent is `not verified` (NV).
- **Play page rendering limits.** The fetch tool returned only the "Data safety" block for four Play pages: `com.ecffri.arrows`, `com.onnilab.arrows.out.puzzle`, `com.jctswbglsm.SwipeAway`, `com.easybrain.arrow.puzzle.game` (retried with `gl=US`; same result). For these, no Play description is available. Apple listings are used instead and labelled as such.
- **Dates on Play pages.** Play shows "Updated on" dates in Nov 2026 (Nov 15–24). Cited as shown.
- **No user reviews or player-experience claims** are used. Play pages also carry reviews; none are paraphrased.
- **Title ambiguity.** Several requested names are generic with many unrelated listings (see §2). Exact-title matches were preferred; otherwise the nearest first-party listing is named and flagged.
- **Store numbers are not performance evidence.** Rating counts and install bands are store metadata only.

---

## 2. Title Resolution (Requested Name → Listing Studied)

| Requested | Listing studied | Developer | Platform / ID | Resolution note |
|---|---|---|---|---|
| Arrows – Puzzle Escape | **Arrows – Puzzle Escape** | Lessmore GmbH | Play `com.ecffri.arrows`; iOS `6748397500` | Exact title, appears in Play search ([search](https://play.google.com/store/search?q=arrow%20escape&c=apps&hl=en-US)). Other listings share the exact name (JADAV INFOSYS `com.arrow.puzzle.game.premium`; Vishal Premjibhai Bhimani `com.infinity.arrowspuzzleescape`), so the name alone is not unique. The Bhimani listing is covered in §3.2. |
| Arrow Tap | **Arrow Tap: Brain Puzzle** (Play); **Arrow Tap Out - Escape Puzzle** (iOS) | unique lab; 桂美 赵 | Play `com.uniquelab.arrowtap`; iOS `1641904583` | **No listing titled exactly "Arrow Tap".** Play search shows 10+ "Arrow Tap …" titles ([search](https://play.google.com/store/search?q=arrow%20tap&c=apps&hl=en-US)). Two closest matches chosen; they are different products. |
| Arrow Escape | **Arrow Escape** | klebo | Play `io.klebo.arrows` | Exact title; a **TV-remote (D-pad)** edition per its own description. |
| Arrows Out | **Arrows Out — Puzzle Game** (Play); **Arrows Out - Color Escape** (iOS) | Onni Lab; SurePlay Limited | Play `com.onnilab.arrows.out.puzzle`; iOS `6755671211` | Nearest titles; different publishers. Onni Lab Play description not retrievable (§1). |
| Tap Away | **Tap Away** (Play); **Tap Away 3D** (iOS) | Popcore Games / Popcore GmbH | Play `com.jctswbglsm.SwipeAway`; iOS `1568058543` | Exact Play title but description not retrievable. The iOS text is for the 3D block game "Tap Away 3D", not an arrow game. |
| Unblock Me | **Unblock Me** | Kiragames Co., Ltd. | Play `com.kiragames.unblockmefree`; iOS `315019111` | Exact title. |
| Extra (arrow genre) | **Arrow Puzzle: Tap Puzzle Games** (Play) / **Arrow Puzzle - Tap Arrows Away** (iOS) | Easybrain / Easybrain Ltd | Play `com.easybrain.arrow.puzzle.game`; iOS `6755482314` | Not user-named; added as a large arrow competitor. |
| Extra (minimal, long-running) | **Mini Metro** | Dinosaur Polo Club Limited | iOS `837860959` | Play listing not fetched. |

---

## 3. Per-Title Findings

Legend: **D** = the developer's listing says this. **M** = store metadata. **NV** = not verified.

### 3.1 Arrows – Puzzle Escape — Lessmore GmbH

- **URLs:** iOS <https://apps.apple.com/us/app/arrows-puzzle-escape/id6748397500>; Play <https://play.google.com/store/apps/details?id=com.ecffri.arrows> (description not retrievable).
- **Source:** Apple lookup record, `https://itunes.apple.com/lookup?country=us&id=6748397500`.
- **M:** v0.25.0; first release 2025-08-09; current version 2026-11-13; iOS 15.0+; ~247 MB; Free; rated 9+; 10 languages; Games/Puzzle/Casual; Game Center; 558,814 ratings. Play Data safety: may share/collect "Device or other IDs"; encrypted in transit; "Data can't be deleted" (<https://play.google.com/store/apps/datasafety?id=com.ecffri.arrows>).
- **D, gameplay:** "extract each arrow without causing a collision"; "no timers"; "thousands of handcrafted levels with increasing complexity"; "Hint system"; closing line "Can you clear the grid without losing a single heart?" (implies hearts exist).
- **D, design:** "Clean, minimalist design"; "Relaxing, no-pressure gameplay".
- **NV:** first launch/tutorial, HUD, heart count, hint cost/limit, ads and IAP (text silent; Apple IAP panel not read), offline, settings, accessibility, persistence, performance.

### 3.2 Arrows – Puzzle Escape — Vishal Premjibhai Bhimani (same name, different product)

- **URL:** <https://play.google.com/store/apps/details?id=com.infinity.arrowspuzzleescape&hl=en-US> ("Updated on Nov 24, 2026").
- **D, rules:** tap an arrow to make it fly away; it escapes only if nothing blocks it; hitting another arrow is a "wrong tap"; "limited number of lives (3 wrong attempts) per level"; "Shuffle" tool to "randomize the arrow directions".
- **D, content:** "100+ Hand-Crafted Levels" in "increasing difficulty tiers"; silhouette boards (hearts, stars, animals, rockets, trees, mandalas); neon colours on a "pure black background"; named exit animations (Spiral, Spin-Fade, Tornado, Slingshot); "Immersive Audio".
- **M:** Data safety: "Device or other IDs" shared/collected; encrypted in transit. What's new: "More levels and improvement".
- **NV:** tutorial, HUD layout, hint, ads/IAP, offline, settings, accessibility, persistence, performance; effect of Shuffle on solvability.

### 3.3 Arrow Tap: Brain Puzzle — unique lab (Play)

- **URL:** <https://play.google.com/store/apps/details?id=com.uniquelab.arrowtap&hl=en-US> (Updated Nov 23, 2026).
- **D, rules/lives:** a blocked arrow "stops"; tapping a blocked arrow loses a heart; "3 hearts in each level"; "Out of hearts? Continue and keep playing, or try the level again."
- **D, aids:** "Use a Hint, or turn on Lines to see where each arrow will go."
- **D, progression:** "Bigger boards and longer arrows as you play"; "50+ board shapes"; "A new color theme and a new scene every 20 levels"; "up to 3 stars in every level"; Picture Collection; math puzzles between levels; "Daily Challenge" with streak; optional Leaderboard (name/country shown only if you join).
- **D, offline:** "Play the levels offline, anytime and anywhere".
- **D, store-stated changes:** "Coins, Diamonds, avatars, frames, Daily Rewards and Quests are removed"; "better ads" (ads exist; format not stated).
- **M:** Data safety lists many types (Location, Personal info and 4 others) collected and shared; deletion can be requested.
- **NV:** first launch/tutorial, HUD, hint quantity/cost, IAP, settings, accessibility, persistence mechanism, performance.

### 3.4 Arrow Tap Out - Escape Puzzle — 桂美 赵 (iOS)

- **URL:** <https://apps.apple.com/us/app/arrow-tap-out-escape-puzzle/id1641904583> (Apple lookup record).
- **M:** v2.0.3; first release 2022-08-26; current version 2026-06-23; iOS 15.6+; ~166 MB; Free; 4+; 1 language; **listed genre Productivity/Utilities (not Games)**; 26,161 ratings. Notes: "Optimize the minor issues in daily challenges."
- **D:** "tap and release arrows to create chain reactions"; "Thousands of Handcrafted Levels"; "no distractions or timers"; "Hint System".
- **NV:** hearts/lives (text says "without a single mistake" but states no lives system), tutorial, HUD, ads/IAP, offline, settings, accessibility, persistence, performance.

### 3.5 Arrow Escape — klebo (Play, TV edition)

- **URL:** <https://play.google.com/store/apps/details?id=io.klebo.arrows&hl=en-US> (Updated Nov 15, 2026).
- **D, rules:** an arrow slides out only in its pointed direction; "if another arrow is in the way it bounces back and you lose a heart".
- **D, lives/stars/hints:** "Three hearts per level and up to three stars for a clean solve"; "Hints show an arrow that can leave when you get stuck"; "No timers".
- **D, progression:** "400 puzzles that start easy and grow into big, tricky boards"; "Hard and Super Hard levels"; shaped boards.
- **D, controls/persistence:** D-pad to choose, centre button to launch, BACK to pause; "Progress is saved automatically".
- **D, other:** "easy-to-read graphics designed for the big screen"; relaxing music and sound effects.
- **M:** Data safety: may share Location and Device or other IDs; collects Location, App activity and 2 others; encrypted in transit; deletion can be requested. What's new: "Improvements and fixes."
- **NV:** tutorial, ads/IAP, offline, accessibility, settings contents, performance.

### 3.6 Arrows Out — Puzzle Game (Onni Lab, Play) and Arrows Out - Color Escape (SurePlay, iOS)

- **Play (Onni Lab):** <https://play.google.com/store/apps/details?id=com.onnilab.arrows.out.puzzle>. Only Data safety retrievable: may share "Device or other IDs"; collects App activity, App info and performance, and Device or other IDs; encrypted in transit. **Blocker: page body not returned by the fetch tool; no other source substituted.**
- **iOS (SurePlay Limited, separate product):** <https://apps.apple.com/us/app/arrows-out-color-escape/id6755671211>. M: v2.0; first release 2025-11-29; current 2026-07-22; iOS 15.0+; ~298 MB; Free; 4+; 7 languages; Games/Puzzle; 647 ratings.
- **D (SurePlay):** a tapped arrow will "shoot off in its facing direction until it hits a wall or another arrow"; "An arrow can only move and ultimately escape if its path is clear ahead"; "chain reactions"; "Hundreds of carefully designed stages".
- **NV:** hearts/lives, hints, tutorial, HUD, ads/IAP, offline, settings, accessibility, persistence, performance for both.
- **Seen, not studied:** SUPERGAME "Arrow Out Puzzle", iOS `6753965803` ([lookup](https://itunes.apple.com/lookup?country=us&id=6753965803)): "No timer", "Gradual progression from easy to expert difficulty".

### 3.7 Tap Away — Popcore (Play) / Tap Away 3D — Popcore GmbH (iOS)

- **Play:** <https://play.google.com/store/apps/details?id=com.jctswbglsm.SwipeAway>. Only Data safety retrievable: may share App activity; collects Location, App activity and 2 others; encrypted in transit; "Data can't be deleted". **Blocker: description not returned.**
- **iOS ("Tap Away 3D"):** <https://apps.apple.com/us/app/tap-away-3d/id1568058543>. M: v169.5.11; first release 2021-05-21; current 2026-11-27; ~469 MB; Free; 12+; 228,148 ratings.
- **D:** a block puzzle, not an arrow game — "Tap the blocks to make them fly away"; blocks fly in one direction; swipe to rotate a 3D shape; skins/themes; "PLAY the full 3D puzzle game experience offline".
- **Inference:** shares the tap-to-eject family but is 3D with different rules; adjacent genre example only.
- **NV:** lives, hints, tutorial, HUD, ads/IAP, settings, accessibility, persistence.

### 3.8 Unblock Me — Kiragames Co., Ltd.

- **URLs:** Play <https://play.google.com/store/apps/details?id=com.kiragames.unblockmefree&hl=en&gl=US> ("Updated on Nov 18, 2026"; Android and Windows); iOS <https://apps.apple.com/us/app/unblock-me/id315019111>.
- **D, content:** "over 18,000 puzzles"; modes "Relax & Challenge"; "Easy Game Tutorials"; "Daily Rewards - Free Hints!"; seasonal "Free Themes".
- **D, offline/persistence:** "can be played ONLINE and OFFLINE. The game progress will sync as soon as the device is online again."
- **M, monetisation:** Play card shows "Contains ads" and "In-app purchases". iOS release notes mention a "Remove Ads" purchase and "x2 Hints on daily reward" for that purchaser.
- **M:** iOS v3.0.9; first release 2009-05-16; current 2026-10-07; ~209 MB; 4+; 1 language; 41,692 iOS ratings; Play band 50M+ downloads, rated 3+. Play Data safety: may share Location, App activity and 2 others; "No data collected" declared; deletion can be requested.
- **D, store reply (developer-authored, dated Aug 2, 2017, possibly outdated):** a developer reply on the Play page says ads "will appear every 4 puzzles you complete" and can be removed via the "Remove Ads" purchase. A dated developer statement, not current-behaviour evidence.
- **NV:** current ad cadence, hint economy detail, HUD, accessibility, settings, performance. No lives system is mentioned.

### 3.9 Arrow Puzzle — Easybrain (extra)

- **URL (iOS):** <https://apps.apple.com/us/app/arrow-puzzle-tap-arrows-away/id6755482314>. Play page `com.easybrain.arrow.puzzle.game` returned only Data safety: "Location, Financial info and 3 others".
- **M:** v1.6.0; first release 2026-02-18; current 2026-10-29; ~256 MB; Free; 12+; 20 languages; 38,175 ratings. Notes: "Performance and stability improvements".
- **D, lives/hints:** "If you tap an arrow whose path is blocked, you lose a life. Lives are limited on each level, but you can always rethink your plan and try again"; hints "highlight an arrow that can safely escape".
- **D, progression:** "Hundreds of handcrafted … puzzles"; "Daily Challenges … monthly challenges, and collect unique trophies"; "No timer".
- **NV:** life count, hint supply, ads/IAP details (a "Financial info" data-safety entry is not proof of any particular IAP), offline, accessibility, persistence, performance.

### 3.10 Mini Metro — Dinosaur Polo Club (extra, minimal)

- **URL:** <https://apps.apple.com/us/app/mini-metro/id837860959>.
- **M:** v1.57; first release 2015-12-25; current 2026-10-20; ~201 MB; **$3.99 paid**; 4+; 25 languages; Game Center; 31,954 ratings.
- **D:** modes Normal, Endless, Extreme, Creative; "Daily Challenge"; "Colorblind and night modes"; random city growth ("each game is unique").
- **NV:** tutorial, HUD, ads (not stated either way), offline, persistence, performance.

---

## 4. Cross-Title Comparison (Listing-Stated Only)

| Title | Lives/hearts | Hints | Level count (D) | Ads/IAP evidence | Offline (D) | Persistence (D) | Accessibility (D) |
|---|---|---|---|---|---|---|---|
| Arrows – Puzzle Escape (Lessmore) | hearts implied | yes | "thousands" | NV | NV | NV | NV |
| Arrows – Puzzle Escape (Bhimani) | 3 wrong taps | Shuffle tool | 100+ | NV | NV | NV | NV |
| Arrow Tap: Brain Puzzle | 3 hearts, continue/retry | Hint + "Lines" | "lots" | "better ads" | yes | NV | NV |
| Arrow Tap Out (iOS) | NV | yes | "thousands" | NV | NV | NV | NV |
| Arrow Escape (klebo, TV) | 3 hearts | yes | 400 | NV | NV | auto-saved | D-pad/remote controls |
| Arrows Out (Onni Lab / SurePlay) | NV | NV | "hundreds" (SurePlay) | NV | NV | NV | NV |
| Tap Away / Tap Away 3D | NV | NV | NV | NV | yes (3D iOS text) | NV | NV |
| Unblock Me | not mentioned | daily free hints | 18,000+ | ads + IAP (store card) | yes | syncs when online | NV |
| Arrow Puzzle (Easybrain) | limited lives | yes | "hundreds" | NV | NV | NV | NV |
| Mini Metro | n/a | n/a | n/a | paid | NV | NV | colourblind + night modes |

---

## 5. Observations vs. Inferences

**Observed in first-party listing text:**

1. Arrow Tap: Brain Puzzle, klebo's Arrow Escape and the Bhimani "Arrows – Puzzle Escape" state three hearts / "3 wrong taps". Easybrain says "limited" lives without a number. Lessmore alludes to hearts.
2. klebo, Easybrain and Arrow Tap: Brain Puzzle state hints; klebo and Easybrain say a hint shows an arrow that can leave. Lessmore and Arrow Tap Out state a hint system without mechanics.
3. All arrow-genre listings that mention timing say there are no timers.
4. Content volumes range from 100+ (Bhimani) through 400 (klebo) to "thousands" (Lessmore, Arrow Tap Out) and 18,000+ (Unblock Me).
5. Retention wrappers appear in listings: daily challenge with streak (Arrow Tap: Brain Puzzle), monthly challenges and trophies (Easybrain), picture collections, scene/colour changes every 20 levels, daily free hints (Unblock Me).
6. Few listings state accessibility or settings: Mini Metro (colourblind/night modes) and klebo (TV controls, pause). The rest say nothing.
7. Arrow Tap: Brain Puzzle's own what's-new says it removed coins, diamonds, avatars, frames, daily rewards and quests.

**Inferences (not verified):**

- Heart-loss rules are common to the arrow genre as marketed; whether each game enforces them as described is untested.
- Frequent "no timers"/"relaxing" wording suggests a category positioning; it is marketing language, not play evidence.
- Absence of accessibility statements in a listing does not show the features are absent.

---

## 6. Implications for Arrow Atlas (No Feature Prescriptions)

- **Evidence base is store text only.** Anything depending on first-run flow, HUD, ad timing, hint economy, performance or accessibility needs hands-on or trailer evidence, which was not obtained. Open items.
- **Lives, hints and no-timer framing are common listing ground.** Arrow Atlas's hint and mistake systems can be compared against §4 once the team defines what to measure.
- **Scale claims vary widely** (100+ to 18,000+) and are unaudited. Arrow Atlas's own level counts and certification can be positioned against them.
- **Meta-layers differ from the core loop** (dailies, collections, themes). Whether they matter to Arrow Atlas's goals is undecided here.
- **Data-safety declarations differ across listings;** most Play pages seen declare shared device IDs. Arrow Atlas's own privacy posture can be compared later; no competitor SDK use is asserted.
- **Naming collisions are real** (§2). Future tracking should pin package/store IDs.

---

## 7. Source Index (all accessed 2026-11-28)

| Source | URL |
|---|---|
| Play search "arrow tap" | https://play.google.com/store/search?q=arrow%20tap&c=apps&hl=en-US |
| Play search "arrow escape" | https://play.google.com/store/search?q=arrow%20escape&c=apps&hl=en-US |
| Play search "arrows out" | https://play.google.com/store/search?q=arrows%20out&c=apps&hl=en-US |
| Play search "tap away" | https://play.google.com/store/search?q=tap%20away&c=apps&hl=en-US |
| Play search "unblock me" | https://play.google.com/store/search?q=unblock%20me&c=apps&hl=en-US |
| Play: Bhimani Arrows – Puzzle Escape | https://play.google.com/store/apps/details?id=com.infinity.arrowspuzzleescape&hl=en-US |
| Play: Arrow Tap: Brain Puzzle | https://play.google.com/store/apps/details?id=com.uniquelab.arrowtap&hl=en-US |
| Play: klebo Arrow Escape | https://play.google.com/store/apps/details?id=io.klebo.arrows&hl=en-US |
| Play: Unblock Me | https://play.google.com/store/apps/details?id=com.kiragames.unblockmefree&hl=en&gl=US |
| Play (Data safety only): Lessmore, Onni Lab, Popcore Tap Away, Easybrain | `com.ecffri.arrows`, `com.onnilab.arrows.out.puzzle`, `com.jctswbglsm.SwipeAway`, `com.easybrain.arrow.puzzle.game` |
| Apple lookup API (US) | https://itunes.apple.com/lookup?country=us&id=6748397500,315019111,1641904583,6755671211,6753965803,1568058543,6755482314,837860959 |
| Apple search API (US) | https://itunes.apple.com/search?entity=software&country=us&term=… |

**Not accessed:** publishers' own websites, trailers, in-app screens, App Store IAP panels and privacy-label pages, hands-on gameplay.

## 8. Follow-up evidence

**28 November 2026, US storefronts.** The second pass recovered the Play
descriptions for Lessmore, Onni Lab, Popcore and Easybrain using the public
detail URL with `hl=en_US&gl=US`, and inspected selected Apple purchase panels.
This supersedes the *retrieval limits*, not the dated record above. No sign-in,
purchase, APK extraction or copying of art, levels or implementation was needed.

**Reading the register:** L = publisher description; M = store metadata or
purchase panel; S = directly inspected promotional still; T = one reviewer's
testimony; W = direct interaction with the public **web** edition. None of L,
M, S or T is a mobile playtest. An omitted feature means **unverified for that
game**, not absent. An empty accessibility declaration does not mean inaccessible.

The checklist applied to **each** reference below is: first launch, tutorial,
home, gameplay HUD, level structure, arrow-count growth, dependency complexity,
touch selection, rapid taps, arrow motion, collision, lives, hint behavior,
retry, victory, failure, rewards, advertisements, purchases, subscriptions,
offline operation, themes, graphics, sound, haptics, accessibility,
performance, persistence and player complaints. Each row gives the available
evidence; **every other checklist item for that row is unverified**. For tiles,
pipes and rope games, arrow count/motion is not applicable. A *total number of
levels* is not a measurement of arrows per level, branching or chain depth.

| Reference / primary source | Additional evidence and boundaries |
|---|---|
| 1. [Lessmore: Arrows – Puzzle Escape](https://www.lessmore.games/) ([Apple](https://apps.apple.com/us/app/arrows-puzzle-escape/id6748397500)) | **S:** The [first iPhone still](https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/ad/d0/43/add043a3-b812-a31c-a6d2-59651185320d/1290x2796_Gameplay_Arrows_updated_5.png/320x480bb.jpg) shows three hearts above a dark, bent-arrow silhouette on white. It does not show how a heart is lost. **M:** Apple lists hints, global-life refill and one-, three- and six-month ad-removal items; auto-renewal is not established by their names. **T:** A Nov 25, 2025 Play review reports simultaneous intersecting exits without damage; a Feb 21, 2026 review reports failure to advance and a missing hint. Neither is controlled rapid-tap evidence. |
| 2. [Bhimani: Arrows – Puzzle Escape](https://play.google.com/store/apps/details?id=com.infinity.arrowspuzzleescape) | **L, initial scan only:** Three wrong taps, themed silhouettes, named motion effects, audio, shuffle and 100+ levels. Shuffle is not a hint. No proof that it preserves solvability; a title match does not make this Lessmore's app. |
| 3. [unique lab: Arrow Tap: Brain Puzzle](https://play.google.com/store/apps/details?id=com.uniquelab.arrowtap) | **L:** Three hearts; a blocked arrow stops; after failure the listing offers continue or retry. Optional Hint and Lines are distinct. Larger boards/longer arrows, stars, more than 50 shapes, and offline levels. Daily challenge is a math puzzle. Its stated removal of coins, diamonds and quests does not prove that removing them improved retention. **M:** Play labels ads. Price of continue and arrow-count curve unknown. |
| 4. [Arrow Tap Out – Escape Puzzle, iOS](https://apps.apple.com/us/app/id1641904583) | **L:** Chain reactions and optional hints. **M:** Productivity category; no IAP list displayed in the inspected panel. Neither the category nor a missing panel establishes actual payments, lives or hint supply. Different developer from row 3. |
| 5. [klebo: Arrow Escape](https://play.google.com/store/apps/details?id=io.klebo.arrows) | **L:** TV D-pad selection, center to launch, Back to pause; obstruction causes recoil and a lost heart. Three hearts, up to three stars, 400 puzzles, hints, auto-save, music and sound. **M:** Ads label. This is not touch-accuracy or phone accessibility evidence. |
| 6. [OmStudio: Arrow Escape](https://play.google.com/store/apps/details?id=com.OmStudio.ArrowEscape) | **L:** Release notes describe daily procedural puzzles, monthly trophies, day/night themes and selectable boosters including a hint and gridlines. **M:** Ads and IAP labels. No graph, life, retry or generator implementation inferred. |
| 7. [Onni Lab: Arrows Out](https://play.google.com/store/apps/details?id=com.onnilab.arrows.out.puzzle) | **L:** Clear-path movement, untimed stages, extra hearts on hard stages, hints, adjustable grid, dark mode and offline play. **M:** Ads; purchase labels differ within the page, so actual purchase availability is unverified. **T:** Oct 24, 2026 review reports poor registration near an arrow; Oct 20 review objects to long ads. Neither gives input latency or ad cadence. |
| 8. [SurePlay: Arrows Out – Color Escape](https://apps.apple.com/us/app/id6755671211) | **L:** Movement follows arrow direction up to a wall or arrow; themed stages. **M:** Advertising and IAP panel including coins, skins and remove-ads. A different product from row 7; do not transfer its prices, rules or offline claim. |
| 9. [Easybrain: Arrow Puzzle 3D – Arrows Out](https://play.google.com/store/apps/details?id=com.easybrain.arrow.puzzle3d) | **L:** 3D board, clear-path taps, hints and offline play. **M:** Ads and IAP. **T:** Nov 20, 2026 review reports close-packed arrows registering the adjacent tap. No verified collision threshold or subscription. |
| 10. [Popcore: Tap Away](https://play.google.com/store/apps/details?id=com.jctswbglsm.SwipeAway) / [Tap Away 3D](https://apps.apple.com/us/app/id1568058543) | **L:** Tap to eject a directional **block** and swipe to rotate the object. Describes offline play and unlockable skins. **M:** Remove Ads, Skip Tickets and a 30-day cash item; recurring billing not established. **T:** Nov 26, 2024 review reports interruptions within levels. Not evidence of current frequency. |
| 11. [Kiragames: Unblock Me](https://play.google.com/store/apps/details?id=com.kiragames.unblockmefree) ([Apple](https://apps.apple.com/us/app/id315019111)) | **L:** Tutorial, Relax/Challenge, daily free hints, 18,000+ puzzles, offline play and sync on reconnect. **M:** Hint packs and Remove Ads. **T:** A Jun 28, 2024 reviewer describes lengthy ad countdowns. The older developer reply about one ad per four puzzles is not a current measurement. |
| 12. [Easybrain: Arrow Puzzle](https://play.google.com/store/apps/details?id=com.easybrain.arrow.puzzle.game) ([Apple](https://apps.apple.com/us/app/id6755482314)) | This is the package in the [earlier reference note](./REFERENCE.md), **not** Lessmore. **S:** The [second iPhone still](https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/eb/7e/38/eb7e3833-59c7-d374-59d6-ac013ae04115/iPhone14ProMax_English__U0028U.S._U0029_02.png/320x480bb.jpg) shows Level 23, a 42 counter with an arrow icon, three hearts, Normal, a gear, a highlighted path, hand graphic and a bulb with a 2 badge. It does not establish that the highlight appears automatically, what 42 counts across levels, or what a hint costs. **L:** Blocked taps cost a life; hints indicate a clear exit. **M:** Coin packs and ad removal. **T:** Nov 13, 2026 review reports adjacent-arrow mis-selection despite zoom; Nov 18 publisher reply acknowledges controls feedback. |
| 13. [Big Duck Games: Flow Free](https://play.google.com/store/apps/details?id=com.bigduckgames.flow) ([Apple](https://apps.apple.com/us/app/id526641427)) | Minimal connector puzzle. **L:** 2,500+ free puzzles, Free Play and Time Trial; crossing pipes break. Optional colour labels, sound and vector graphics. **M:** Apple's accessibility panel declares non-colour differentiation and a dark interface; purchase panel lists hint packs. Play Pass is a **platform** subscription. **T:** One Nov 5, 2023 review reports long ads between levels. |
| 14. [Dinosaur Polo Club: Mini Metro](https://play.google.com/store/apps/details?id=nz.co.codepoint.minimetro) ([Apple](https://apps.apple.com/us/app/id837860959)) | Minimal, long-running systems puzzle. **L:** Normal/Endless/Extreme/Creative, daily challenges, colourblind/night modes and soundtrack. Play states no ads/IAP; Play Pass is not a developer subscription. **T:** Apr 15, 2019 review requests save-and-quit; too old to establish current persistence. |
| 15. [ZeptoLab: Cut the Rope](https://www.zeptolab.com/games/cut-the-rope) ([Apple](https://apps.apple.com/us/app/id1024506959)) | Physics reference. **L:** Cut in sequence and use swings/falls to deliver candy; 425 levels in 17 boxes, optional stars, offline play. **M:** Apple lists ad removal and solution packs. The [publisher-linked gameplay trailer](https://www.youtube.com/watch?v=1JpdW-D6c14) opened, but media requests failed (player readiness 0 at time 0). **No recording-based timing or motion measurement.** |
| 16. [King: Candy Crush Saga](https://apps.apple.com/us/app/candy-crush-saga/id553834731) | Long-running match-3 comparison, iOS 1.341.2.1. **L:** Thousands of levels, matching objectives, boosters, extra lives, time-limited events, offline play and optional Facebook sync. **M:** Lists Extra Moves, Extra Lives and Gold Bars. The text markets uninterrupted play but the age panel declares advertising: actual placement is **unverified**, not “ad-free.” No measured relationship between spending and difficulty. |
| 17. [Gabriele Cirulli: 2048, public web edition](https://play2048.co/) | **W:** In the integrated desktop browser, the initial page showed Score 0, Best 0, New Game, and an invitation to learn. Chose Play Tutorial, which opened [the tutorial](https://play2048.co/tutorial). After Left, Up, Right, Down, its instruction changed from moving tiles to explaining equal-number merges and inviting a 4+4 merge. This is direct evidence of *optional, action-responsive instruction*. It is not a fresh native install, a touchscreen test, or a full win/loss playthrough. No account or payment used. |

### Decisions and how to verify them

- **Keep the board first.** The two published stills show different amounts of
  information around the board; neither proves a better HUD. In Atlas, compare
  the first-tap path, visible board area and reachable controls at the same
  four viewport sizes as the [product baseline](./PRODUCT_SIMPLIFICATION_REPORT.md#measured-baseline).
  Prefer the existing direct entry and optional guide over adding a home screen.
- **Do not turn touch difficulty into puzzle difficulty.** Three dated reports
  on three separate listings raise a testable concern, not a population error
  rate. On consented devices log intended vs selected arrow, zoom, rejection
  and whether a life changed; test the closest pairs as well as isolated ones.
- **Keep the player in control of help and continuation.** A hint icon in an ad,
  a review about a missing hint, or a published pack price says nothing about
  atomic billing. Verify Atlas's free retry, no automatic solution cue, no
  duplicate deduction and no forced ad between win and Next. Never infer a
  competitor's ad trigger, seed algorithm, collision math or business motive.
- **Follow-up on a dedicated authorized device:** pin publisher, package, app
  version, OS, locale and build date. Record fresh launch through first move,
  a blocked move, two rapid taps, loss/retry, win/next and an explicit hint.
  At sampled levels count actual arrows and reconstruct only *observed*
  blocking relationships. Test offline launch, force-stop/restore, large text,
  reduced motion and muted feedback. Log optional ad availability/decline and
  any restore UI without making a real purchase. Associate observations with
  timestamps and device conditions; leave unknowns unknown.
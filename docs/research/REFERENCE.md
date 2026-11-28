# Reference behavior · 27 November 2026

| Subject | Evidence and confidence | Reproduction |
|---|---|---|
| Objective, removal, blocked moves, lives and hints | High confidence in the publisher's description. Players tap arrows to clear the board, blocked moves cost a life and hints identify a safe exit. | Open the Play listing and read “How to Play Arrow Puzzle.” |
| Daily levels, difficulty and timer | High confidence in the published feature descriptions. The listing advertises handcrafted puzzles, daily challenges and untimed play. | Read the feature list and the Offline category. |
| Dense touch targets and zoom | A public reviewer reported difficulty picking adjacent arrows. The publisher acknowledged the controls feedback. This is individual testimony. Confidence is low for the frequency of the problem. | Read the November 13 review and the November 18 publisher response. |
| Camera, collision geometry, exact lives, hint ranking, animation timing, offline boot and save recovery | Unmeasured in the reference executable. The connected API 35 phone returned no installed path for the reference package. | Run `adb shell pm path com.easybrain.arrow.puzzle.game` on an authorized device. |
| Proposed explanation | Dense layouts may put more than one arrow inside the player's finger contact area. No reference hit-test threshold or algorithm was established. | Compare intended selection with the selected arrow on a dense board at different zoom levels in a consented playtest. |

The Android build uses independently specified ray geometry, input arbitration and progression. The reference investigation used the publisher's public description and reviews. The REA target was our own source. [Publisher listing](https://play.google.com/store/apps/details?id=com.easybrain.arrow.puzzle.game) · [REA](https://rea.tools/) · [REA repository](https://github.com/morluto/rea) · [Independent rules](../game-design/RULES.md)

# Findings and fixes
| Finding | Cause and correction | Regression evidence |
|---|---|---|
| Initial offline Gradle setup could not resolve the plugin | The cached AGP implementation and cached plugin marker did not match the first version choice. Use the available 8.11.1 marker with Gradle 8.13 | Debug APK and release bundle built |
| Generous-opening boards dominated the candidate sample | Accepting the first valid board favored high initial freedom. Schedule bins after the first 30 boards and certify the chosen candidates | See content-balanced.json and the earlier sim.json in docs/testing/evidence |
| The zoom button occupied part of the lower-right board | The screenshot showed it sharing the drawing area. Moved it into the readout below the board | Rendered screenshot and zoomed pointer test |
| First disk-corruption test did not reach the corrupted record | The normal visibility save overwrote the test injection during reload. Inject the damaged record before application startup | Browser regression passed |
| Accelerated emulator startup failed | The Android emulator reported x86_64 hardware acceleration unavailable. A second software-only attempt advertised an offline ADB target | Native install and startup verification outstanding |
| REA's newer cached CLI rejected Node | The available Node version meets the cached 6.7.0 requirements | Local kernel static analysis completed |

The browser and math tests cover their stated scenarios. Native install, audio focus, haptics, TalkBack, physical-device reliability and unimplemented product requirements remain open.

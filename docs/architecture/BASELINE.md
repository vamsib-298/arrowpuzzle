# Phase 00 baseline • 27 November 2026
Working directory: C:/Users/vamsi/StudioProjects/Arrow puzzle. Initial Get-ChildItem -Force returned zero entries. Both git status --short --branch and git rev-parse --show-toplevel returned exit 128. There was no branch, commit, module, wrapper, application source, test suite, signing configuration, previous APK or baseline measurement. No previous player data or implementation was modified. Source files appearing in later reports were created during this run.

| Probe | Observed result |
|---|---|
| java -version; javac location | Eclipse Temurin 21.0.13.1; javac available |
| Kotlin | No standalone kotlinc on PATH; Kotlin Gradle compiler artifacts are cached; the Android host is Java |
| Build | Android SDK platforms 34–37.0; build tools 36.0.0; Gradle 8.13 cached; Android Studio installed |
| Device | ADB starts in a writable Android user directory. Initial enumeration yielded no attached physical device. Only x86_64 Google Play system image for Android 36.1 was installed |
| Testing | Node 24.12.0, Python 3.14, Chromium available; no existing project tests or baseline coverage |
| Research | Cached REA 6.7.0 works with this Node runtime. REA 6.10.1 rejects this Node version |
| Existing build / test / launch / crashes / timing | No executable or build entry point existed. No valid before measurements |
| First build attempt after scaffolding | Offline plugin marker for 8.13.1 unavailable. Selecting cached AGP 8.11.1 and Gradle 8.13 produced a successful build |

The full directive and task registry are under docs/master. No Git identity was fabricated. Debug artifacts use the Android debug-signing mechanism. Production signing identity, Play product catalogue and backend credentials have not been supplied.

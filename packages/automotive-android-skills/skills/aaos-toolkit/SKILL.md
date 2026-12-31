---
name: aaos-toolkit
description: "Command-line toolkit used by the Android Automotive skills: trim logs (logcat, tombstone, ANR, Gradle, Soong, JUnit), read one symbol from a file, run builds/tests showing only errors, convert Figma variables to Compose/XML tokens, drive a head unit over adb (connect, install, launch, tap, keys, ui-dump, instrumented tests) and write screenshot evidence reports. Use whenever another aaos-* skill mentions trimLog, readSymbol, runTrimmed, designTokens, device, installApk, uiDump or evidence, or when you need compact adb/log output."
---
# aaos-toolkit

Single-file Node script (Node 18+, no dependencies): `scripts/aas-tools.mjs`.
The installer also copies it to `.aas/aas-tools.mjs` in the project, so from the project root you can run:

```bash
node .aas/aas-tools.mjs help
```
(otherwise use the path of this skill folder: `node <skills-dir>/aaos-toolkit/scripts/aas-tools.mjs …`; with the npm package installed: `npx aas-tools …`).

## Commands
| Purpose | Command |
|---|---|
| Trim a log file | `node .aas/aas-tools.mjs trim-log logs/crash.txt --focus com.acme.hvac` |
| Read one function/class | `node .aas/aas-tools.mjs read-symbol app/src/main/java/.../HvacViewModel.kt setFanSpeed` |
| Build/test, errors only | `node .aas/aas-tools.mjs run -- ./gradlew :app:assembleDebug` |
| Figma tokens → Compose | `node .aas/aas-tools.mjs design-tokens vars.json --target compose --package com.acme.ui.theme --out app/src/main/java` |
| Connect head unit | `node .aas/aas-tools.mjs device connect 192.168.1.50` (remembered in `.aas/device.json`) |
| Install app / test APK | `node .aas/aas-tools.mjs install-apk --module app` · `… install-apk --module app --test` |
| Launch / interact | `device launch com.acme.hvac .MainActivity` · `device tap --id fan_up --diff` · `device tap --desc "Raise" --near "68°"` · `device wait-for --text Ready` · `device scroll-to --text Bluetooth` · `device key KEYCODE_DPAD_DOWN` · `device text "hello"` |
| Read the screen | `node .aas/aas-tools.mjs ui-dump --package com.acme.hvac` (states, rows of unnamed icons, ⚠ targets < 76 dp) · `screenshot shot.png [--region x1,y1,x2,y2]` · `device displays` |
| Instrumented tests | `node .aas/aas-tools.mjs device instrument com.acme.hvac.test --class com.acme.HvacScreenTest` |
| Evidence | `evidence start "HVAC screen" --figma <url>` → `evidence capture "Fan up works" --result pass` → `evidence finish` |

Notes
- Long outputs are trimmed; the full text is saved under `.aas/logs/` and its path printed — read only a line range of it if needed.
- Every install runs `adb install -r -t -g --user current` (AAOS apps run as the foreground user 10+).
- Add `.aas/` to `.gitignore`; keep `evidence/` if you want reports in the repo.
- `device tap` refuses when several elements match. How to choose: skill `android-ui-automation`.
- Never uninstall apps, clear data or reboot the head unit unless the user asked.

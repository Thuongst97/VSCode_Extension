---
name: device-test-evidence
description: "Install an in-vehicle app on an Android Automotive head unit / board over adb, test the UI on it and produce a screenshot evidence report (report.md / report.html). Use when the user asks to deploy, test on the board, or collect test evidence."
---
# Device test with evidence

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`) |
| `device <action>` | `node $AAS device connect <ip>` · `launch <pkg> [activity]` · `tap --id <id> [--near <text>] [--diff]` · `wait-for --text <t>` · `text <t>` · `key <KEYCODE>` · `swipe` · `back` · `instrument <testPkg> --class <fqcn>` · `shell -- <cmd>` |
| `installApk` | `node $AAS install-apk [--module app] [--test]` |
| `uiDump` | `node $AAS ui-dump --package <pkg>` |
| `evidence <action>` | `node $AAS evidence start <name> [--figma <url>]` · `capture <title> --result pass\|fail [--note …] [--log --package <pkg>]` · `finish` |

0. **Preconditions:** `adb` installed (`tokenGuard.adb.path` if not on PATH); board reachable over USB, or over the network after `adb tcpip 5555` once via USB / "ADB over network" in developer options; same network, no firewall on port 5555.
1. **Connect:** `device` action `connect` with `host` (e.g. `192.168.1.50`; port 5555 is added). Note the model and Android version and confirm it is an automotive build.
2. **Install:** build first (`runTrimmed ./gradlew :app:assembleDebug`), then `installApk` (`module: app`). It installs for the current (foreground) user — AAOS runs apps as user 10+, not user 0.
3. **Start evidence:** `evidence` `start` with a run name and the Figma link if any. Files go to `evidence/<timestamp>_<name>/`.
4. **Launch:** `device` `launch` with `package` (+ `activity`).
5. **For each check** (one behaviour per step):
   - Act: `device` `tap` with `id` / `text` / `desc` (preferred over x/y), `text`, `key`, `swipe`, `back`.
   - Verify: `uiDump` with `package` — compact list with ids, texts, centers and ⚠ flags for touch targets under 76 dp.
   - Record: `evidence` `capture` with `title`, `result` pass/fail, `note`; add `withLog: true` (and `package`) on failures to attach warnings/errors from logcat.
5b. **Instrumented tests (optional):** `./gradlew :app:assembleDebugAndroidTest` → `installApk` (`test: true`) → `device` `instrument` (`testPackage`, `testClass`) → pass/fail counts + failing tests; record the result as an evidence step.
6. **Finish:** `evidence` `finish` → `report.md` + `report.html` with device info, APK, Figma link, every step and screenshot.

Car-specific checks: rotary focus with `device key` `KEYCODE_DPAD_*`; driving restrictions by simulating speed/gear on the board if allowed (`cmd car_service inject-vhal-event …`, see `cmd car_service help`) and restoring park afterwards; day/night with `cmd uimode night yes|no` and restoring it.

Tips: Compose test tags are visible as ids only with `semantics { testTagsAsResourceId = true }` at the root. For multi-display head units (driver, passenger, cluster) pass `display` to `launch`, `tap`, `uiDump` and `capture`. If the dump is empty, wait 1 s and retry (animations, screen off).

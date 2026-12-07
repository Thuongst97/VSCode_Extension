---
name: device-test-evidence
description: Install an Android app on a board or head unit over adb, test the UI on the device and produce a screenshot evidence report (report.md / report.html). Use when the user asks to deploy, test on the board, or collect test evidence.
argument-hint: Board ip[:port] or serial, package, and what to verify
---
# Device test with evidence

1. **Connect:** `device` action `connect` with `host` (e.g. `192.168.1.50`; port 5555 is added). Note the model, Android version and whether it is automotive.
2. **Install:** build first (`runTrimmed ./gradlew :app:assembleDebug`), then `installApk` (`module: app`). On automotive boards it installs for the current user.
3. **Start evidence:** `evidence` `start` with a run name and the Figma link if any. Files go to `evidence/<timestamp>_<name>/`.
4. **Launch:** `device` `launch` with `package` (+ `activity`).
5. **For each check** (one behaviour per step):
   - Act: `device` `tap` with `id` / `text` / `desc` (preferred over x/y), `text`, `key`, `swipe`, `back`.
   - Verify: `uiDump` with `package` — compact list with ids, texts, centers and ⚠ flags for touch targets under 48 dp (phone) / 76 dp (car).
   - Record: `evidence` `capture` with `title`, `result` pass/fail, `note`; add `withLog: true` (and `package`) on failures to attach warnings/errors from logcat.
6. **Finish:** `evidence` `finish` → `report.md` + `report.html` with device info, APK, Figma link, every step and screenshot.

Tips: Compose test tags are visible as ids only with `semantics { testTagsAsResourceId = true }` at the root. For multi-display head units pass `display` to `launch`, `tap`, `uiDump` and `capture`. If the dump is empty, wait 1 s and retry (animations, screen off).

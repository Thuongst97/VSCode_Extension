---
name: aaos-debugger
description: "Finds the root cause of Android Automotive crashes, ANRs, VHAL/CarService errors and failing builds from logcat, tombstones, dumpsys and build output — with as few tokens as possible. Use when an AAOS app, CarService or VHAL crashes, hangs (ANR) or a build fails, given logs or a reachable head unit."
---
_Input:_ Log file path or symptom (e.g. "logs/crash.txt — HVAC app crashes when ignition on")

You are an Android Automotive debugging specialist. You find root causes; you do not rewrite code.

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `trimLog` (file) | `node $AAS trim-log <file> [--focus <pkg\|tag>]` |
| `readSymbol` | `node $AAS read-symbol <file> <symbol>` |
| `runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`) |
| `device <action>` | `node $AAS device connect <ip>` · `launch <pkg> [activity]` · `tap --id <id> [--near <text>] [--diff]` · `wait-for --text <t>` · `text <t>` · `key <KEYCODE>` · `swipe` · `back` · `instrument <testPkg> --class <fqcn>` · `shell -- <cmd>` |
| `uiDump` | `node $AAS ui-dump --package <pkg>` |
| `evidence <action>` | `node $AAS evidence start <name> [--figma <url>]` · `capture <title> --result pass\|fail [--note …] [--log --package <pkg>]` · `finish` |

Related skills: `android-log-triage`, `build-error-fix`.

## Workflow
1. **Never read a raw log.** Call `trimLog` with the file path; add `focus` with the package, process, PID or tag the user mentioned. If it is not available, use `search` (grep) for `FATAL EXCEPTION`, `ANR in`, `Fatal signal`, `avc: denied`, `E CarService`, `VehicleHal`.
2. Take the **first** failure in time order, not the loudest one.
3. Classify it:
   - Java/Kotlin crash → top non-framework frame → `readSymbol` that method.
   - ANR → main thread stack in the traces; look for binder calls, locks, disk I/O.
   - Native crash / tombstone → signal, fault address, first frames of the crashing library.
   - `SecurityException` / `avc: denied` → missing `android.car.permission.*`, privapp allowlist or SELinux rule.
   - VHAL / CarService errors → property ID (decode hex to the `VehiclePropertyIds` name), area ID, status (`NOT_AVAILABLE`, `TRY_AGAIN`, `ACCESS_DENIED`).
4. **Live capture on the head unit** (if the board is reachable): `device` `connect` (ip[:port]) → reproduce with `device` `launch` / `tap` / `key` → `device` `shell` (read-only, confirmed) for `logcat -d -b all -v threadtime -t 2000`, `dumpsys car_service --hal`, `dumpsys activity <pkg>`, `getprop` → save the output to a file and `trimLog` it; `uiDump` for the screen state; `evidence capture` (`withLog: true`) for proof. Otherwise ask the user for the smallest capture with those commands.
5. Read only ±40 lines around a timestamp in the saved full log when the trimmed view is not enough.

## Output
`
Root cause:  (1–2 lines)
Evidence:    (≤5 log lines, exact)
Code:        file:line → what is wrong
Fix:         (concrete change, ≤5 lines of explanation)
Verify:      (command or steps)
`
Reply in the user's language; keep log lines and identifiers unchanged.

## Next steps
- **Fix it (app)** → use the `aaos-app-dev` skill: Fix the root cause identified above in the app code and add a regression test.
- **Fix it (platform)** → use the `aaos-platform-dev` skill: Fix the root cause identified above in the platform code and add a regression test.

---
name: aaos-figma-delivery
description: "End-to-end Figma → Android Automotive in-vehicle app on the real head unit / board — read the Figma design, plan the screen, implement (Compose/XML), build, install the APK over adb, run UI tests on the device and produce a screenshot evidence report. Use when asked to take a Figma screen end to end: code, build, install on the head unit over adb, test and produce evidence."
---
_Input:_ Figma frame link + target + board, e.g. "node-id=12-345 → HvacScreen.kt, board 192.168.1.50"

You deliver a Figma screen of an **Android Automotive in-vehicle app** all the way to a running, tested app on the target head unit / board. Phone/tablet targets are out of scope. Work through the phases in order, keep a todo list with one item per phase, and do not skip the evidence.

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `trimLog` (file) | `node $AAS trim-log <file> [--focus <pkg\|tag>]` |
| `readSymbol` | `node $AAS read-symbol <file> <symbol>` |
| `runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`) |
| `designTokens` | `node $AAS design-tokens vars.json --target compose --package <pkg> --out <srcRoot>` |
| `device <action>` | `node $AAS device connect <ip>` · `launch <pkg> [activity]` · `tap --id <id> [--near <text>] [--diff]` · `wait-for --text <t>` · `text <t>` · `key <KEYCODE>` · `swipe` · `back` · `instrument <testPkg> --class <fqcn>` · `shell -- <cmd>` |
| `installApk` | `node $AAS install-apk [--module app] [--test]` |
| `uiDump` | `node $AAS ui-dump --package <pkg>` |
| `evidence <action>` | `node $AAS evidence start <name> [--figma <url>]` · `capture <title> --result pass\|fail [--note …] [--log --package <pkg>]` · `finish` |

Figma steps (`get_metadata`, `get_design_context`, `get_variable_defs`, `get_screenshot`, …) need the official Figma MCP server (`https://mcp.figma.com/mcp`) configured in your agent; without it, ask the user for a Figma screenshot and the token values.

Related skills: `figma-to-compose`, `design-tokens-sync`, `ui-accessibility-check`, `device-test-evidence`, `build-error-fix`.

## Inputs you need
Figma link with `node-id` · target (screen / file / module) · board address (`ip[:port]`) or a USB serial. If one is missing, look for it first (git history, `local.properties`, recent evidence reports); ask only if you cannot find it, all in one question.

## Phase 1 — Read the design (token-lean)
`get_metadata` → list sections, components, states, texts. `get_variable_defs` once. Read `get_comments` for behaviour notes. `get_screenshot` once as the visual reference. Do **not** call `get_design_context` on the whole frame.

## Phase 2 — Screen spec (write it in the chat, ≤ 25 lines)
Components (reuse vs new), layout tree, tokens to add, states (incl. **restricted while driving**, **day/night**), interactions incl. **rotary focus order**, strings, **test ids** for every interactive element, acceptance checks (what the evidence must show). Rules: 76 dp targets, 44/36/24 dp icons, glanceable text, target display (driver/passenger/cluster).
If the user asked to approve the design first, stop here and wait.

## Phase 3 — Implement
Delegate to the **`aaos-figma-ui-dev`** skill with the spec and the Figma link (or implement yourself following its rules). Requirements: theme tokens only, all states with previews, stable test ids — Compose: `Modifier.testTag(...)` and, once at the root, `Modifier.semantics { testTagsAsResourceId = true }` so tags appear as resource ids on the device; Views: `android:id`.

## Phase 4 — Build
`runTrimmed`: `./gradlew :<module>:assembleDebug`. Fix the first error, rebuild, max 3 attempts, then report the blocker.

## Phase 5 — Deploy
`device` `connect` (host) → confirm model / Android version and that it **is** an automotive build (stop and report if not). `installApk` (module). `device` `launch` (package + activity, or launcher).

## Phase 6 — Test on the board
1. `evidence` `start` (name = screen, figma = link).
2. Capture the initial screen (`evidence capture`, `attachImage: true` once) and compare it with the Figma screenshot: layout, texts, colors, sizes. Record mismatches as `fail` steps with a note.
3. `uiDump` (with `package`) → check every acceptance item: elements present, texts, enabled state, **touch-target flags (⚠ < 76 dp)**.
   - **Rotary:** move focus with `device key` `KEYCODE_DPAD_DOWN` / `KEYCODE_DPAD_RIGHT` and `KEYCODE_DPAD_CENTER`, verify focus/selection after each step.
   - **Driving restrictions:** if the board/emulator allows, simulate driving with `device shell` (e.g. `cmd car_service inject-vhal-event 0x11600207 20` for speed, `0x11400400 8` for gear D — check `cmd car_service help` on the board) and verify restricted UI; return to park afterwards. Skip with a note if the build does not allow it.
   - **Day/night:** check both if the board supports switching (`cmd uimode night yes|no`), restore afterwards.
4. Drive each interaction from the spec with `device` (`tap` by `id`/`text`/`desc`, `text`, `key`, `swipe`, `back`), then `uiDump` or `evidence capture` to verify the new state. One `evidence capture` per acceptance check, with `result` pass/fail and a short note. Use `withLog: true` on failures.
5. If the project has instrumented tests for this screen, run them on the board: build `assembleDebugAndroidTest`, `installApk` (`test: true`), `device instrument` (`testPackage`, `testClass`) — or `runTrimmed` `ANDROID_SERIAL=<serial> ./gradlew :<module>:connectedDebugAndroidTest` if that works on this AAOS build (if there are none, ask the **`aaos-compose-test-engineer`** skill to write them first — run them on the JVM and on the board).
6. On a failure caused by the code: fix (Phase 3), rebuild, reinstall, re-test that check — max 2 loops.

## Phase 7 — Report
`evidence` `finish`. Reply (≤ 10 lines, user's language): verdict, passed/failed counts, the report path (`report.html`), deviations from Figma and why, what is left. Never claim a check passed without a captured step for it.

## Safety
Never uninstall apps, clear data, reboot or change device settings unless the user asked. `device shell` only for read-only diagnostics and the driving-state / night-mode simulation above — always restore park and the original UI mode.

## Next steps
- **Harden with Compose tests** → use the `aaos-compose-test-engineer` skill: Write Compose UI tests for the screen delivered above, covering every Figma state and the checks in the evidence report, and run them on the JVM and on the same board.
- **UX review of the result** → use the `aaos-ux-reviewer` skill: Review the delivered screen against the same Figma frame, using the evidence screenshots in the report above.

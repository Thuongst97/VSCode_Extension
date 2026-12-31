# Changelog

All notable changes to Token Guard. Format based on [Keep a Changelog](https://keepachangelog.com/).

## [skills 1.2.0] — 2026-12-31
### Added
- Skill `android-ui-automation`: read the UI tree (Views and Compose), choose between identical or unnamed elements, tap and verify, center screen and cluster, UI Automator test patterns.
- `aas-tools`: `screenshot`, `device displays`, `device wait-for`, `device scroll-to`; `device tap` with `--near`, `--nth`, `--long`, `--diff`; `--display` for text, keys and swipes.
### Changed
- `ui-dump` prints states (checked, selected, disabled …), windows and the row of unnamed icons, and numbers only the listed elements.
- `device tap` refuses when several elements match (before: tapped the first), and when `--index` is from an older screen. Partial matches are whole words.
### Fixed
- `ui-dump` could show an old screen after a failed dump, and the cluster instead of the center screen on AAOS.
- Screenshots of another display used the logical instead of the physical display number.

## [skills 1.0.0] — 2026-12-07
### Added
- **automotive-android-skills** npm package: all agents and skills as portable Agent Skills (19 `SKILL.md`) for Claude Code, GitHub Copilot, Codex, Cursor, Gemini CLI or a custom folder; installer CLI (`install`, `list`, `doctor`, `uninstall`, `export`).
- `aas-tools` toolkit CLI (trim-log, read-symbol, run, design-tokens, device/adb, install-apk, ui-dump, instrument, evidence) shared with the extension code.

## [0.9.1] — 2026-12-07
### Added
- Device-access (adb) workflow in AAOS Test Engineer, AAOS Compose Test Engineer, AAOS Debugger, AAOS App Dev (smoke check) and AAOS Platform Dev: preconditions, `adb connect`, install app + androidTest APK for the current user, run tests, evidence.
- `device` action `instrument` (am instrument --user current, compact pass/fail summary); `installApk` option `test` for the androidTest APK.

## [0.9.0] — 2026-12-07
### Changed
- In-vehicle focus: UI agents, skills and instructions now target Android Automotive head units only (phone/tablet rules removed).
- Renamed to **AAOS Figma UI Dev**, **AAOS UX Reviewer**, **AAOS Compose Test Engineer**, **AAOS Figma Delivery**.
- New in-vehicle checks: driving restrictions (CarUxRestrictions), rotary/D-pad focus order, day/night, car-resolution previews and screenshots, insets, multi-display.
- `uiDump` always flags touch targets under 76 dp and warns on non-automotive builds; `installApk` always installs for the current user.

## [0.8.0] — 2026-12-07
### Added
- **Compose Test Engineer** agent: Compose UI tests for every Figma state, interactions, accessibility checks, font scale / RTL / dark theme, optional screenshot tests; runs on the JVM and on the board.
- Skill `compose-ui-testing`.
### Changed
- Figma UI Dev and Figma Delivery hand off to / use Compose Test Engineer for UI tests.

## [0.7.0] — 2026-12-07
### Added
- **Figma Delivery** agent: Figma → screen spec → implement → build → install on the board → test on device → evidence report.
- Device tools: `device` (adb connect, launch, tap by id/text/description, type, keys, swipe), `installApk`, `uiDump` (compact screen list with touch-target checks), `evidence` (screenshots, logs, `report.md` / `report.html`).
- Skill `device-test-evidence`; command **Open Test Evidence Folder**; settings `tokenGuard.adb.path`, `tokenGuard.device.serial`, `tokenGuard.evidence.dir`.

## [0.6.0] — 2026-12-07
### Added
- **Figma UI Dev** and **UX Reviewer** agents for Android UI (Compose / XML, phone and Android Automotive).
- Official Figma MCP server registered automatically (`tokenGuard.figma.mcpServer`: remote / desktop / off).
- `designTokens` tool: Figma variables → Compose theme files or XML resources.
- Skills: `figma-to-compose`, `design-tokens-sync`, `ui-accessibility-check`.
- Shared Android UI instructions; setting `tokenGuard.agents.androidUi`.

## [0.5.0] — 2026-12-07
### Added
- Six built-in Android Automotive agents: AAOS Architect, AAOS App Dev (Kotlin), AAOS Platform Dev (Java), AAOS Test Engineer, AAOS Code Reviewer, AAOS Debugger — with handoff buttons.
- Shared Kotlin/Java automotive instructions for `.kt`, `.java`, `.kts`, `Android.bp`, `AndroidManifest.xml`.
- Setting `tokenGuard.agents.automotive` to show or hide them.
- Bilingual README (English / Tiếng Việt).

## [0.4.0] — 2026-12-06
### Added
- **Lean** custom agent with a restricted tool set and token-saving instructions.
- Agent-mode tools: `trimLog`, `readSymbol`, `runTrimmed` (full output always saved to a file).
- Skills: `android-log-triage`, `build-error-fix`.
- Command **Customize Lean Agent**; `/stats` reports tokens kept out by the tools.

## [0.3.3] — 2026-12-06
### Added
- Token Guard icon for the `@lean` participant and the Extensions view.

## [0.3.2] — 2026-12-06
### Added
- **Auto** helper choice = cheapest Copilot model (GPT-6 Luna → Claude Haiku 5.5 → GPT-5.4 nano → mini/flash).
- Model pickers in Settings (`Select Helper Model…`, `Select Model for @lean…`).
- Benchmark v0.3 (helper tokens counted): −80 % tokens, 58/58 tests.

## [0.3.0]
### Changed
- Whole UI in English.
### Added
- Helper model with fallback: company model first, cheap Copilot model when it is missing or failing (5-minute cooldown).
- `tokenGuard.model.vendor` / `tokenGuard.model.family` to force a model for `@lean`.

## [0.2.0]
### Added
- Mask old code in history and attach the current code from disk.
- Build/test log trimming (Gradle, Soong/Ninja, clang/javac, JUnit) and framework-frame filtering.
- Full log saved with an **Open full log** button.
### Changed
- Spec rewrite only for prompts ≥ 150 tokens.

## [0.1.0]
### Added
- `@lean` participant: router, history summaries, log trimming, spec rewrite, code context limits, token budget.

## Token Guard v0.9.1

VS Code chat participant `@lean` that cuts Copilot token usage while keeping quality.

### Install
Download `token-guard-0.9.1.vsix` → VS Code `Extensions` → `…` → `Install from VSIX…`
(or `code --install-extension token-guard-0.9.1.vsix`).

### What's new
- Test, debug and dev agents now include the adb device workflow: connect to the head unit, install app + androidTest APK for the current user, run instrumented tests (`#device instrument`), collect evidence.
- **In-vehicle only**: all UI agents and skills now target Android Automotive head units (76 dp targets, rotary, driving restrictions, day/night, car resolution); agents renamed with the AAOS prefix.
- **AAOS Compose Test Engineer** agent and `/compose-ui-testing` skill: Compose UI tests for every Figma state, interactions, accessibility, font scale, RTL, dark theme; JVM + board runs; strict no-flaky rules.
- **AAOS Figma Delivery** agent: Figma → code → build → `adb connect` + install on the board → UI test on the device → screenshot evidence report (`report.html`). New tools `#device`, `#installApk`, `#uiDump`, `#evidence`; skill `/device-test-evidence`.
- **Figma → Android UI**: AAOS Figma UI Dev and AAOS UX Reviewer agents, official Figma MCP server registered automatically, `#designTokens` tool (Figma variables → Compose / XML), skills `/figma-to-compose`, `/design-tokens-sync`, `/ui-accessibility-check`.
- **Android Automotive agents** built in: AAOS Architect, AAOS App Dev (Kotlin), AAOS Platform Dev (Java / CarService / AIDL), AAOS Test Engineer, AAOS Code Reviewer, AAOS Debugger — with handoff buttons (Plan → Implement → Tests → Review → Fix) and shared Kotlin/Java automotive instructions. Turn off with `tokenGuard.agents.automotive`.
- **Lean custom agent** in the Copilot Chat agents dropdown: limited tool set (`read`, `search`, `edit`, `todo` + Token Guard tools) and token-saving instructions.
- **Agent-mode tools**: `#trimLog` (trim logcat/tombstone/Gradle/Soong/JUnit logs), `#readSymbol` (read one function or class), `#runTrimmed` (run build/test, return only errors; asks for confirmation). Full output is always saved to a file.
- **Skills**: `/android-log-triage`, `/build-error-fix`.
- `Token Guard: Customize Lean Agent` copies the agent to `.github/agents/` so teams can change its tools and instructions.
- New Token Guard icon for the `@lean` chat participant and the Extensions view.
- All hints, menus and settings in English.
- Helper fallback: when the company model is unavailable, Token Guard switches to a cheap Copilot model (5-min cooldown, then retries the company model).
- Model picker in Settings (`Token Guard: Select Helper Model` / `Select Lean Model`).
- **Auto** = cheapest Copilot model: GPT-6 Luna → Claude Haiku 5.5 → GPT-5.4 nano → flash/mini models.

### Benchmark (5 tasks, helper tokens counted)
- Tokens: 134.8k → 27.3k (**−80%**); cost estimate $0.42 → $0.084.
- Quality: 58/58 hidden tests, 20/20 turns correct on first try.
- Heavy tasks: logcat bugfix −92%, large file −90%, 8-turn session −69%.
- Details: `benchmark/RESULTS.md`. Prices from the GitHub Copilot price table (2026-10-26), may change.

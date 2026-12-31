<div align="center">

# automotive-android-skills

**Agent Skills for Android Automotive (AAOS) — platform work and in-vehicle apps — for any coding agent.**

**English** · [Tiếng Việt](README.vi.md)

![npm](https://img.shields.io/badge/npm-automotive--android--skills-cb3837?logo=npm)
![skills](https://img.shields.io/badge/skills-21-2563eb)
![agents](https://img.shields.io/badge/agents-Claude%20Code%20%7C%20Copilot%20%7C%20Codex%20%7C%20Cursor%20%7C%20Gemini%20%7C%20custom-6b7280)
![license](https://img.shields.io/badge/license-MIT-16a34a)

</div>

The same team of specialists as the [Token Guard](../../README.md) VS Code extension, packaged as portable **[Agent Skills](https://agentskills.io)** (`SKILL.md` folders) plus a dependency-free **toolkit** (`aas-tools`) for adb, logs, builds and evidence — so it works in agents that are not Copilot.

## Install

```bash
# in your Android / AAOS project root
npx automotive-android-skills install
```
Installs into every agent detected in the project (`.claude`, `.github`, `.cursor`, `.gemini`, `.codex`) **and** the universal `.agents/skills`, copies the toolkit to `.aas/aas-tools.mjs`, and updates `.gitignore`.

| Your agent | Command |
|---|---|
| Claude Code | `npx automotive-android-skills install -a claude-code` |
| GitHub Copilot | `npx automotive-android-skills install -a github-copilot` |
| Codex / Amp / OpenCode | `npx automotive-android-skills install -a universal` |
| Cursor · Gemini CLI | `-a cursor` · `-a gemini-cli` |
| Company / custom agent reading `SKILL.md` from a folder | `npx automotive-android-skills install -d path/to/skills` |
| Agent that only reads one rules file | `npx automotive-android-skills export --agents-md` (index in `AGENTS.md`) or `export -o rules.md` (all skills in one file) |
| User-level (all projects) | add `-g` |

Pin it in the project instead of `npx`:
```bash
npm install -D automotive-android-skills
npx automotive-android-skills install
```
Before the package is on the npm registry, install from the GitHub release tarball:
```bash
npx https://github.com/Thuongst97/VSCode_Extension/releases/download/skills-v1.0.0/automotive-android-skills-1.0.0.tgz install
```
Or with the open skills CLI: `npx skills add https://github.com/Thuongst97/VSCode_Extension/tree/main/packages/automotive-android-skills/skills`.

Other commands: `list` · `doctor` (Node, adb, connected head units, installed skills) · `uninstall` · `help`.

## Skills

| Skill | Use it for |
|---|---|
| `aaos-architect` | Plan a feature/fix: layers, Car APIs, permissions, tests, risks |
| `aaos-app-dev` | Kotlin in-vehicle apps: CarPropertyManager, Car App Library, Compose, coroutines |
| `aaos-platform-dev` | Java platform: CarService, AIDL, VHAL clients, Android.bp, SELinux |
| `aaos-test-engineer` | Unit + instrumented tests, on the JVM and on the head unit over adb |
| `aaos-code-reviewer` | Automotive review checklist, ranked findings |
| `aaos-debugger` | Root cause from logcat, tombstones, ANR, dumpsys — or live on the board |
| `aaos-figma-ui-dev` | Figma frame → in-vehicle Compose/XML (76 dp, rotary, driving restrictions, day/night) |
| `aaos-ux-reviewer` | Implementation vs Figma + Design-for-Driving rules |
| `aaos-compose-test-engineer` | Compose UI tests per Figma state, rotary, restrictions, a11y; JVM + head unit |
| `aaos-figma-delivery` | Figma → code → build → install on the board → test → evidence report |
| `lean-coding` | Token-saving way of working for any task |
| `android-log-triage` · `build-error-fix` | Crash/ANR triage · Gradle/Soong/test failures |
| `figma-to-compose` · `design-tokens-sync` | Figma → Compose · Figma variables → theme |
| `ui-accessibility-check` · `compose-ui-testing` | In-vehicle a11y checklist · Compose test patterns |
| `device-test-evidence` | Install, test on the head unit, screenshot evidence |
| `android-ui-automation` | Read the UI tree (Views and Compose), tell identical icons apart, tap and verify, several displays, UI Automator tests |
| `figma-compose-tdd` | Figma → UX spec → Compose tests (approved, then locked) → implement until green → Robot Framework report → pixel diff vs Figma → report |
| `aaos-toolkit` | The CLI used by all of the above (always installed) |

Ask your agent naturally ("debug this crash: logs/crash.txt") or by name ("use aaos-figma-delivery: <figma link> → HvacScreen.kt, board 192.168.1.50").

## Test-first delivery: `figma-compose-tdd`

For a feature that needs proof, not just code. The agent reads Figma, writes a UX spec with a test-tag
contract and numbered acceptance checks, writes the Compose UI tests first (red), and **stops for you
to review them**. After you approve, it locks them (`tests.lock.json`; `test-lock.py check` fails if
a locked test changes), implements until every test is green, runs them through Robot Framework
(`report.html`/`log.html` with video, logcat, screenshots, flaky tags), diffs the app screenshots
against the Figma frames and writes `RESULTS.md`. It stops again for your final review.

With [UI Match](https://github.com/Thuongst97/AndroidCarApplicationTest/tree/main/tools/ui-match) in the
repository (`ui-match/screens.yaml`), the skill uses `ui-match sync, gen, status, run, verify` for the design
data, the generated tests and the score, instead of reading Figma itself.

Needs Python 3.9+ once per machine: `pip install -r <skills dir>/figma-compose-tdd/engine/requirements.txt Pillow`,
then `python <skills dir>/figma-compose-tdd/scripts/doctor.py`. For GitHub Copilot, also copy
`figma-compose-tdd/copilot/*.instructions.md` to `.github/instructions/` so Copilot never edits
locked tests. Use: `/figma-compose-tdd <figma link>` (Copilot Chat agent mode, Copilot CLI, Claude Code).

## Toolkit (`aas-tools`)

```bash
node .aas/aas-tools.mjs help
node .aas/aas-tools.mjs trim-log logs/crash.txt --focus com.acme.hvac
node .aas/aas-tools.mjs run -- ./gradlew :app:assembleDebug
node .aas/aas-tools.mjs device connect 192.168.1.50
node .aas/aas-tools.mjs install-apk --module app
node .aas/aas-tools.mjs ui-dump --package com.acme.hvac
node .aas/aas-tools.mjs device tap --desc "Raise temperature" --near "68°" --diff
node .aas/aas-tools.mjs screenshot shot.png
node .aas/aas-tools.mjs device instrument com.acme.hvac.test --class com.acme.HvacScreenTest
node .aas/aas-tools.mjs evidence start "HVAC" && node .aas/aas-tools.mjs evidence capture "Fan up" --result pass && node .aas/aas-tools.mjs evidence finish
```
Outputs are trimmed for the model; full logs are saved under `.aas/logs/`. Installs use `adb install -r -t -g --user current` (AAOS user 10+).

## Requirements
Node 18+. For device steps: Android SDK platform-tools (`adb`) and a head unit reachable over USB or TCP (`adb tcpip 5555`). Figma steps need the official Figma MCP server in your agent (`https://mcp.figma.com/mcp`).

## License
MIT

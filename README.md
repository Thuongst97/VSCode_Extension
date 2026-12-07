<div align="center">

<img src="media/icon-128.png" width="96" alt="Token Guard icon"/>

# Token Guard

**Spend fewer Copilot tokens without losing code quality — plus ready-made agents for Android Automotive platform work and in-vehicle apps.**

**English** · [Tiếng Việt](README.vi.md)

![version](https://img.shields.io/badge/version-0.9.1-2563eb)
![VS Code](https://img.shields.io/badge/VS%20Code-%E2%89%A5%201.96-007ACC?logo=visualstudiocode&logoColor=white)
![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-6b7280)
![license](https://img.shields.io/badge/license-MIT-16a34a)

</div>

---

## Contents
- [Why Token Guard](#why-token-guard)
- [Features](#features)
- [Install](#install)
- [Quick start](#quick-start)
- [Android Automotive agents](#android-automotive-agents)
- [In-vehicle UI agents (Figma)](#in-vehicle-ui-agents-figma)
- [Agent-mode tools and skills](#agent-mode-tools-and-skills)
- [Helper model (company model or cheap Copilot model)](#helper-model)
- [Settings](#settings)
- [Commands](#commands)
- [Benchmark](#benchmark)
- [How it works](#how-it-works)
- [Limitations](#limitations)
- [Project structure](#project-structure)
- [Use with other coding agents (npm skills)](#use-with-other-coding-agents-npm-skills)
- [Changelog](CHANGELOG.md) · [License](LICENSE)

## Why Token Guard

Coding agents burn most of their tokens on things the model does not need: raw logs, old code repeated in the chat history, whole files read to see one function, and long build output. Token Guard removes that noise **before** it reaches Copilot, keeps a way back to the full data, and tracks a token budget — useful for daily work and for token-limited coding contests.

## Features

| | Feature | What it does |
|---|---|---|
| 💬 | **`@lean` chat participant** | Compresses logs, history and code context, then sends the request to Copilot. Shows tokens in / out / saved after every answer. |
| 🤖 | **Lean agent** | A Copilot agent with a restricted tool set and token-saving rules: reads ranges, never raw logs, short answers. |
| 🚗 | **6 Android Automotive agents** | Architect, Kotlin app dev, Java platform dev, test engineer, code reviewer and debugger, linked by handoff buttons. |
| 🎨 | **4 in-vehicle UI agents** | AAOS Figma UI Dev (Figma → Compose / XML), AAOS UX Reviewer (code vs Figma), **AAOS Compose Test Engineer** (Compose UI tests for every Figma state) and **AAOS Figma Delivery** — Figma → code → build → install on the board → test → evidence report. |
| 🛠️ | **8 agent-mode tools** | `#trimLog`, `#readSymbol`, `#runTrimmed`, `#designTokens`, `#device`, `#installApk`, `#uiDump`, `#evidence` — compact results, full output saved to files. |
| 📚 | **7 skills** | `/android-log-triage`, `/build-error-fix`, `/figma-to-compose`, `/design-tokens-sync`, `/ui-accessibility-check`, `/device-test-evidence`, `/compose-ui-testing`. |
| 🧠 | **Helper model** | Uses your company's OpenAI-compatible model for cheap jobs (routing, summaries, log digest); falls back to the cheapest Copilot model. |
| 📊 | **Budget** | Status-bar counter, warnings at 70 % / 90 %, `/stats` report. |

<p align="center">
  <img src="docs/images/agents-dropdown.png" width="280" alt="Agents dropdown"/>
  &nbsp;
  <img src="docs/images/extension.png" width="520" alt="Extension page"/>
</p>

## Install

1. Download [`release/token-guard-0.9.1.vsix`](release/token-guard-0.9.1.vsix).
2. VS Code → **Extensions** → `…` → **Install from VSIX…** (or `code --install-extension token-guard-0.9.1.vsix`).
3. Sign in to GitHub Copilot, or add your own model with **Chat: Manage Language Models** (BYOK).

Requirements: VS Code 1.96 or later (custom agents and skills need a recent VS Code). Works on Windows, macOS and Linux.

## Quick start

**Option A — chat participant.** Type `@lean` once in Copilot Chat; it stays selected for the next messages.

| Command | Purpose |
|---|---|
| `@lean <question>` | Router → compression → Copilot |
| `@lean /code …` | Skip the router, always send to Copilot (still compressed) |
| `@lean /ask …` | Ask the helper model only (0 Copilot tokens with the company model) |
| `@lean /raw …` | Send to Copilot **without** compression (baseline for comparison) |
| `@lean /stats` | Token report by component and total saved |

**Option B — agent.** Pick **Lean** (or an **AAOS** agent) in the **Agent** dropdown. Every message in the session then uses it — no `@` needed.

> **Tip:** if you see *"Language model unavailable"*, pick a concrete model (e.g. Claude Haiku 5.5) instead of **Auto** in the model picker.

## Android Automotive agents

| Agent | Role | Edits files | Hands off to |
|---|---|---|---|
| **AAOS Architect** | Plans the change: layer, Car APIs, permissions, tests, risks | No | App Dev · Platform Dev · Test Engineer |
| **AAOS App Dev** | Kotlin apps: `CarPropertyManager`, Car App Library, Compose, coroutines/Flow | Yes | Test Engineer · Code Reviewer |
| **AAOS Platform Dev** | Java platform: CarService, AIDL, VHAL clients, `Android.bp`, SELinux | Yes | Test Engineer · Code Reviewer |
| **AAOS Test Engineer** | JUnit, MockK/Mockito, coroutines-test, Robolectric, atest | Yes | App Dev · Code Reviewer |
| **AAOS Code Reviewer** | Automotive checklist, findings ranked Critical → Nit | No | App Dev · Platform Dev |
| **AAOS Debugger** | Root cause from logcat, tombstones, ANR, `dumpsys car_service` | No | App Dev · Platform Dev |

Typical flow: **Architect → Implement → Write tests → Review → Fix findings**. For bugs: **Debugger → Fix it**.
Shared rules for `.kt`, `.java`, `Android.bp` and `AndroidManifest.xml` are applied automatically.
Turn the set off with `tokenGuard.agents.automotive: false`. To customize one, copy it from `agents/automotive/` into your project's `.github/agents/` and change its `name`.

## In-vehicle UI agents (Figma)

| Agent | Role | Edits files | Hands off to |
|---|---|---|---|
| **AAOS Figma UI Dev** | Figma frame → in-vehicle Compose or XML UI: tokens, reused components, all states, 76 dp targets, rotary, driving restrictions, day/night | Yes | AAOS UX Reviewer · AAOS Compose Test Engineer |
| **AAOS Compose Test Engineer** | Compose UI tests: one per Figma state, interactions → events, driving restrictions, rotary focus, 76 dp targets, day/night, accessibility checks (API 34+), screenshot tests at car resolution; runs on JVM (Robolectric) and on the head unit; no sleeps, no weak assertions | Yes | AAOS Figma UI Dev · AAOS Code Reviewer |
| **AAOS UX Reviewer** | Implementation vs Figma: fidelity score, missing states, tokens, driver distraction, rotary, day/night, accessibility | No | AAOS Figma UI Dev |
| **AAOS Figma Delivery** | End to end: read Figma → screen spec → implement (via AAOS Figma UI Dev) → build → `adb connect` + install → test on the board → evidence report | Yes | AAOS Compose Test Engineer · AAOS UX Reviewer |

**Figma connection.** Token Guard registers the official Figma MCP server (`figma`) for you — no `mcp.json` needed. On first use VS Code asks you to sign in to Figma.
`tokenGuard.figma.mcpServer`: `remote` (default, `https://mcp.figma.com/mcp`, needs a frame link with `node-id`) · `desktop` (Figma desktop app, Dev Mode MCP server, can use the current selection) · `off` (if you already configured Figma in `mcp.json`).

**Token-saving workflow** built into the agents: `get_metadata` outline first → `get_design_context` only on the sections needed → one `get_screenshot` at the end. Design tokens from `get_variable_defs` are turned into code by `#designTokens` (deterministic, no model output tokens).

Usage: pick **AAOS Figma UI Dev**, paste the frame link and the target, e.g. `https://www.figma.com/design/<file>?node-id=12-345 → SettingsScreen.kt`.

### Figma → board pipeline (AAOS Figma Delivery)

```
Figma link ─► 1 Read design ─► 2 Screen spec ─► 3 Implement ─► 4 Build (Gradle)
          ─► 5 adb connect + install + launch ─► 6 Test on board (tap / type / uiDump / screenshots) ─► 7 report.html
```
Example: `https://www.figma.com/design/<file>?node-id=12-345 → HvacScreen.kt, board 192.168.1.50`.
Add *"stop after the spec for my approval"* if you want to check the plan first. Installing the APK and device shell commands ask for confirmation.

Evidence goes to `evidence/<timestamp>_<name>/`: one screenshot per check, warning/error logcat on failures, `report.md` and `report.html` (device, Android version, APK, Figma link, pass/fail per step).

<p align="center"><img src="docs/images/evidence-report.png" width="620" alt="Evidence report"/></p>

<p align="center"><img src="docs/images/figma-mcp.png" width="560" alt="Figma MCP server registered by Token Guard"/></p>

## Agent-mode tools and skills

| Tool | Use instead of | Result |
|---|---|---|
| `#trimLog` | Reading a raw log | Logcat / tombstone / Gradle / Soong / JUnit log trimmed to errors and relevant frames (e.g. 689 → 20 lines) |
| `#readSymbol` | Reading a whole file | One function, method or class with line numbers (Kotlin, Java, C/C++, Python, TS, …) |
| `#runTrimmed` | Running a build in the terminal | Exit code + only the errors; asks for confirmation before running |
| `#designTokens` | Writing theme files by hand | Figma variables → `FigmaColors.kt` / `FigmaDimens.kt` / `FigmaTypography.kt` or `figma_colors.xml` / `figma_dimens.xml` |
| `#device` | Typing adb commands | `connect`, `info`, `launch`, `tap` (by id / text / description), `text`, `key`, `swipe`, `back`, `wait`, read-only `shell`, `instrument` (run instrumented tests as the current user) |
| `#installApk` | `adb install` by hand | Newest app APK (or androidTest APK with `test: true`), `-r -t -g --user current` (AAOS user 10+), asks for confirmation |
| `#uiDump` | Raw uiautomator XML / screenshots | Compact screen list: text, id, center, size in dp, ⚠ touch targets < 76 dp |
| `#evidence` | Collecting screenshots manually | `start` → `capture` (screenshot + pass/fail + note + logs) → `finish` (`report.md`, `report.html`) |

Skills: **`/android-log-triage`** (crash/ANR root cause), **`/build-error-fix`** (Gradle, Soong, CMake, tests), **`/figma-to-compose`** (design → Compose, token-lean), **`/design-tokens-sync`** (Figma variables → theme), **`/ui-accessibility-check`** (76 dp targets, glanceable text, rotary, driving restrictions, day/night contrast), **`/device-test-evidence`** (install, test on the board, evidence report), **`/compose-ui-testing`** (Compose test patterns and flaky-test rules).

Run **Token Guard: Customize Lean Agent** to copy the Lean agent into `.github/agents/` and change its tools with **Configure Tools…**

<p align="center"><img src="docs/images/configure-tools.png" width="720" alt="Configure tools"/></p>

## Helper model

The helper does cheap jobs: routing knowledge questions, summarizing old turns, rewriting long Vietnamese prompts as English specs, condensing logs, translating answers.

```jsonc
// settings.json
{
  "tokenGuard.company.baseUrl": "https://<company-host>/v1",
  "tokenGuard.company.model": "<model name>",
  "tokenGuard.company.apiStyle": "chat",        // or "completion"
  "tokenGuard.helper.provider": "auto"          // company first, then the cheapest Copilot model
}
```
Store the key with **Token Guard: Set Company API Key** (kept in VS Code SecretStorage). Self-signed certificate? Start VS Code with `NODE_EXTRA_CA_CERTS=/path/ca.pem`.

With `auto`, if the company model is not configured or fails, Token Guard switches to the **cheapest Copilot model** (GPT-6 Luna → Claude Haiku 5.5 → GPT-5.4 nano → mini/flash models) and retries the company model after 5 minutes. Copilot helper tokens are counted in the budget, so by default only `summary` runs on Copilot (`tokenGuard.helper.copilotTasks`).

## Use with other coding agents (npm skills)

Not on Copilot? All agents and skills are also published as portable **Agent Skills** with a CLI toolkit — Claude Code, Codex, Cursor, Gemini CLI or your company's own agent:

```bash
npx automotive-android-skills install            # detected agents + .agents/skills
npx automotive-android-skills install -d <dir>   # custom agent that reads SKILL.md from a folder
```
Details: [`packages/automotive-android-skills`](packages/automotive-android-skills/README.md).

## Settings

| Setting | Default | Description |
|---|---|---|
| `tokenGuard.budget.limit` | `50000` | Copilot token budget per session |
| `tokenGuard.history.keepRecentTurns` | `3` | Turns kept verbatim; older ones are summarized |
| `tokenGuard.history.maskOldCode` | `true` | Replace old code blocks with a note + attach current code from disk |
| `tokenGuard.history.keepCodeTurns` | `1` | Recent answers whose code is kept |
| `tokenGuard.router.enabled` | `true` | Let the helper answer knowledge questions |
| `tokenGuard.spec.rewrite` / `spec.minTokens` | `auto` / `150` | Rewrite long prompts as English specs |
| `tokenGuard.log.minLines` / `log.aiDigestAboveLines` | `20` / `80` | Log detection and AI digest thresholds |
| `tokenGuard.context.maxLines` | `200` | Max lines of code context |
| `tokenGuard.output.language` | `auto` | `auto` · `vi` · `en` · `translate` |
| `tokenGuard.helper.provider` | `auto` | `auto` · `company` · `copilot` · `off` |
| `tokenGuard.helper.copilotTasks` | `["summary"]` | Helper jobs allowed on Copilot |
| `tokenGuard.model.vendor` / `model.family` | empty | Force a model for `@lean` |
| `tokenGuard.agents.automotive` | `true` | Show the AAOS agents and shared instructions |
| `tokenGuard.agents.androidUi` | `true` | Show the in-vehicle UI agents and shared UI instructions |
| `tokenGuard.figma.mcpServer` | `remote` | `remote` · `desktop` · `off` |
| `tokenGuard.adb.path` | empty | Path to `adb` (default: `$ANDROID_HOME/platform-tools`, then PATH) |
| `tokenGuard.device.serial` | empty | Default device serial or `ip:port` |
| `tokenGuard.evidence.dir` | `evidence` | Folder for evidence runs |

## Commands

`Token Guard:` Set Company API Key · Test Company Endpoint · Test Helper Model · Select Helper Model… · Select Model for @lean… · Customize Lean Agent · Open Test Evidence Folder · Show Stats · Reset Budget · Open Full Log

## Benchmark

5 coding tasks (CAN parser, logcat bugfix, 596-line file, SOME/IP, 8-turn session), 58 hidden tests. Claude Sonnet played Copilot; helper = cheapest Copilot model; **helper tokens included**.

| Task | Without Token Guard | With Token Guard | Saving | Tests |
|---|---|---|---|---|
| Logcat bugfix (560-line log) | 49.9k | 4.2k | **−92 %** | 8/8 |
| Large file (596 lines) | 21.5k | 2.1k | **−90 %** | 9/9 |
| Long session (8 turns) | 39.3k | 12.1k | **−69 %** | 12/12 |
| CAN parser | 16.9k | 5.5k | −67 % | 15/15 |
| SOME/IP | 7.2k | 3.4k | −53 % | 14/14 |
| **Total** | **134.8k** | **27.3k** | **−80 %** | **58/58**, 20/20 first try |

Estimated cost (Sonnet 5.5 main, Haiku 5.5 helper): $0.42 → $0.084. One run per branch; prices from the GitHub Copilot price table (Oct 2026). Details and harness: [`benchmark/RESULTS.md`](benchmark/RESULTS.md).

## How it works

```
@lean <question>
  ├─ Router (helper)      knowledge question → helper answers (0 Copilot tokens)
  ├─ History              last N turns verbatim, older turns summarized (cached, incremental)
  ├─ Old code             masked; current version re-read from disk
  ├─ Logs                 rule-based trimming (logcat, tombstone, Gradle, Soong, JUnit) → full log saved
  ├─ Spec                 long Vietnamese prompt → concise English spec (code protected by placeholders)
  ├─ Code context         selection / enclosing function / #file, line-limited
  └─ Copilot (vscode.lm)  + "return only changed code" rules + budget
```

Copilot in VS Code already does context compaction, prompt caching, deferred tools, diff edits and ranged `read_file`; Token Guard does not re-implement them. Caching lowers **cost**, not **token counts** — Token Guard's trimming still matters when tokens are counted.

## Limitations

- `@lean` optimizes requests sent through `@lean`; the agents optimize through rules and tools, not by rewriting Copilot's own prompts.
- Token numbers are estimates from `countTokens`, not billing data.
- Each `@lean` turn may add 1–3 helper calls (slightly slower).
- Building AOSP (`m`) requires Linux; everything else works on all platforms.
- Device tools need `adb` (Android SDK platform-tools) and a board reachable over USB or TCP (`adb tcpip 5555`).

## Project structure

```
src/extension.ts      @lean handler, routing, message assembly, commands
src/tools.ts          trimLog, readSymbol, runTrimmed (agent-mode tools)
src/helper.ts         helper router: company model ↔ cheapest Copilot model
src/companyLlm.ts     OpenAI-compatible client (chat & completion)
src/context.ts        history → turns, cached summaries, code context
src/logTrimmer.ts     rule-based log trimming
src/codeGuard.ts      code masking and placeholders
src/budget.ts         status bar, stats
src/modelPicker.ts    model QuickPick for settings
src/designTokens.ts   Figma variables → Compose / XML tokens
src/figmaMcp.ts       registers the official Figma MCP server
src/device.ts         adb tools: device, installApk, uiDump, evidence report
src/prompts.ts        all system prompts
agents/               Lean, automotive/*.agent.md, android-ui/*.agent.md
skills/               log triage, build fix, figma-to-compose, design-tokens-sync, ui-accessibility-check
instructions/         shared AAOS Kotlin/Java and Android UI rules
benchmark/            proxy benchmark harness and results
```

Build from source: `npm install && npm run compile`, press **F5** to debug, `npx @vscode/vsce package` to build the `.vsix`.

## License

[MIT](LICENSE)

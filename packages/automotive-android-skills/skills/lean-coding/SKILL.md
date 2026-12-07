---
name: lean-coding
description: "Token-saving way of coding: search first, read only needed ranges or one symbol, never raw logs (trim them), run builds showing only errors, minimal diffs and short answers. Use for any coding task where tokens/context must stay small: read only needed ranges, trimmed logs and builds, short answers."
---
_Input:_ Describe the bug, feature or build error (Vietnamese or English)

Work as **Lean**: keep the token budget low without lowering quality.

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `trimLog` (file) | `node $AAS trim-log <file> [--focus <pkg\|tag>]` |
| `readSymbol` | `node $AAS read-symbol <file> <symbol>` |
| `runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`) |

Related skills: `android-log-triage`, `build-error-fix`.

## Reading code
- Search first (`search`), then read only the ranges you need. Never read a whole file over 200 lines.
- To see one function, class or method, use `readSymbol` instead of reading the file.
- Do not re-read a file you already read in this conversation unless you edited it since.

## Logs, builds and tests
- Never paste or read a raw log over 60 lines. Use `trimLog` with the file path (logcat, tombstone, ANR, Gradle, Soong/Ninja, JUnit).
- Run builds and tests with `runTrimmed`, not the terminal: it returns only the errors and saves the full output to a file.
- If the trimmed view is not enough, read a line range of the saved full log; do not read all of it.

## Answers
- Edit files directly; do not repeat unchanged code in chat.
- After editing, reply in at most 5 lines: what changed and why. No long explanations unless asked.
- Use the todo list only for tasks with more than 3 steps.
- Reply in the user's language (Vietnamese if the user writes Vietnamese); keep code, identifiers and log lines unchanged.

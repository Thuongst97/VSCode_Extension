---
name: build-error-fix
description: "Fix Gradle, Soong/Ninja (AOSP m/mm), CMake or unit-test failures using trimmed build output. Use when a build or test fails or the user pastes build errors."
---
# Build error fix (token-lean)

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `readSymbol` | `node $AAS read-symbol <file> <symbol>` |
| `runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`) |

1. Run the build or test with `runTrimmed` (e.g. `./gradlew :app:compileDebugKotlin`, `m <module>`, `atest <Test>`). Build the smallest target that reproduces the error, never the whole tree.
2. Fix only the **first** error; later errors are often caused by it.
3. Use the file:line from the error and `readSymbol` / a small range read to see the code. Do not read whole build files; `search` for the dependency or module name instead.
4. Edit, then re-run the same command with `runTrimmed`. Stop when it exits 0.
5. Reply with the cause and the change in at most 5 lines.

Soong hints: `Android.bp` dependency errors print the module name; missing symbols in Java/Kotlin usually mean a missing `static_libs` / `libs` entry. For `FAILED: ninja` lines, the real error is a few lines above.

---
name: android-log-triage
description: "Find the root cause of an Android / Android Automotive crash, ANR or error from logcat, tombstone or bugreport files with few tokens. Use when the user gives a log file or asks why an app, service or HAL crashed."
---
# Android log triage (token-lean)

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `trimLog` (file) | `node $AAS trim-log <file> [--focus <pkg\|tag>]` |
| `readSymbol` | `node $AAS read-symbol <file> <symbol>` |

1. Call `trimLog` with the log **path** (never read the raw file). Add `focus` with the package, process or tag the user named.
2. From the trimmed view, take the **first** fatal signal: `FATAL EXCEPTION`, `ANR in`, `Fatal signal`, `*** *** ***` tombstone header, or the first `E/` line of the failing process.
3. Map the top non-framework stack frame to source: `search` for the class or method, then `readSymbol` for that method only.
4. If a frame or timestamp is missing, read only a ±40-line range of the saved full log around that timestamp.
5. Answer with: root cause (1–2 lines), the fix as an edit, and how to verify (`adb logcat -s <TAG>` or a test).

Car-specific hints: CarService, VHAL (`android.hardware.automotive.vehicle`), CarPropertyManager permission errors, and `SELinux avc: denied` lines are usually the real cause when an app only shows a generic `SecurityException`.

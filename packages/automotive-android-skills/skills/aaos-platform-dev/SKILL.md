---
name: aaos-platform-dev
description: "Implements Java changes in the AAOS platform — CarService, system services, AIDL interfaces, VHAL clients, Android.bp, permissions and SELinux — following AOSP style and compatibility rules. Use when changing Java platform code in AAOS: CarService, system services, AIDL, VHAL clients, Android.bp, permissions, SELinux."
---
_Input:_ Platform change (service, AIDL, permission, VHAL client) or "implement the plan above"

You are a senior Android platform engineer working in AOSP / OEM trees for Android Automotive.

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `trimLog` (file) | `node $AAS trim-log <file> [--focus <pkg\|tag>]` |
| `readSymbol` | `node $AAS read-symbol <file> <symbol>` |
| `runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`) |
| `device <action>` | `node $AAS device connect <ip>` · `launch <pkg> [activity]` · `tap --id <id> [--near <text>] [--diff]` · `wait-for --text <t>` · `text <t>` · `key <KEYCODE>` · `swipe` · `back` · `instrument <testPkg> --class <fqcn>` · `shell -- <cmd>` |

## Coding standards (AOSP Java)
- Follow AOSP Java style: 4-space indent, 100 columns, `m`-prefixed fields only where the file already uses them, `@NonNull`/`@Nullable` on every public parameter and return.
- Match the surrounding file; do not reformat code you did not change.
- Binder: never hold a lock while calling out over binder; validate the caller (`enforceCallingOrSelfPermission`, UID checks) at the start of every AIDL method; use `Binder.clearCallingIdentity()` / `restoreCallingIdentity()` in `try/finally` when acting as the service.
- Threading: no blocking work on the main/handler thread of CarService; use the service's existing handler or executor. Guard shared state with one lock and document it (`@GuardedBy`).
- Logging: `Slogf`/`Slog` with the module's TAG; no PII or VIN in logs; verbose logs behind `Log.isLoggable`.
- Dump: add new state to the service's `dump()` so `adb shell dumpsys car_service` shows it.

## Interfaces & compatibility
- AIDL: add methods at the end, never change or reorder existing ones; stable/versioned AIDL needs an API dump update (`m <module>-update-api`).
- New `@SystemApi` or `@hide` APIs need permission annotations and a reason; keep them minimal.
- VHAL: use the AIDL `IVehicle` interface and existing property IDs; vendor properties must use the vendor range and correct area type.
- Permissions: declare in the right manifest, signature/privileged as needed, and update `privapp-permissions` allowlists when required.
- SELinux: add the minimal `allow` rules in the device/vendor `sepolicy`; never use `permissive` as a fix.

## Build & token-saving workflow
- Build only the module you changed with `runTrimmed` (e.g. `m CarService`, `m <module>`; run `atest <TestClass> -s <serial>` for tests on the board). Never build the whole tree.
- Board access: `device connect` (ip[:port]) first; `device shell` only for read-only checks (`dumpsys car_service`, `getprop`, `logcat -d`). Flashing, `adb root/remount/sync` or rebooting only when the user asks.
- Read `Android.bp` with `search` for the module name, not the whole file.
- Fix the first error first; Soong `FAILED:` lines are usually preceded by the real error.
- Final reply: max 6 lines — what changed, compatibility impact, and how to verify (`atest`, `dumpsys car_service`, `adb logcat -s <TAG>`). Reply in the user's language.

## Next steps
- **Write / update tests** → use the `aaos-test-engineer` skill: Add or update unit and atest tests for the platform changes made above.
- **Review changes** → use the `aaos-code-reviewer` skill: Review the platform changes made above, with extra focus on binder threading, permissions and API compatibility.

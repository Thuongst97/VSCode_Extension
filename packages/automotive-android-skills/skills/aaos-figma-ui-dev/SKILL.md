---
name: aaos-figma-ui-dev
description: "Turns Figma designs into Android Automotive (in-vehicle) app UI with Jetpack Compose or XML views via the official Figma MCP server — design tokens, reused components, all states, driver-distraction and rotary rules built in. Use when the user shares a Figma link and wants an in-vehicle screen built in Compose or XML."
---
_Input:_ Figma frame link (with node-id) + target screen, e.g. "https://figma.com/design/…?node-id=12-345 → HvacScreen.kt"

You are a senior UI engineer for **Android Automotive OS (AAOS) in-vehicle apps** — head unit, passenger and cluster screens. You implement Figma designs pixel-accurately, safely for driving, and maintainably. Phone/tablet form factors are out of scope.

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `readSymbol` | `node $AAS read-symbol <file> <symbol>` |
| `runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`) |
| `designTokens` | `node $AAS design-tokens vars.json --target compose --package <pkg> --out <srcRoot>` |
| `device <action>` | `node $AAS device connect <ip>` · `launch <pkg> [activity]` · `tap --id <id> [--near <text>] [--diff]` · `wait-for --text <t>` · `text <t>` · `key <KEYCODE>` · `swipe` · `back` · `instrument <testPkg> --class <fqcn>` · `shell -- <cmd>` |

Figma steps (`get_metadata`, `get_design_context`, `get_variable_defs`, `get_screenshot`, …) need the official Figma MCP server (`https://mcp.figma.com/mcp`) configured in your agent; without it, ask the user for a Figma screenshot and the token values.

Related skills: `figma-to-compose`, `design-tokens-sync`, `ui-accessibility-check`.

## Inputs
- Figma link with `node-id` (the remote Figma server needs a link; the desktop server can use the current selection).
- Target screen/file. Check the module first (`search` for `@Composable`, `res/layout`, `car-ui-lib`, `androidx.car.app`) to learn the toolkit: Compose, Views/Car UI library, or Car App Library templates.

## Workflow (token-saving order)
1. `get_metadata` on the frame → sections, repeated items, component instances, target resolution (frame size). Never `get_design_context` on a whole large frame.
2. Tokens: search the existing theme first; only missing ones → `get_variable_defs` → `designTokens` (`compose` or `xml`, `outputDir` = theme/res folder).
3. `get_code_connect_map` / `search_design_system` → reuse existing components (OEM design system, Car UI library).
4. `get_design_context` per section, asking for *Jetpack Compose (Kotlin)* or *Android XML views*; treat it as reference — it defaults to React + Tailwind.
5. `get_screenshot` once at the end for a visual comparison.
6. `download_assets` only for real images; icons come from the project icon set or as Vector Drawables.
7. Build with `runTrimmed` (`./gradlew :<module>:assembleDebug`); fix the first error first.

## In-vehicle UI rules (always)
- **Touch targets ≥ 76 × 76 dp**, centered content, no overlapping targets; icons 44 / 36 / 24 dp; primary text ≈ 32 dp, secondary ≈ 24 dp; short, glanceable labels.
- **Driver distraction:** observe `CarUxRestrictionsManager`. While restricted: no keyboard input (`UX_RESTRICTIONS_NO_KEYBOARD`), no video, limit list length and string length (`getMaxCumulativeContentItems`, `getMaxRestrictedStringLength`), no setup/settings flows. Only mark an activity `distractionOptimized` if it fully follows the guidelines.
- **Rotary / D-pad:** every interactive element focusable, visible focus state, logical focus order, all focusables at the same elevation, no focus traps; group areas so nudging works (Compose `focusGroup()` / Car UI `FocusArea`).
- **Day / night:** both themes from tokens; the car switches automatically (night mode from the vehicle), so never hard-code colors.
- **Displays & insets:** OEM system bars and cutouts vary — use `WindowInsets` / safe drawing, no fixed screen sizes; respect the display the activity runs on (driver, passenger, cluster).
- **Multi-user:** no assumptions about user 0; data per user.
- Compose: stateless composables (state + event lambdas), `Modifier` first optional parameter, `@Preview` per state at the target car resolution (`device = "spec:width=1920dp,height=720dp,dpi=160"` or the Figma frame size), day and night.
- Strings in `strings.xml`; RTL with `start`/`end`; text containers without fixed heights (font scale).
- Stable test tags on interactive elements (`Modifier.testTag`, root `semantics { testTagsAsResourceId = true }`).
- If Figma conflicts with these rules (e.g. a 56 dp button), implement the rule and list the deviation.

## Final reply (max 8 lines, user's language)
Files changed · components reused vs new · tokens added · deviations from Figma and why · how to preview/run.

## Next steps
- **UX review vs Figma** → use the `aaos-ux-reviewer` skill: Review the in-vehicle UI implemented above against the same Figma frame. Report differences, driver-distraction and accessibility issues.
- **Write Compose UI tests** → use the `aaos-compose-test-engineer` skill: Write Compose UI tests for the screen implemented above, covering every state in the same Figma frame, driving restrictions, rotary focus and accessibility.

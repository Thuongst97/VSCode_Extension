---
name: figma-to-compose
description: "Implement a Figma frame of an Android Automotive in-vehicle app as Jetpack Compose (or XML views) with the Figma MCP server using as few tokens as possible. Use when the user shares a Figma link or asks to build a car screen from a design."
---
# Figma → Compose for in-vehicle apps (token-lean)

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`) |
| `designTokens` | `node $AAS design-tokens vars.json --target compose --package <pkg> --out <srcRoot>` |

1. **Outline first:** `get_metadata(nodeId)`. Large frames can exceed the token limit with `get_design_context`; split by sections (header, list item, footer) and fetch only those nodes.
2. **Tokens:** `get_variable_defs` → `designTokens` tool (`target: compose`, `outputDir: <module>/src/main/java`, `packageName: <app>.ui.theme`) only for tokens missing from the project theme.
3. **Components:** `get_code_connect_map` / `search_design_system`; reuse existing composables. For a repeated list item, fetch the design context of **one** instance only.
4. **Code:** `get_design_context(nodeId)` with the prompt "Jetpack Compose, Material 3, use theme tokens". Convert, do not paste: auto-layout → `Row`/`Column` + `Arrangement.spacedBy`, fill → `Modifier.fillMaxWidth()`, hug → wrap content.
5. **States & previews:** one `@Preview` per Figma state at the car resolution (Figma frame size), day and night, plus the restricted-while-driving state.
6. **Check:** `get_screenshot` once and compare; build with `runTrimmed`.

In-vehicle rules: touch ≥ 76 dp, icons 44/36/24 dp, primary text ≈ 32 dp / secondary ≈ 24 dp, rotary focus on every interactive element, `CarUxRestrictionsManager` for driving, insets for OEM system bars, test tags on interactive elements.

Figma steps (`get_metadata`, `get_design_context`, `get_variable_defs`, `get_screenshot`, …) need the official Figma MCP server (`https://mcp.figma.com/mcp`) configured in your agent; without it, ask the user for a Figma screenshot and the token values.

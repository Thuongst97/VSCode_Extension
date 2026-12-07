---
name: figma-to-compose
description: Implement a Figma frame of an Android Automotive in-vehicle app as Jetpack Compose (or XML views) with the Figma MCP server using as few tokens as possible. Use when the user shares a Figma link or asks to build a car screen from a design.
argument-hint: Figma link with node-id and the target screen
---
# Figma → Compose for in-vehicle apps (token-lean)

1. **Outline first:** `get_metadata(nodeId)`. Large frames can exceed the token limit with `get_design_context`; split by sections (header, list item, footer) and fetch only those nodes.
2. **Tokens:** `get_variable_defs` → `designTokens` tool (`target: compose`, `outputDir: <module>/src/main/java`, `packageName: <app>.ui.theme`) only for tokens missing from the project theme.
3. **Components:** `get_code_connect_map` / `search_design_system`; reuse existing composables. For a repeated list item, fetch the design context of **one** instance only.
4. **Code:** `get_design_context(nodeId)` with the prompt "Jetpack Compose, Material 3, use theme tokens". Convert, do not paste: auto-layout → `Row`/`Column` + `Arrangement.spacedBy`, fill → `Modifier.fillMaxWidth()`, hug → wrap content.
5. **States & previews:** one `@Preview` per Figma state at the car resolution (Figma frame size), day and night, plus the restricted-while-driving state.
6. **Check:** `get_screenshot` once and compare; build with `runTrimmed`.

In-vehicle rules: touch ≥ 76 dp, icons 44/36/24 dp, primary text ≈ 32 dp / secondary ≈ 24 dp, rotary focus on every interactive element, `CarUxRestrictionsManager` for driving, insets for OEM system bars, test tags on interactive elements.

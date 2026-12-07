---
name: design-tokens-sync
description: Sync Figma variables (colors, spacing, radius, typography) into the Android theme — Compose objects or XML resources — and report what changed. Use when designers update tokens or a project needs its theme generated from Figma.
argument-hint: Figma link (file or frame) and the theme/resources folder
---
# Design tokens sync

1. `get_variable_defs` on the frame or page that uses the tokens (one call).
2. Call the `designTokens` tool with the JSON:
   - Compose: `target: compose`, `packageName: <app>.ui.theme`, `outputDir: <module>/src/main/java` → `FigmaColors.kt`, `FigmaDimens.kt`, `FigmaTypography.kt`.
   - Views: `target: xml`, `outputDir: <module>/src/main` → `res/values/figma_colors.xml`, `figma_dimens.xml`.
3. Map generated tokens into the app theme once (e.g. `lightColorScheme(primary = colorPrimary500, …)`); screens use the theme, not the generated names directly, unless no theme role fits.
4. Report: tokens added / changed / removed (compare with the previous generated file via git diff), skipped values (effects, gradients) that need manual handling.
5. Never hand-edit generated files; re-run the sync instead.

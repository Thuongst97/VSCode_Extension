---
name: ui-accessibility-check
description: Check an Android Automotive in-vehicle screen (Compose or XML) for Design-for-Driving and accessibility — 76 dp touch targets, glanceable text, rotary focus, driving restrictions, day/night contrast, labels, font scale, RTL. Use before merging in-vehicle UI changes.
argument-hint: Screen, composable or layout file to check
---
# In-vehicle UI accessibility check (Android Automotive)

For each interactive element and text on the screen:
- **Touch target ≥ 76 × 76 dp**, content centered, targets not overlapping. Compose: explicit `sizeIn(minWidth = 76.dp, minHeight = 76.dp)`.
- **Icons** 44 / 36 / 24 dp (primary / secondary / tertiary).
- **Glanceable text:** primary ≈ 32 dp, secondary ≈ 24 dp, a few words, no dense paragraphs.
- **Rotary / D-pad:** focusable, visible focus state, logical order, focus areas/groups, everything at the same elevation, no traps.
- **Driving restrictions:** with `CarUxRestrictions` active — no keyboard, no video, limited list items and string length, no setup/settings flows.
- **Contrast** ≥ 4.5:1 text, ≥ 3:1 icons — in **both day and night** themes (compute from token values).
- **Labels:** `contentDescription` for icon-only actions; `null` for decorative images.
- **Font scale & RTL:** no fixed text heights; `start`/`end`; `autoMirrored` directional icons.
- **Insets:** content not under OEM system bars or cutouts.

Output a table: element · issue · rule · fix. Add cheap tests: `assertHeightIsAtLeast(76.dp)`, `assertHasClickAction`, `onNodeWithContentDescription`, focus order with `performKeyInput { pressKey(Key.DirectionDown) }`.

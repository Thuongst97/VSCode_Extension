---
name: ui-accessibility-check
description: Check an Android screen (Compose or XML) for accessibility and in-car usability — touch targets, contrast, content descriptions, font scale, RTL, focus/rotary order. Use before merging UI changes or when a reviewer asks for an a11y pass.
argument-hint: Screen, composable or layout file to check
---
# UI accessibility check

For each interactive element in the screen:
- **Touch target:** ≥ 48 × 48 dp (phone) / ≥ 76 × 76 dp (Android Automotive). Compose: `Modifier.minimumInteractiveComponentSize()` or explicit `sizeIn(minWidth, minHeight)`.
- **Label:** `contentDescription` (or `semantics { contentDescription = … }`) for icon-only buttons; decorative images use `null`.
- **Contrast:** text ≥ 4.5:1, large text and icons ≥ 3:1, in both day and night themes — compute from the token values.
- **Font scale:** no fixed `height` on text containers; text can wrap or ellipsize; check at 200 %.
- **RTL:** `start`/`end` instead of `left`/`right`; mirrored directional icons (`autoMirrored`).
- **Focus & rotary:** logical focus order, visible focus indication, every action reachable without touch; no nested touch targets.
- **Driving (AAOS):** restricted content hidden while `CarUxRestrictions` require it.

Output a table: element · issue · rule · fix. Add tests where cheap: Compose `assertHeightIsAtLeast`, `assertHasClickAction`, `onNodeWithContentDescription`.

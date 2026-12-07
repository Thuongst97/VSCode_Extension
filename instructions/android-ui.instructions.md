---
applyTo: "**/ui/**/*.kt,**/*Screen.kt,**/*Composable*.kt,**/theme/**/*.kt,**/res/layout/**/*.xml,**/res/values/**/*.xml"
description: Shared UI rules for Android Automotive in-vehicle apps (Compose / XML), applied to every chat request touching UI files.
---
# In-vehicle UI (Android Automotive) — shared rules

- Target: Android Automotive head unit / passenger / cluster displays only (no phone/tablet layouts).
- Theme and generated Figma tokens only — no hard-coded colors, sizes or font sizes; day and night themes.
- Touch targets ≥ 76 × 76 dp, icons 44/36/24 dp, glanceable text (primary ≈ 32 dp, secondary ≈ 24 dp).
- Respect `CarUxRestrictionsManager`: no keyboard, video or long lists while driving.
- Rotary/D-pad: every interactive element focusable with a visible focus state and logical order.
- Handle OEM system bars and cutouts with insets; no fixed screen sizes.
- Strings in `strings.xml`; RTL with `start`/`end`; no fixed text heights.
- Compose: stateless composables, `Modifier` first optional parameter, previews per state at the car resolution, stable test tags.
- Reuse design-system components before creating new ones.

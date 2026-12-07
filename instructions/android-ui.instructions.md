---
applyTo: "**/ui/**/*.kt,**/*Screen.kt,**/*Composable*.kt,**/theme/**/*.kt,**/res/layout/**/*.xml,**/res/values/**/*.xml"
description: Shared Android UI rules (Compose / XML) applied to every chat request touching UI files.
---
# Android UI — shared rules

- Use theme tokens and generated Figma tokens; never hard-code colors, dimensions or font sizes.
- Strings in `strings.xml`; support RTL (`start`/`end`) and font scale (no fixed text heights).
- Compose: stateless composables (state + event lambdas), `Modifier` first optional parameter, `@Preview` for each state and dark theme.
- Touch targets ≥ 48 dp on phones, ≥ 76 dp on Android Automotive; content descriptions for icon-only actions.
- Reuse design-system components before creating new ones.
- Android Automotive: glanceable text, rotary focus for every interactive element, respect UX restrictions while driving.

---
name: compose-ui-testing
description: "Patterns for Jetpack Compose UI tests of Android Automotive in-vehicle apps — states, interactions, driving restrictions, rotary focus, 76 dp targets, day/night, accessibility checks, Robolectric vs head-unit runs, screenshot tests. Use when writing or reviewing Compose tests."
---
# Compose UI testing for in-vehicle apps — patterns

## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
| `device <action>` | `node $AAS device connect <ip>` · `launch <pkg> [activity]` · `tap --id <id> [--near <text>] [--diff]` · `wait-for --text <t>` · `text <t>` · `key <KEYCODE>` · `swipe` · `back` · `instrument <testPkg> --class <fqcn>` · `shell -- <cmd>` |

**Setup**
- JVM: `@RunWith(AndroidJUnit4::class)` + Robolectric + `@get:Rule val rule = createComposeRule()`; `testImplementation("androidx.compose.ui:ui-test-junit4")`, `debugImplementation("androidx.compose.ui:ui-test-manifest")`.
- Head unit / board / AAOS emulator: same tests under `src/androidTest`, or `createAndroidComposeRule<MainActivity>()` for activity-level flows.
- Accessibility checks: `androidTestImplementation("androidx.compose.ui:ui-test-junit4-accessibility")`, `rule.enableAccessibilityChecks()` — device API 34+, not Robolectric.

**Skeleton**
`kotlin
@Test fun loadingState_showsProgress_hidesContent() {
    rule.setContent { AppTheme { HvacScreen(state = HvacUiState.Loading, onEvent = {}) } }
    rule.onNodeWithTag(TestTags.PROGRESS).assertIsDisplayed()
    rule.onNodeWithTag(TestTags.FAN_SLIDER).assertDoesNotExist()
}

@Test fun fanUp_click_sendsIncreaseEvent() {
    val events = mutableListOf<HvacEvent>()
    rule.setContent { AppTheme { HvacScreen(state = fakeState(fan = 3), onEvent = { events += it }) } }
    rule.onNodeWithTag(TestTags.FAN_UP).performClick()
    assertThat(events).containsExactly(HvacEvent.FanUp)
}
`

**Matchers & actions:** `onNodeWithTag`, `onNodeWithContentDescription`, `onAllNodesWithTag(...).assertCountEquals(n)`, `hasText`, `hasClickAction`, `isEnabled`; `performClick`, `performTextInput`, `performScrollToNode`, `performTouchInput { swipeUp() }`, `performSemanticsAction`.

**Timing:** `rule.mainClock.autoAdvance = false` + `advanceTimeBy(ms)` for animations; `rule.waitUntil(5_000) { … }` for async; never `Thread.sleep`.

**Variants:** `CompositionLocalProvider(LocalDensity provides Density(density = 1f, fontScale = 1.5f))` for font scale, `LocalLayoutDirection provides LayoutDirection.Rtl` for RTL, night theme via the app theme parameter.

**In-vehicle checks:**
`kotlin
@Test fun drivingRestricted_hidesKeyboardEntry_andLimitsList() {
    rule.setContent { AppTheme { SearchScreen(state = fakeState(items = 50, uxRestricted = true), onEvent = {}) } }
    rule.onNodeWithTag(TestTags.SEARCH_FIELD).assertDoesNotExist()
    rule.onAllNodesWithTag(TestTags.RESULT_ITEM).assertCountEquals(MAX_ITEMS_WHILE_DRIVING)
}

@Test fun everyAction_isAtLeast76dp() {
    rule.setContent { AppTheme { HvacScreen(state = fakeState(), onEvent = {}) } }
    rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().forEach { /* assert size >= 76.dp via onNode(...) */ }
    rule.onNodeWithTag(TestTags.FAN_UP).assertHeightIsAtLeast(76.dp).assertWidthIsAtLeast(76.dp)
}

@Test fun rotary_dpadDown_movesFocusInOrder() {
    rule.setContent { AppTheme { HvacScreen(state = fakeState(), onEvent = {}) } }
    rule.onNodeWithTag(TestTags.FAN_DOWN).requestFocus()
    rule.onRoot().performKeyInput { pressKey(Key.DirectionRight) }
    rule.onNodeWithTag(TestTags.FAN_UP).assertIsFocused()
}
`
Render day and night (theme parameter); screenshot baselines at the car resolution, e.g. Robolectric `@Config(qualifiers = "w1920dp-h720dp-land-mdpi")`.

**Flaky smells to reject:** sleeps, index-based node lookup, asserting only `assertExists()`, tests depending on order, real network/database, unmocked time.

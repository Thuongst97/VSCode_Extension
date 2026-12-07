---
name: compose-ui-testing
description: Checklist and patterns for Jetpack Compose UI tests — test tags, state rendering, interactions, accessibility checks, clock control, Robolectric vs device runs, screenshot tests. Use when writing or reviewing Compose tests.
argument-hint: Composable or screen to test
---
# Compose UI testing — patterns

**Setup**
- JVM: `@RunWith(AndroidJUnit4::class)` + Robolectric + `@get:Rule val rule = createComposeRule()`; `testImplementation("androidx.compose.ui:ui-test-junit4")`, `debugImplementation("androidx.compose.ui:ui-test-manifest")`.
- Device: same tests under `src/androidTest`, or `createAndroidComposeRule<MainActivity>()` for activity-level flows.
- Accessibility checks: `androidTestImplementation("androidx.compose.ui:ui-test-junit4-accessibility")`, `rule.enableAccessibilityChecks()` — device API 34+, not Robolectric.

**Skeleton**
```kotlin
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
```

**Matchers & actions:** `onNodeWithTag`, `onNodeWithContentDescription`, `onAllNodesWithTag(...).assertCountEquals(n)`, `hasText`, `hasClickAction`, `isEnabled`; `performClick`, `performTextInput`, `performScrollToNode`, `performTouchInput { swipeUp() }`, `performSemanticsAction`.

**Timing:** `rule.mainClock.autoAdvance = false` + `advanceTimeBy(ms)` for animations; `rule.waitUntil(5_000) { … }` for async; never `Thread.sleep`.

**Variants:** wrap content in `CompositionLocalProvider(LocalDensity provides Density(density = 1f, fontScale = 2f))` for font scale, `LocalLayoutDirection provides LayoutDirection.Rtl` for RTL, dark theme via the app theme parameter.

**Android Automotive:** touch targets `assertHeightIsAtLeast(76.dp)` / `assertWidthIsAtLeast(76.dp)`; rotary focus with `requestFocus()` + `assertIsFocused()`; restricted (driving) state hides non-optimized content.

**Flaky smells to reject:** sleeps, index-based node lookup, asserting only `assertExists()`, tests depending on order, real network/database, unmocked time.

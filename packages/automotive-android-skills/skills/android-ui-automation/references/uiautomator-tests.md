# UI Automator tests

Use UI Automator when the test crosses app borders (system UI, permission dialogs, HVAC bar, another app) or runs against a release build. Inside one Compose app, Compose UI tests are faster and more stable (skill `compose-ui-testing`).

```kotlin
// build.gradle.kts, use the newest stable version that the project allows
androidTestImplementation("androidx.test.uiautomator:uiautomator:2.4.1")
androidTestImplementation("androidx.test.ext:junit:<version>")
androidTestImplementation("androidx.test:runner:<version>")
```

## Pattern

```kotlin
private const val PKG = "com.example.treelab"
private const val TIMEOUT = 20_000L

@RunWith(AndroidJUnit4::class)
class TreeLabUiTest {
    private val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())

    private fun find(selector: BySelector): UiObject2 =
        checkNotNull(device.wait(Until.findObject(selector), TIMEOUT)) { "Not on screen: $selector" }

    @Before
    fun launch() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        context.startActivity(
            context.packageManager.getLaunchIntentForPackage(PKG)!!
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                .putExtra("tags", true),
        )
        find(By.pkg(PKG).depth(0))
    }

    @Test
    fun save_showsSaved() {
        find(By.res("save")).click() // Compose testTag: no "package:id/" prefix
        assertTrue(device.wait(Until.hasObject(By.res("status").text("Status: saved")), TIMEOUT))
    }

    @Test
    fun deleteIcon_ofProfile2() {
        // The icons have no name. Pick by position: same row as the text, second from the left.
        val row = find(By.text("Profile2")).visibleBounds
        val icons = device.findObjects(By.pkg(PKG).clickable(true))
            .filter { it.visibleBounds.centerY() in row.top..row.bottom && it.visibleBounds.right < device.displayWidth / 3 }
            .sortedBy { it.visibleBounds.left }
        icons[1].click()
        assertTrue(device.wait(Until.hasObject(By.text("Status: delete 2")), TIMEOUT))
    }

    @Test
    fun station25_isReachedByScrolling() {
        val list = find(By.res("list"))
        list.setGestureMargin(list.visibleBounds.height() / 5)
        val item = checkNotNull(list.scrollUntil(Direction.DOWN, Until.findObject(By.text("Station 25"))))
        item.click()
        assertTrue(device.wait(Until.hasObject(By.text("Status: station 25")), TIMEOUT))
    }
}
```

Imports: `androidx.test.uiautomator.{By, BySelector, Direction, UiDevice, UiObject2, Until}`.

## Rules

- `By.res("save")` finds a Compose test tag (the app sets `testTagsAsResourceId`). `By.res(PKG, "save")` finds a View id.
- Always `wait(Until…)`. No `Thread.sleep`. `findObject` without waiting returns `null` while the screen is loading.
- `UiObject2` gets stale when the screen changes (`StaleObjectException`). Find it again after every action.
- Selector order as in the skill: id, exact text or description, position beside a named element. No child indexes.
- Texts change with the language. Prefer ids, or read the string from the resources of the app.
- One test checks one behaviour, starts from a known screen and leaves the device as it was.
- Give containers without a stable id a tag in the app instead of writing a clever selector.

## Run

```bash
node $AAS run -- ./gradlew :app:assembleDebug :app:assembleDebugAndroidTest
node $AAS install-apk --module app && node $AAS install-apk --module app --test
node $AAS device instrument <pkg>.test --class <pkg>.<TestClass>
```

`device instrument` runs for the current user, which matters on AAOS. Do not call `ui-dump` while a test runs: Android allows one UI Automator connection at a time.

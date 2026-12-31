# The UI tree

`uiautomator dump` writes the accessibility tree of the windows on screen as XML. `ui-dump` reads the same tree and prints only useful elements. Read the raw XML only when `ui-dump` is not enough:

```bash
adb shell 'uiautomator dump --windows /data/local/tmp/ui.xml && cat /data/local/tmp/ui.xml' > ui.xml
```

`--windows` needs Android 11 or later. It gives `<displays><display id><window title><hierarchy><node …>`. Without it there is only the active window. Delete the old file before a new dump, because a failed dump leaves the old one and you would read an old screen.

## Attributes

| Attribute | Meaning, and the trap |
|---|---|
| `text`, `content-desc` | Visible text, and the name for accessibility. An icon should have `content-desc`; if both are empty, the app has an accessibility defect worth reporting |
| `resource-id` | `package:id/name` for Views, the plain test tag for Compose. Not unique: list rows repeat it |
| `class` | Role, not the real class. Compose reports `android.widget.Button`, `android.view.View`, `android.widget.SeekBar` … |
| `clickable` | Often on a parent, while the text is in a child. Tap the clickable one |
| `checked` | Means something only when `checkable="true"` |
| `selected` | Tabs, chips, the current gear. Not the same as `checked` |
| `enabled` | `false` still can be `clickable="true"` |
| `bounds` | `[left,top][right,bottom]` in pixels of its display, also for parts scrolled out of view |

## Compose

| In the code | In the tree |
|---|---|
| `Button { Text("Save") }` | A clickable node without text, with a child that has the text. `ui-dump` puts the text on the button |
| `Icon(…, contentDescription = null)` in `IconButton` | A clickable node without a name |
| `Modifier.testTag("save")` | Nothing, unless a parent sets `testTagsAsResourceId`. Then `resource-id="save"` |
| `Switch`, `Checkbox` | `checkable` and `checked` |
| `Slider` | `SeekBar`, focusable but not clickable, no value. Verify the value from the text next to it |
| `clearAndSetSemantics { }` on a button | The texts are gone. The node may stay as a clickable without a name |
| `Canvas` with `pointerInput` | Nothing at all |
| `LazyColumn` | Only the items on screen. Scroll to get the others |

Expose the tags once, at the root of the app:

```kotlin
@OptIn(ExperimentalComposeUiApi::class)
Surface(Modifier.semantics { testTagsAsResourceId = true }) { App() }
```

Dialogs and popups are separate windows with their own root, so set it there again.

## When something visible is not in the tree

1. Did the dump come from the right display and window? Use `ui-dump` without `--package`.
2. Is the screen still changing? `device wait-for`.
3. Is it a WebView, map, video, game or `Canvas`? Then its content often has no nodes. Say so. The lasting fix is in the app: `Modifier.semantics { contentDescription = "…"; onClick { …; true } }` on the drawn part, or a transparent clickable on top.
4. Can another way reach the same function: a key, rotary, an intent, a deep link?
5. Tap coordinates only when you know the position for certain in device pixels, for example from the neighbours in the tree, and check the result with `--diff`.

## When there is no tree

| Message | Reason and what to do |
|---|---|
| `could not get idle state` / "never becomes idle" | UI Automator waits for a quiet screen. Wait for the loading to end. For an endless animation on a test device: `adb shell settings get global animator_duration_scale`, set it to `0`, restart the screen, and put the old value back at the end (`null` means `settings delete`) |
| Empty tree | Screen off (`device key KEYCODE_WAKEUP`), or a window that is just opening. Look again |
| Killed, or no answer | Low memory on the device, or another UI Automator user is connected, such as Appium, uiautomator2 or a running instrumented test. Android allows one at a time. Stop yours, or read the tree through that session |
| Black screenshot | Secure window (`FLAG_SECURE`) or screen off. Do not try to get around it; use the tree |

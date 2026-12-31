# Android Automotive

## Displays

`node $AAS device displays` lists them, for example:

```
0: Built-in Screen 1024x768
2: HDMI Screen 400x600
3: ClusterOsDouble-VD 400x500 (virtual, no screenshot: …)
```

- `--display` takes this logical number. `input -d`, `am start --display` and the tree use it too.
- `screencap -d` wants the long physical number instead. The `screenshot` command translates it. A virtual display has no physical number and cannot be captured this way; read its tree.
- Coordinates start at 0,0 on every display, so a position without its display is worthless.
- One display can hold several windows: status bar, HVAC bar, app, dialog. `ui-dump` prints the window before its elements.
- `No window in the UI tree of display 0` while the system starts or switches users means: wait and look again. Do not use another display instead.

## Users

AAOS usually runs user 0 in the background and the driver as user 10 or higher.

```bash
adb shell am get-current-user
adb shell pm list packages --user 10 | grep <pkg>
```

Install with `node $AAS install-apk` (it uses `--user current`). `Activity class … does not exist` for an installed app means that the current user does not have it, or is not started yet. Switching the user is visible to people in the car, so do it only when asked.

## Several controls with the same name

Driver and passenger parts share id and description. From the HVAC bar of an AAOS 13 emulator:

```
[7]  ImageView "Raise temperature" id=hvac_increase_button beside "61° | 68°" (1 of 2) {clickable} @(230,720)
[26] ImageView "Raise temperature" id=hvac_increase_button beside "68° | 61°" (2 of 2) {clickable} @(970,720)
```

`device tap --desc "Raise temperature" --near "68°"` takes the one whose closest text is 68°, the passenger. When both show the same value, use `--nth` (1 is the leftmost in a row). Which side is the driver depends on the car (left- or right-hand drive), so check instead of assuming.

## Rotary and keys

```bash
node $AAS device key KEYCODE_DPAD_DOWN      # also UP, LEFT, RIGHT, CENTER
node $AAS ui-dump --package <pkg>           # the element with {focused}
```

Every control must be reachable, the focus must be visible (screenshot), and Back must leave the screen. These keys move the focus like a D-pad; a real rotary controller goes through the rotary service and can behave differently, so say which one you tested.

## Driving restrictions

Some screens change or block while driving. Read the state with `adb shell dumpsys car_service`. Simulate driving only on an emulator or a bench, only when asked, and go back to Park afterwards. `adb shell cmd car_service help` lists what this build supports. Never do this in a moving car.

## Day and night

`adb shell cmd uimode night` reads the mode, `… night yes` and `… night no` set it. Take a screenshot in both, because the tree does not show colors. Put the first mode back.

## Touch targets

`ui-dump` marks clickable elements under 76 x 76 dp. Report them as findings; it is not a reason to skip the tap.

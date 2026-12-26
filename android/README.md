# Full Steam Quest for Android (Offline)

A thin, strictly offline native Android wrapper around `docs/play.html` for Android phones, tablets, and gaming handhelds (such as Anbernic Android devices).

- **Zero network access:** does not request `android.permission.INTERNET` and blocks any external URLs inside the WebView.
- **No duplicated game files:** Gradle copies `../docs/` and generates launcher icons from `../docs/img/icon-512.png` at build time.
- **Gamepad & D-Pad controls:** physical buttons and sticks work across driving, quizzes, shop, train picker, and menus.
- **Android 7.0+ (`minSdk 24`):** touchscreen and gamepad are both marked optional so it installs on all Android handhelds and tablets.

## Gamepad controls

| Context | Input | Action |
| --- | --- | --- |
| Driving | `A`, `R2`, D-Pad Up, Stick Up | Go / throttle (hold) |
| Driving | `B`, `L2`, D-Pad Down, Stick Down | Brake (hold) |
| Driving | `Y` | Horn / whistle (hold) |
| Driving | `X` | Stoke coal (hold) |
| Driving | `R1` (or D-Pad Right) | Next camera view (or Lake bridge at a switch) |
| Driving | `L1` | Reverse direction when stopped (or toggle switch) |
| Driving | D-Pad Left | Cycle sky / time of day (or Main line at a switch) |
| Driving | `Start` / `Select` | Menu / Train picker |
| Quizzes & menus | D-Pad / Stick, `A`, `B`, `Y` | Move focus, Confirm / Next, Back, Hint |

Touch controls continue to work normally whenever the screen is tapped.

## Building locally

Requires JDK 17, Android SDK (`platforms;android-35` and `build-tools;35.0.0`), and Gradle 8.10.2.

```sh
cd android
gradle assembleRelease
```

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`. Without signing environment variables it uses the local Android debug keystore; set `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` to sign with a release key.

## Automatic releases & Obtainium updates

`.github/workflows/android-apk.yml` automatically builds `FullSteamQuest-offline.apk` whenever `docs/` or `android/` changes on `main`, verifies that `android.permission.INTERNET` is absent, and publishes a GitHub Release.

To keep upgrades in-place (preserving saved progress), add these four repository secrets in GitHub Settings -> Secrets and variables -> Actions:

- `ANDROID_KEYSTORE_BASE64`: base64-encoded `.jks` keystore (`base64 -w0 fullsteamquest.jks`)
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Parents can then point [Obtainium](https://github.com/ImranR98/Obtainium) on an Android device at this repository to pull updates whenever they briefly connect Wi-Fi, while the game itself stays completely offline.

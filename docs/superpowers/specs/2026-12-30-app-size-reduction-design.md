# Smaller app download: design

Date: 2026-12-30. Status: steps 1-5 done on release/2.2.2, waiting for a real phone test and an iPhone build. Optional steps not approved.

## Intent and why
Make the app smaller to download and install, and lighter to run, without breaking or removing anything.

## Measured starting point (2.2.1 bundle, versionCode 141)
What one arm64 Android phone downloads, compressed: about 46 MB.

| Part | Size |
|---|---|
| App code (dex) | 20.9 MB |
| Web files, images, on-device models | 16.3 MB |
| Scanner libraries (arm64) | 6.5 MB |
| Resources | about 2 MB |

## Goals
- Remove code and bytes nobody uses.
- Every existing feature keeps working on Android, iOS and web.

## Non-goals
- No feature removed, no new dependency, no database or server change, no new hosting traffic.

## Anti-goal (failure even if the numbers are good)
- A plugin that works in debug and breaks only in the release build.

## Approaches considered
1. Shrink only web files. Low risk, but leaves the largest part (app code) alone.
2. Shrink web files and turn on Android code shrinking with cautious settings. **Chosen by owner.**
3. Also download the background remover and the text reader on demand. Largest saving, but needs internet on first
   use, adds hosting traffic (fee rule) and relies on Google Play services. Left for later.

## Steps, one commit each so any can be reverted alone
1. Android code shrinking (R8) and resource shrinking. Removes unused code only: no renaming and no code
   rewriting, because plugins are found by name at run time. The LevelPlay plugin names a rules file it does not
   ship, so its rules live in our `proguard-rules.pro`.
2. Scan hints and the YiQi logo become WebP. The app needs iOS 16.6+ / Android 8+, which both support WebP.
3. The iPhone release steps use `npm run ionic:build`, which leaves out the old-browser copy of the code.
4. The background remover loads when someone taps it, not whenever a product form opens.
5. Unused packages are removed. Only the native date picker was shipping in the app.

## Checks
- Unit tests, type check and size comparison after each step.
- Release build with shrinking on: emulator first, then the owner's phone before it ships. Sign-in, Live Scan,
  barcode, purchases, ads, push, maps, widgets.
- iPhone build: on the Mac.

## Results (2026-12-30)
- arm64 phone download, compressed: 45.6 MB to 33.0 MB. App code 20.9 to 10.9 MB, web files and models 16.3 to 13.8 MB.
- Upload bundle: 65.6 MB signed to 57.2 MB unsigned (4.4 MB of that is R8's mapping file, which phones do not download).
- Cold start: no measurable change on an Android 11 emulator (medians 716 ms unshrunk, 768 ms shrunk, 12 starts each, noisy).
- Emulator, Android 11 and 16: every native plugin has the same methods as 2.2.1 apart from the removed date picker.
  Barcode, live text, reCAPTCHA, ads start-up, RevenueCat start-up and the paywall screen all ran.
- Not covered by an emulator: Google / Apple sign-in, a real purchase, a delivered push, a shown ad, home-screen widgets.

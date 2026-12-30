# Smart Study Planner (offline Android app)

No server, no accounts, no external AI. Everything runs on the phone.

## Build the APK (needs internet once, on YOUR computer)
    cd mobile
    npm install
    npx expo install --fix          # aligns package versions with the Expo SDK
    npm test                        # 7 engine tests
    npm install -g eas-cli
    eas login                       # free Expo account (only for the cloud build service)
    eas build -p android --profile preview     # produces an installable .apk, download link at the end

No Expo account? Build locally (needs JDK 17 + Android Studio SDK):
    npx expo prebuild -p android && cd android && ./gradlew assembleRelease
    # APK: android/app/build/outputs/apk/release/app-release.apk

## Architecture
- `src/engine/importers.js`  .xlsx/.xls (SheetJS) and .docx (zip + XML tables) readers, merged cells filled
- `src/engine/extractor.js`  finds one programme's classes in any grid layout (days or times as columns/rows);
  fuzzy code match ("BED-ICT-3" finds "BEDICT35")
- `src/engine/scheduler.js`  constraint-based planner: fixed blocks, meals, breaks, goals, day-load balancing
- `src/engine/learner.js`    logistic regression trained ON the phone from the user's edits (keep/add = 1, delete/move = 0)
- Data: AsyncStorage (on device). Reminders: expo-notifications (local, weekly repeat).

## Honest status
Done + tested in Node: xlsx, xls, docx import; programme filtering; scheduling (no overlaps, ~goal hours, locked
blocks kept); on-device learning. The learner is a small trained model, but it only starts after 20+ of your edits;
before that the planner uses fixed rules. It is NOT a neural network.
NOT done: PDF and .doc import (app shows a clear message), OCR, SQLite (AsyncStorage used), dashboard, progress
screens, first-run wizard, dark theme, backup/restore, spaced repetition and deadlines, lecturer extraction.
NOT verified: the APK build, running on a device/emulator, notifications, airplane mode.

## Build the APK with no setup (GitHub Actions)
1. Create a free GitHub repo and upload this whole folder (keep `.github/workflows/build-apk.yml`).
2. Open the repo -> Actions -> "Build APK" -> Run workflow (it also runs on every push to main).
3. When it finishes (~10 min), open the run and download the `smart-study-planner-apk` artifact. Unzip it: the .apk is inside.
The APK is signed with a debug key: fine for installing on your own phone (allow "install unknown apps").

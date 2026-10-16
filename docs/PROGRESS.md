# Progress and verification

## Phases

1. Planning — done (`docs/PLAN.md`)
2. Foundation (Expo SDK 58, Router, TS strict, ESLint, Prettier, Jest, CI) — done
3. Persistence (SQLite, migrations, repositories) — done
4. Core features (form, detail, dashboard, inventory, expired) — done
5. Notifications (planner, reconcile, Expo adapter) — done
6. Settings, CSV/JSON export, validated JSON import — done
7. Quality (a11y labels, empty/error states, lint, tests) — done
8. Release prep (icons, identifiers, permissions, release APK) — done for Android; iOS not built

## Automated checks (run on 2026-10-16)

- `npm run check` = ESLint + Prettier + `tsc --noEmit` + Jest: **all pass, 0 lint warnings**
- Jest: **14 suites, 117 tests, 117 passed, 0 failed**
  - Unit: dates (leap years, month/year boundaries, DST-safe), status, validation, lifecycle/partial consumption,
    reminder planning, inventory filter, import/export + CSV escaping
  - Integration (real SQLite via node:sqlite): migrations, constraints, CRUD, reopen-file persistence, atomic import,
    settings; reconcile idempotence/cancel/reschedule through a fake notification adapter
  - UI (React Native Testing Library): add/edit/validation/double-submit/batches/permission prompt, detail
    (consumed, discarded, restore, partial quantity, delete confirmation), dashboard, inventory search/filter/sort/history,
    expired triage, settings, export, import (confirm, duplicate choice, invalid files)
- `npx expo-doctor`: 20/20 checks passed

## Verified on an Android emulator (Pixel 4 XL AVD, Android 16, release build, 2026-10-16)

- App installs and launches; first-run empty state renders
- Real Android 13+ notification permission dialog appears from the in-app "Allow notifications" button
- Added a product via the real UI incl. the native date picker; dashboard counts and status text correct
- Data persisted after force-stopping and relaunching the app
- OS alarm registered for the correct local time (09:00 IST on the expiry date); changing the reminder time in
  Settings rescheduled the OS alarms; discarding a product removed its alarm (1 → 0)
- A reminder was **actually delivered** with the app in the background ("Delivery test expires today") on the
  `expiry-reminders` channel; tapping it opened that product's detail screen
- Merged manifest has POST_NOTIFICATIONS and RECEIVE_BOOT_COMPLETED and no exact-alarm permission

Bug found only on-device and fixed: a fresh Android install reports permission `denied` (with `canAskAgain`), which the
app showed as "blocked" with no way to allow. Now mapped to "not requested yet" (regression test added).

## NOT verified

- Any **physical phone** (only the emulator). OEM battery restrictions and Doze delays were not exercised.
- Reboot persistence of scheduled reminders (relies on `RECEIVE_BOOT_COMPLETED`; not tested)
- **iOS**: not built or run; iOS notification behavior is from documentation only
- Export/import through the real system share sheet and file picker (covered only by faked file services in tests)
- Dark theme and large-font layouts were not visually inspected on a device
- Screen-reader (TalkBack) behavior: labels/roles are set, but TalkBack was not run
- The CI workflow has not run (no remote repository was created)

## Known limitations / decisions

- Release APK is signed with Expo's debug keystore (sideloading only) and is ~100 MB because it contains all four CPU
  ABIs; use `-PreactNativeArchitectures=arm64-v8a` or an AAB for a small production build.
- Gradle 9.6.0 (already cached locally) was used instead of the template's 9.4.1 because the 9.4.1 download kept
  failing on this network; this only touches the generated, git-ignored `android/` folder.
- Quantity is optional; a batch with quantity 0 left via "set exact quantity" stays active until marked consumed.
- Reminder list for an item already past its reminder days still lists those days in the detail screen text.

## Product pictures (2026-10-17)

- Automated: `npm run check` (eslint + prettier + tsc + jest): **253 tests / 23 suites passed**, no lint or type errors.
  New tests cover URL sanitising, migration 3 (upgrade from v2 incl. backfill from the barcode cache), repository
  round trips, edit/quantity/lifecycle preservation, backup round trip, `ProductImage` states (none, loading, loaded,
  error, URL change), thumbnails in Inventory/Dashboard/Expired, detail picture and labels in English and Hindi,
  scan → form → saved URL, no-picture and offline-cache paths, and the duplicate-barcode decision never changing the
  existing product. Image loading is simulated with `onLoad`/`onError`; no test touches the network.
- Emulator (Pixel 4 XL AVD, arm64 release build installed over the earlier build): the app upgraded in place, the
  existing scanned product now shows its picture on Home, Inventory and the detail screen, in Hindi.
- NOT verified on a device: a picture failing over a real network, the no-picture placeholder visually, dark theme,
  a physical phone. Pictures load from the Open Food Facts image CDN, which was not exercised under slow/offline
  conditions on the emulator.

# ExpiryMate

Offline-first mobile app that tracks expiry dates of household products (food, medicines, personal care, cleaning,
baby products) and reminds you before they expire. Built with Expo SDK 58, React Native, TypeScript (strict),
SQLite and local notifications. No account, no backend, no paid services; data never leaves the phone.

> Expiry dates are entered by you. ExpiryMate is a reminder aid and never states that a product is safe to use.

Android is the primary target. The code is iOS-compatible, but iOS has **not** been built or run (see
[Verification status](#verification-status)).

## Features

- **Home**: totals (active, expiring within the warning period, expired, low stock), upcoming list by urgency, first-run
  empty state, add button, notification-permission prompt with explanation.
- **Add / edit**: name, category, expiry date (required), purchase date, quantity + unit, storage location, brand, notes,
  low-stock level, per-product reminders. Native date picker, inline validation, double-submit protection.
- **Batches**: every row is one batch with its own expiry. "Save and add another batch" and "Add another batch" keep
  batches separate.
- **Status**: expired / expires today / expiring soon / safe for now / consumed / discarded, always shown as text + icon
  - colour. Calendar-date arithmetic in the device's local timezone.
- **Details**: mark consumed or discarded (reversible), partial consumption / exact quantity, edit, delete (confirmed).
- **Inventory**: search name/brand, filter by category and status, sort (nearest expiry / name / recently added),
  consumed and discarded history. **Expired** tab for triage.
- **Reminders**: local notifications at 7 / 3 / 0 days before by default (configurable globally and per product,
  reminder time of day, global and per-product off switch, optional limited post-expiry repeats).
- **Settings**: reminders, warning period, low-stock level, theme (system/light/dark), JSON backup export, CSV export,
  validated JSON import.

- **Barcode scanning**: Add Product → Scan Barcode (EAN-13/EAN-8/UPC-A/UPC-E via `expo-camera`), Open Food Facts lookup
  with a local SQLite cache, manual-entry fallback; the barcode is never lost. Lookup never supplies an expiry date.
- **Scan product** (one scanner for barcode and dates, hands-free): Add Product → Scan product. Hold the pack in
  front of the camera. A retail barcode (EAN-13/EAN-8/UPC-A/UPC-E) is read live and the Open Food Facts lookup starts in
  the background; the printed date, batch and name are read from small photos taken every moment (see below), and the
  review screen appears by itself once the expiry date has been seen twice. "Take photo" and the gallery stay as a
  backup. Text is read **on the phone** with Google ML Kit, so it works offline and nothing is uploaded; every
  temporary photo is deleted straight after it is read. Typing a barcode by hand and "Use barcode only" still work.
- **Product pictures**: the picture URL from the lookup is stored with the product and shown as a thumbnail in the Home,
  Inventory and Expired lists and larger on the detail screen (see below).
- **Languages**: English and Hindi (Settings → Language), device language detected with English fallback.

## Getting started

Requirements: Node 22+, npm. For Android builds: JDK 17+ and the Android SDK (`ANDROID_HOME`).

```bash
npm install
npm run check      # lint + prettier + typecheck + tests
```

Run on an Android emulator/device (needs a native build; Expo Go is not used because the app uses native modules):

```bash
npx expo run:android             # debug build + Metro dev server
npx expo run:android --variant release --no-bundler   # standalone release build (JS bundled in)
```

### Running on a real phone

1. Enable Developer options and USB debugging on the phone, connect it, and confirm `adb devices` lists it.
2. `npx expo run:android --variant release --no-bundler --device` and pick the phone, **or** install a built APK:
   `adb install -r android/app/build/outputs/apk/release/app-release.apk`.
3. Open the app, add a product expiring tomorrow and allow notifications when asked.

### Commands

| Task                           | Command             |
| ------------------------------ | ------------------- |
| Lint (ESLint + Prettier check) | `npm run lint`      |
| Format                         | `npm run format`    |
| Type check                     | `npm run typecheck` |
| Tests                          | `npm test`          |
| All checks                     | `npm run check`     |
| Dependency health              | `npx expo-doctor`   |

Development only: Settings shows "Developer: load sample data" in debug builds (`__DEV__`).

## Architecture

```
src/
  app/                 Expo Router routes (thin re-exports) + root layout (opens DB, builds services)
    (tabs)/            Home, Inventory, Expired, Settings
    product/           [id] detail, form (add/edit/new batch)
  domain/              Pure TypeScript: dates, status, validation, lifecycle/quantity, reminders planner,
                       inventory filter, import/export. No I/O, fully unit tested.
  database/            Db interface, expo-sqlite adapter, migrations, repositories, dev seed
  services/            notifications (adapter + reconcile), files (picker/share)
  features/            app (AppProvider state), dashboard, inventory, products, notifications, settings
  components/          Reusable UI (Button, Card, Chip, DateField, StatusBadge, ProductCard, ...)
  theme/               Palettes (WCAG-checked light/dark), spacing, typography, useTheme
  test-utils/          Fixed clock fixtures, node:sqlite-backed test Db, fake notification/file services
docs/                  PLAN.md (requirements, decisions), PROGRESS.md (status and test results)
```

Boundaries: UI → `AppProvider` (the only place that writes) → repositories (`Db`) and the notification reconciler.
`AppProvider` takes injectable `services` (`db`, `notifications`, `files`, `now`), which is how tests run against
real SQLite with a fake OS and a fixed clock.

### Database

SQLite via `expo-sqlite`, migrations tracked with `PRAGMA user_version` (`src/database/migrations`). Migration 1:

```
products(id PK, name, category, brand, expiry_date, purchase_date, quantity, unit, low_stock_threshold,
         storage_location, notes, reminders_enabled, reminder_offsets (JSON), status active|consumed|discarded,
         status_changed_at, created_at, updated_at)
settings(key PK, value JSON)
```

Indexes: `expiry_date`, `status`, `(status, expiry_date)`, `name`. CHECK constraints enforce date format, non-blank name,
non-negative quantity and valid status. **Calendar dates are `YYYY-MM-DD` strings** (no timezone); timestamps are ISO-8601
UTC. Categories are text keys validated in code, so adding one needs no migration. An older app opening a newer
database refuses to run rather than corrupting it.

### Scan product

`src/domain/expiryScan/` interprets recognised text (pure TypeScript, unit-tested; it never calls the camera or OCR).
`src/services/ocr/` wraps `@react-native-ml-kit/text-recognition` and deletes the temporary photo after every read,
including on failure. `src/features/scan/ScanProductModal.tsx` is the single scanner (live barcode + lookup, photo,
manual entry, duplicate-barcode prompt), `ReviewStep.tsx` is the review screen and `BarcodeCard.tsx` shows the lookup
state. `ProductForm.applyScanResult` merges the result: empty fields are filled, and a different value the user already
typed is only replaced after they confirm. Name and brand from the barcode database win over a guess from packaging
text, but never over something the user typed.

- Reading a barcode out of the _date photo_ is a bonus only: `expo-camera` reads just QR codes from still images on iOS,
  and on Android the barcode must fill most of the picture. The live preview is the dependable path; otherwise type
  the barcode.
- Dates: `DD/MM/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`, `YYYY-MM-DD`, `MM/YYYY`, `MM/YY`, `22 NOV 2026`, `NOV 2026`, with
  EXP / EXPIRY / BB / BEST BEFORE / USE BY and MFG / MFD / MANUFACTURED / PKD labels; batch via LOT / BATCH / B.NO.
  `|` and `\` are accepted for a slash because OCR engines return them (seen on a real run), but such dates are flagged.
- `05/06/2027` is read day-first and flagged; both readings are offered. Month/year dates run to the last day of the
  month for an expiry and start on the first day for a manufacturing date.
- **Guesses are always suggestions.** These are pre-filled with a "Needs verification" badge, a note saying how they
  were worked out, and "Use these details" stays disabled until the user taps "Looks right":
  - two unlabelled dates: the earlier-printed one is the manufacturing date and the later is the expiry (only when
    the first is the earlier date; with a single labelled date, one unlabelled date completes the pair);
  - an expiry worked out from a manufacturing date plus a printed shelf life ("best before 12 months from
    manufacture", "use within 2 years", "shelf life 6 months", 90 days...). Without a printed expiry only; for a
    month/year manufacturing date the earliest possible expiry is used;
  - an unlabelled letters+digits code as the batch number (never a barcode, FSSAI/PIN/phone number, weight or price);
  - a printed expiry is never overridden by any guess, and three or more unlabelled dates are never guessed from.
- **Brand / company:** a word next to a trademark mark (™ ® © ℠ (R) (TM) TM) is taken as the brand (a mark in the middle
  of a line names the one word before it; at the end of a line, the capitalised name before it). Next come "registered
  trademark of X" and, as a weaker fallback, the company on a "Marketed / Manufactured / Packed by" line (legal
  endings like Pvt. Ltd. are dropped). Logo lines are kept out of the product name. The barcode database's brand wins
  when there is one; every OCR brand is flagged "Needs verification". A logo drawn as a picture rather than text cannot
  be read at all.
- **Stops when there is nothing more to find:** the camera stops photographing as soon as the expiry date has been seen
  twice, or after 8 frames in a row (`idleFrames`) that found nothing new once something has been read. In the second
  case the review opens; with only a barcode known it pauses instead. An empty view keeps looking until the 40-frame
  limit.
- **Blurred or glary frames:** the camera cannot measure blur, so every frame is read and the readings are _voted_
  (`domain/expiryScan/accumulate.ts`). A reading seen in two frames is trusted; one-off garbage from a blurred frame is
  dropped once something has repeated. A heavily blurred pack that never gives a repeatable reading still needs a
  steadier hand, more light (the torch button) or the manual photo.
- Hands-free reading uses `takePictureAsync` every ~1.1 s (quality 0.5, no processing, silent where the OS allows),
  because `expo-camera` offers no live video frames. It stops after 40 frames (battery) with a "Keep reading" button,
  and gives up quietly after 3 camera failures or if text reading is unavailable. Tuning lives in
  `src/features/scan/autoScan.ts`.
- Migration 4 adds nullable `manufacturing_date` and `batch_number`; backup files are version 2 and version 1 files
  still import.
- **Needs a development/release build.** The OCR library is native code, so Expo Go cannot run this feature. Build with
  `npx expo run:android` / `npx expo run:ios` (or an EAS build). `app.json` also gains the `expo-image-picker` plugin.

### Product pictures

Open Food Facts returns `image_front_small_url` (fallback `image_url`); the lookup client keeps it only if it is an
`https://` URL. Migration 3 adds `products.image_url` (nullable text) and backfills it for existing products from
`barcode_cache.image_url` by barcode, with no network access. **Only the URL is stored, never image data.** The form
carries the URL from the scan to the saved product; editing, quantity changes and lifecycle changes preserve it. Scanning
a different barcode replaces it with that product's picture (or clears it); "add another batch" copies it. Backups
(JSON) include `imageUrl`; older backups import with no picture; non-https values are dropped. CSV export is unchanged.

`ProductImage` (`src/components/ProductImage.tsx`) wraps React Native's `Image`: a placeholder (category icon) is shown
when there is no URL, while loading, and if loading fails for any reason (offline, HTTP error, corrupt data, invalid
URL), so a missing picture never blocks the inventory and never shows another product's picture. Caching is the
platform image cache (Android disk/memory cache; `cache: 'force-cache'` on iOS), so there is no per-row lookup and no
repeat download while scrolling. No dependency or permission was added. Pictures are decorative in lists (the product
name is the label); the detail picture and its placeholder have localized labels (`products:detail.image*`).

### Reminders

`planReminders()` (pure) computes every reminder that should exist; `reconcileReminders()` makes the OS schedule match:
it cancels stale/changed ones and schedules missing ones, using stable identifiers
`em|<productId>|d<daysBefore>` / `em|<productId>|o<n>` plus a content fingerprint, so repeated runs change nothing. It
runs after every data/settings change, on app start and when the app returns to the foreground, serialized so overlapping
triggers cannot duplicate. Only the soonest 60 reminders are scheduled (iOS caps pending notifications at 64); opening
the app refills the window. Without permission nothing is scheduled and the app works normally.

### Navigation and the Back button

- **Do not hide a tab with `href: null`.** In this Expo Router version it becomes React Navigation's `hidden` tab,
  and navigating to a hidden tab redirects away (the Expired tile used to land back on Home). Screens reached from
  elsewhere, like `Expired` and `product/*`, are plain screens in the root stack (`src/app/expired.tsx`).
- The root layout exports `unstable_settings = { initialRouteName: '(tabs)' }`, so Home is always underneath: opening
  the app straight onto an inner screen (a link) and pressing Back goes Home instead of leaving the app.
- Back from another tab goes to Home. Back on Home shows "Press back again to exit" and leaves on a second press within
  two seconds (`useDoubleBackToExit`). Back in the scanner's review goes back to the camera; from the camera it closes.
- `android.predictiveBackGestureEnabled` is `false` (the Expo default): the predictive-back opt-in changes how Android
  13-15 delivers Back to the app, and it could not be tested on those versions. Re-enable only after testing on them.
- Home tiles open the lists they count: "Expiring in 7 days" is every active product expiring today or within the
  warning window ("Expires today" stays available as the narrower filter), and a tile's filter is applied even the
  first time the Inventory tab is opened.

## Platform notes and limitations

- **Android**: the app does not request the exact-alarm permission, so delivery can be delayed by Doze and battery
  optimisation, and some manufacturers restrict background delivery for rarely-used apps. Android 13+ shows a runtime
  permission prompt; if denied the app offers a shortcut to system settings. Scheduled reminders survive reboots
  (`RECEIVE_BOOT_COMPLETED`, added by `expo-notifications`).
- **iOS**: max 64 pending local notifications (handled by the 60 cap); Focus modes / Notification Summary can delay or
  silence them. Not built or tested here.
- Reminders are only created for future times; adding a product on its expiry day after the reminder time shows it on the
  Home/Expired screens but sends no notification.
- No sync between devices; use JSON export/import to move data. Export uses the system share sheet to save the file.
- Import is additive: existing products are never deleted, and same-id products are only replaced if you choose to.

## Release

- Identifiers: `app.expirymate.household` (Android package / iOS bundle id), version `1.0.0`, `versionCode` 1. Change
  these in `app.json` before publishing under your own account.
- **Local APK** (sideloading / testing): `npx expo prebuild --platform android`, then
  `cd android && ./gradlew assembleRelease`. Output: `android/app/build/outputs/apk/release/app-release.apk`. Expo's
  generated project signs release builds with the **debug keystore**, which is fine for testing but **not** acceptable
  for Google Play. This builds all four CPU architectures (about 98 MB).
- **Smaller APK (about 35 MB, recommended for phones)**: build only `arm64-v8a`, which covers virtually all modern
  Android phones and the arm64 emulator. No features are removed.

  ```bash
  cd android
  export ANDROID_HOME=~/Library/Android/sdk
  ./gradlew app:assembleRelease -x lint -x test -PreactNativeArchitectures=arm64-v8a
  ```

  It will not install on old 32-bit phones or x86 emulators; omit the flag for those.

- **Play Store**: create your own upload keystore (keep it out of git; `*.keystore` is ignored), or use EAS Build
  (`npx eas-cli build --platform android --profile production`, requires a free Expo account and `eas login`) and let EAS
  manage credentials. You also need a Google Play developer account (one-time fee) to publish.
- **iOS**: requires a Mac with Xcode and an Apple Developer account ($99/year) for device installs/TestFlight
  (`npx expo run:ios` for the simulator). No iOS build was produced in this project.
- The slow-network Gradle wrapper download may need `networkTimeout` raised in `android/gradle/wrapper/gradle-wrapper.properties`
  (the `android/` folder is generated and git-ignored).

## Verification status

See [docs/PROGRESS.md](docs/PROGRESS.md) for exactly what was and was not verified, with test counts.

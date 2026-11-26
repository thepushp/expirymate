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

## Expiry scanner (2026-11-17)

- Automated: `npm run check` (eslint + prettier + tsc + jest): **413 tests / 28 suites passed**. New coverage: parser
  (formats, labels, multiple dates, ambiguity, impossible dates, OCR digit/separator confusions, hostile input, and the
  exact lines ML Kit returned on the emulator), review logic (choices, confirmation gate, manual edits), OCR service
  (success, failure, missing native module, temp-photo deletion), the capture/review flow, form integration (fill,
  overwrite confirmation, barcode + scan together, validation, save-and-add-another), migration 4 from a v3 database,
  repository round trips, backup v1/v2 and CSV.
- Android (arm64 debug build, Pixel emulator, native ML Kit): `./gradlew :app:assembleDebug` succeeds with the OCR
  library and `expo-image-picker` linked. On the emulator: Add Product shows **Scan expiry details** next to the barcode
  scanner; the camera preview opens (virtual scene); a generated packaging photo chosen via the system photo picker was
  read on-device, giving name, expiry 22 Nov 2026 (high confidence), batch AB12345 and manufacturing 22 Aug 2026.
  ML Kit returned `22|08|2026` for the manufacturing date, which first dropped it silently; the parser now accepts
  `|`/`\` as a slash and flags such dates for verification (regression test added). Using the details filled the form
  and kept the category for the user to choose. Nothing was saved to the emulator's data.
- NOT verified: real phone cameras (autofocus, glare, curved packs, low light), iOS (no iOS build was made; the library
  needs iOS 15.5+ and `pod install`), Hindi UI on a device, dark theme, a full save from the scanned form on a device,
  the app's size increase, and OCR accuracy across real packaging. `expo-doctor` now reports
  `@react-native-ml-kit/text-recognition` as "untested on New Architecture" (it linked and ran on the emulator).

## One scanner for barcode and dates (2026-11-17)

- The separate "Scan barcode" and "Scan expiry details" buttons are replaced by **Scan product**. `ScannerModal` and
  `ScanDetailsModal` are merged into `ScanProductModal`. All old barcode behaviours were kept and re-tested: lookup
  found / not found / network and timeout errors with retry, cache and explicit refresh, manual barcode validation,
  ignoring non-retail codes and repeat detections, UPC-E expansion, duplicate-barcode prompt (open existing / add batch),
  consumed items not counting as stock, removing a barcode.
- Automated: `npm run check`: **430 tests / 28 suites passed**, no lint or type errors. New tests cover barcode + photo in
  one pass, barcode found in the photo, no photo search once a barcode was read live, a lookup finishing while the
  review is open (Use is held, name and brand fill in, typed values survive), unknown product keeping barcode and dates,
  removing the barcode in the review, "Scan again" keeping the barcode, and the duplicate prompt at the end.
- Android emulator (debug build, native ML Kit, real Open Food Facts lookup): the form shows a single **Scan product**
  button; typing 3017620422003 showed Nutella / Ferrero / 400 g with the product picture while the camera stayed live;
  a gallery photo of the packaging then gave the dates and batch; the review showed brand "Ferrero" from the barcode,
  the manufacturing date flagged for confirmation (OCR returned `22|08|2026`), and **Use these details** filled name,
  brand, category (Groceries), expiry, manufacturing date and batch, with the barcode row. Nothing was saved.
- NOT verified: a real barcode in front of a real camera (the emulator's virtual scene has none; live detection is
  covered only by the unit tests), barcode-from-photo (limited by `expo-camera`, see README), iOS, real phones, Hindi on a
  device.

## Hands-free scanner and smarter reading (2026-11-17)

- Added: automatic frame reading with multi-frame voting (no "Take photo" needed; button kept as a backup), live
  "Found so far" card, unlabelled two-date inference (first = manufacturing, second = expiry), expiry calculated from
  a printed shelf life, unlabelled code-like text as a batch guess, product name from packaging text voted across frames,
  and a barcode + calendar icon on the Scan product button. Every guess is flagged "Needs verification" with a note and
  needs "Looks right" before it can be used.
- Changed rule, on request: earlier the parser never inferred a date; it now suggests, never silently chooses.
- Automated: `npm run check`: **499 tests / 30 suites passed**. New: parser rules (order, shelf life, codes), accumulator
  (votes, blurred frames, cross-frame combining), hands-free flows (auto-review, live card, blurred outvoted, pause and
  resume, OCR unavailable, camera failures, no background reading after review/close, "Scan again" forgets old frames).
- Android emulator, **release build** (JavaScript bundled; the dev-server build kept serving a stale bundle, so it was not
  used): the Scan product button shows the barcode and calendar icons; opening the scanner shows the hands-free
  instruction; the repeating capture ran for the full 40 frames with the camera preview staying live, then paused with
  "Paused to save battery" and a "Keep reading" button; a gallery photo of the packaging still gave name, expiry (high
  confidence) and manufacturing date (needs verification) with the new parser. Nothing was saved.
- NOT verified: hands-free reading with real text in front of a real camera (the emulator's virtual scene has none),
  that every temporary frame is deleted on a device (cache not inspectable on a production build; covered by unit
  tests), preview flicker or slowness from repeated `takePictureAsync` on real phones, battery use, iOS.

## Idle stop and brand from trademark marks (2026-11-17)

- Fixed: hands-free reading used to keep photographing when the expiry date never became stable (a pack with no printed
  expiry, or only a barcode and batch). It now stops after `idleFrames` (8) frames with nothing new once something has
  been read, opening the review (or pausing with "Keep reading" if only a barcode is known).
- Added: brand from ™ ® © ℠ (R) (TM) TM marks, "registered trademark of", and a "marketed/manufactured by" company
  fallback; logo lines excluded from the product name; brand voted across frames; brand row in the live card.
- Automated: `npm run check`: **525 tests / 30 suites passed**.
- Android emulator, release build, real ML Kit on a generated image with an "AMUL®" logo, "Toned Milk", two unlabelled
  dates, `B2209A` and a "Marketed by" line: brand **AMUL** (needs verification), name **Toned Milk** (logo kept out),
  manufacturing 22 Aug 2026 and expiry 22 Aug 2027 (both "guessed from the order", must be confirmed), batch **B2209A**
  (needs verification). The "Marketed by" company was correctly ignored in favour of the trademark. Nothing was saved.
- NOT verified on a device: the idle stop with real camera frames (covered by tests), how ML Kit renders ® / ™ on real,
  curved or low-contrast logos, and logos that are pictures rather than text.

## Expired tile, tile filters and the Back button (2026-11-17)

- **Expired tile did nothing** (root cause): `Expired` was a tab hidden with `href: null`; in this Expo Router version
  that becomes a `hidden` tab and navigating to it redirects away (Expo's own source carries a TODO about the new
  redirect behaviour; the docs still describe the old one). Reproduced on a release build: tapping the tile, and a deep
  link to `/expired`, both ended on Home. Fixed by making Expired a normal root-stack screen.
- **Inventory ignored a tile's filter on the first visit** (root cause): the tab is created lazily with the filter
  already in its params, and the code only applied it when the params changed. Fixed; tested for every preset.
- **"Expiring in 7 days" showed fewer items than it counted** (root cause): the tile counts today + soon (7) but its
  filter matched only "soon" (5). "Expiring soon" now includes today; a test ties all four tiles' counts to their lists.
- **Back closing the app**: reproduced one concrete case, opening the app straight onto an inner screen by link, where
  Back left the app because nothing was underneath. Fixed with `initialRouteName: '(tabs)'`. Also added: confirm before
  leaving from Home, Back in the scanner review returns to the camera. NOT reproduced: Back closing the app from
  ordinary tab or stack screens, on Android 16 and 17 emulators (button keycode); an edge-swipe test was inconclusive.
  `predictiveBackGestureEnabled` was switched off as a precaution for Android 13-15, which could not be tested.
- Automated: `npm run check`: **543 tests / 31 suites passed**.
- Android emulator (release build, Android 17): Expired tile opens the Expired list (2 items) with a back arrow and Back
  returns to Home; the 7-day tile opens exactly 7 products on the first visit; a link cold start onto the Add form then
  Back ends on Home; Back on Home shows "Press back again to exit" and a second press leaves.

## Smart Defaults from purchase history (2026-11-26)

- **What**: typing 2+ letters of a product name in the Add form lists products tracked before (all statuses). Picking one
  fills category, brand, quantity + unit, low-stock threshold, storage location and reminders; never expiry, purchase or
  manufacturing date, batch or notes. A last row, "Use "<typed>" as a new product", dismisses the list.
- **Learning rule** (deterministic): per product (brand + name, case/spacing/accents ignored), look at the last 5 batches;
  the most frequent value wins, ties go to the most recent. Quantity+unit and reminder toggle+days are chosen as pairs. A
  missing value never overrides an earlier one; one odd batch cannot override a habit.
- **Never overwrites typed values**: a different typed value triggers the keep/replace prompt. Values a suggestion filled
  and nobody edited count as empty, so switching from suggestion A to B never prompts about A's values.
- **Scanning**: a scanned barcode of a known product fills empty fields only (and an empty name); an OCR/name-only scan just
  shows suggestions. The scanner's existing "You already have this product" prompt is unchanged.
- **Database changes: none** (no table, index, migration or backup-format change). Profiles are built in memory from the
  products the app already loads. Deviation from the brief's "SQLite queries and indexes": token-prefix matching cannot use
  `idx_products_name`, and the data is already in memory.
- **Files**: `src/domain/smartDefaults.ts` (new), `src/features/products/SuggestionList.tsx` (new),
  `src/features/products/ProductForm.tsx`, `src/i18n/locales/{en,hi}/products.json`; tests in
  `src/domain/__tests__/smartDefaults.test.ts` and `src/features/products/__tests__/smartDefaultsForm.test.tsx`.
- **Review fixes**: raw `fields.*` keys showed in the caption and prompt (key names did not match); the low-stock field is
  now shown whenever it has a value, so "Save and add another" cannot leave a hidden validation error.
- **Follow-up fixes** (from the review's minors): scanning after picking a suggestion now replaces the picked values
  (brand, category, quantity, storage…) instead of treating them as typed; a recognised barcode no longer reopens the
  suggestion list or shows "Barcode saved" next to "Recognised from your earlier…", and clears the errors of the fields it
  filled; "Use as a new product" lasts only until the name is cleared; the list is announced once to screen readers (all
  platforms) and each row has a hint; tests added for Hindi, deleted products and the "add another batch" entry.
- Automated: `npm run check`: **603 tests / 33 suites passed** (lint, Prettier, `tsc`, Jest). One unrelated timing test
  (`autoScanFlow`, "stops after repeated camera failures") failed once under load and passed on re-run, 3 of 3 alone.
- NOT verified on a device or emulator, or with a real screen reader. Known limitation: suggestions match word prefixes
  only (no typo tolerance).

## Duplicate detection on Save (2026-11-26)

- **Audit**: duplicates were only detected by the scanner (same barcode among active products: Cancel / Open existing /
  Add another batch). Name-only and manually added products had no check; no unique constraints exist in SQLite.
- **Gap fixed**: Save (and "Save and add another batch") in Add mode now asks before adding a product whose brand + name
  (case, spacing, accents, punctuation ignored) and expiry date match an **active** product, unless both have different
  batch numbers or different barcodes. Prompt: Cancel / Open existing / Add anyway. A different expiry date is a new batch
  and never prompts; different brands and similar names never match. Nothing is merged, deleted or overwritten.
- **Files**: `src/domain/duplicates.ts` (new), `src/domain/smartDefaults.ts` (exports `productKey`),
  `src/features/products/ProductForm.tsx`, `src/i18n/locales/{en,hi}/products.json`; tests in
  `src/domain/__tests__/duplicates.test.ts` and `src/features/products/__tests__/duplicateOnSave.test.tsx`.
- **Database changes: none.** Scanner prompt unchanged.
- Automated: `npm run check`: 628 tests in 35 suites. Not verified on a device.

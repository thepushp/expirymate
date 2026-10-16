# ExpiryMate — requirements, assumptions, plan

## Scope

Offline-first Expo/React Native app (Android first, iOS-compatible) to track expiry dates of household
products and remind users with local notifications. No accounts, no backend, no paid services.

## Assumptions / decisions

- Expo SDK 58, Expo Router (file routes in `src/app`), JS `Tabs` (themeable, testable).
- Dates are calendar dates stored as `YYYY-MM-DD` strings (no timezone). "Today" comes from the device's
  local calendar; day arithmetic uses UTC day numbers so DST can never shift a result.
- Every product row is one **batch** (one package/purchase with its own expiry). Batches are never merged.
- Categories are stored as text keys validated against one list in code, so adding a category needs no migration.
- All state lives in SQLite (including settings in a key/value table). Screens read from an in-memory
  snapshot reloaded after every write (household-sized data: hundreds–low thousands of rows).
- Every mutation ends with a full, idempotent **reconcile** of OS-scheduled notifications against the DB.
  Reminders use stable identifiers (`em|<productId>|<kind>|<n>`) plus a content fingerprint.
- Only the soonest 60 reminders are scheduled (iOS allows 64 pending). Reconcile on launch/foreground refills.
- Overdue repeats are opt-in, default off, max 2 repeats, 3 days apart.
- Import is additive: matching ids are skipped unless the user explicitly chooses to replace them. Nothing is deleted.
- Expiry dates are user-entered estimates; the app never states a product is safe to consume.

## Layers

`domain/` pure TS (dates, status, validation, lifecycle, reminders, import/export) →
`database/` (Db interface, migrations, repositories) → `services/` (notification scheduler + adapter, file IO) →
`features/*` + `components/` (UI) → `app/` (routes).

## Schema (migration 1)

`products(id PK, name, category, brand, expiry_date, purchase_date, quantity, unit, low_stock_threshold,
storage_location, notes, reminders_enabled, reminder_offsets JSON, status CHECK(active|consumed|discarded),
status_changed_at, created_at, updated_at)`; indexes on `expiry_date`, `status`, `(status, expiry_date)`, `name`.
`settings(key PK, value JSON)`.

## Acceptance criteria

See README "Feature checklist"; each is covered by unit, integration or UI tests listed in docs/PROGRESS.md.

## Platform limits (honest)

- Android: no exact-alarm permission requested → delivery may be delayed (Doze/battery optimisation). Some OEMs kill
  background delivery. Android 13+ needs the runtime notification permission.
- iOS: max 64 pending local notifications; delivery time is reliable but Focus modes can silence them.
- Notifications fire only for dates still in the future when reconciled; the app must be opened occasionally to refill
  the 60-slot window if a user has more than 60 pending reminders.

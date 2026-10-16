# Enhancement plan: barcode scanning + Hindi/English

Baseline (before changes): `npm run check` = lint + tsc + 14 suites / 117 tests, all passing. Expo SDK 58, RN 0.88,
Expo Router, expo-sqlite (migration 1), React Context state (`AppProvider`), injectable services for tests.

## Design decisions

- **One row = one batch** already, so multiple packages of one barcode need no new inventory model. Schema change:
  migration 2 adds nullable `products.barcode` (+ index) and a separate `barcode_cache` table (product metadata only).
- **Scanner is a Modal inside the Add Product form** (not a separate route) so unsaved form values are never lost, and
  results flow into the _existing_ form/validation/`AppProvider.addProduct` path.
- **Lookup**: Open Food Facts API v3 (`/api/v3/product/{code}?fields=...`), custom User-Agent, 8 s timeout, one retry for
  transient errors only, in-flight de-duplication, cache-first (30 day freshness, stale cache used when offline).
- **Package size is shown, never copied into Quantity** (Quantity = how many units the household has).
- **No expiry date is ever inferred from a barcode.**
- **i18n**: i18next + react-i18next, namespaces per area, English + Hindi (`hi`), language stored in the settings table
  (`null` = follow device, explicit choice overrides). Domain code returns message keys + params, never display text;
  UI and the reminder planner translate. Dates are formatted with locale month names from the dictionaries (no
  device-ICU dependence), stored dates stay `YYYY-MM-DD`.
- Language changes alter reminder text, which changes the reminder fingerprint, so the existing reconcile reschedules.

## Phases

1. Baseline + inspection (done) 2. Barcode domain/service/DB/tests 3. i18n foundation 4. Scanner UI + full localization
2. Regression/integration 6. Device verification + docs

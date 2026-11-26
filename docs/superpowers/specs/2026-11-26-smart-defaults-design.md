# Smart Defaults from purchase history — design

Status: approved by the user on 2026-11-26 (short design, small change).

## Intent

Adding a product the user has bought before should take a few letters, one tap on a suggestion, a new expiry date and
Save. Everything is learned from products already in the database; fully offline.

## Goals

- Suggestions while typing the name in the Add form (not in Edit).
- Selecting one fills brand, category, quantity + unit, storage location, reminders (toggle + offsets) and low-stock
  threshold. Never expiry, purchase, manufacturing date or batch.
- Deterministic, explainable learning that one unusual entry cannot override.
- Barcode and OCR scans reuse the same defaults without overwriting user input.

## Non-goals / anti-goals

- No new screen, table, migration, backup-format change, backend or AI.
- No shelf-life/expiry prediction, no undo, no duplicate product records.
- Never overwrite a value the user typed without confirmation.

## Approaches considered

1. **In-memory index built from `app.products` (chosen).** Products are already loaded; grouping once per change and
   filtering a short list per keystroke is instant and needs no schema change. Deviates from the brief's "SQLite
   queries and indexes" because token-prefix matching ("milk" → "Amul Milk") cannot use `idx_products_name` anyway.
2. SQL query per keystroke: scans the table for non-prefix matches and needs grouping SQL; slower and more code.
3. A separate learned-defaults table kept in sync on save/edit/delete/import: needs a migration, backup changes and a
   rebuild for existing history; risks drift. Rejected.

## Design

- New pure module `src/domain/smartDefaults.ts`:
  - `normalize(s)`: lowercase, strip diacritics/punctuation, collapse spaces.
  - Profile key = normalized "brand + name" (brand prepended only if the name doesn't already contain it), so
    "Amul Milk"/"Amul" and "Milk"/"Amul" merge while "Mother Dairy Milk" stays separate. All statuses count.
  - `buildProfiles(products)` → profiles `{ key, label, brand, category, storage, quantity+unit, lowStock, reminders,
barcode?, imageUrl?, batchCount, lastUsed }`.
  - Learning: per field take the last 5 batches that have a value; most frequent wins; ties → most recent. Quantity
    with unit and reminder toggle with offsets are chosen as pairs. Low-stock only when a quantity is chosen. Barcode and
    picture copied only if all batches share one barcode.
  - `searchProfiles(profiles, query, limit)`: every query word must prefix a word of brand+name; rank exact > starts-with
    > word-prefix, then batch count, then recency. Query shorter than 2 characters returns nothing.
  - `planApply(draft, profile)` → fields to fill (draft empty) vs conflicts (draft non-empty and different).
- `ProductForm` (add mode only): `useMemo` profiles from `app.products`; a suggestion list under the name field with a
  last row "Use "<typed>" as a new product" that dismisses it. Selecting fills empty fields, asks keep/replace for
  conflicts (same prompt pattern as `applyScanResult`), expands "More details" if it filled hidden fields, and shows a
  caption naming what was filled.
- Scanning: a scan whose barcode matches a profile fills empty fields only (no prompt, caption says so). A name-only
  match (OCR) shows suggestions but applies nothing.
- i18n strings added to `en` and `hi` `products.json`.

## Tests (written first)

Domain: first-time entry (no suggestions), repeated entry, same product with different brands, case/spacing,
multiple batches, different storage/quantities/units (mode + tie → recent, outlier ignored), consumed/discarded history,
barcode consistency. Form: select fills fields and leaves dates empty, manual-value conflict prompt (keep/replace),
"new product" row, edit mode shows nothing, barcode scan applies defaults without overwriting typed values.

## Left to the builder

Exact UI styling, list limit (about 5), thresholds for the minimum query length, wording of strings.

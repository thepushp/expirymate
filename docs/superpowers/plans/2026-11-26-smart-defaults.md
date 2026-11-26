# Smart Defaults Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Typing a product name in the Add form suggests previously tracked products; picking one fills its learned defaults but never its dates.

**Architecture:** A pure domain module groups the already-loaded `app.products` (all statuses) into "profiles", learns per-field defaults (mode of the last 5 batches, ties to most recent), searches them, and plans which draft fields to fill vs. ask about. `ProductForm` renders a small suggestion list and reuses the keep/replace prompt pattern of `applyScanResult`. No SQL, table, migration or backup change.

**Tech Stack:** Expo SDK 58 / React Native 0.88, expo-router, i18next, jest-expo + @testing-library/react-native, real in-memory SQLite in tests (`renderApp`).

**Spec:** `docs/superpowers/specs/2026-11-26-smart-defaults-design.md`

## Global Constraints

- Offline only; no new dependency, no new table, **no migration**, no change to `docs/` backup format (`importExport.ts`).
- Never fill or copy: `expiryDate`, `purchaseDate`, `manufacturingDate`, `batchNumber`, `notes`.
- Never overwrite a value the user typed without a keep/replace prompt. Values filled by a suggestion and not touched since count as "not typed".
- Suggestions only in Add mode (`!editing`), never in Edit.
- All user-visible strings via i18n in **both** `src/i18n/locales/en/products.json` and `hi/products.json` (a parity test exists: `src/i18n/__tests__/translations.test.ts`).
- Imports use the `@/` alias. Prettier/ESLint rules of the repo apply (`npm run check`).
- Do not commit unless the user asks.
- Expo docs: AGENTS.md says to check versioned docs before touching Expo APIs; this plan uses no new Expo API.

## Review Focus

- Query with extra spaces / capitals / punctuation (`"  amul   MILK! "`) still finds "Amul Milk" (Task 1).
- Hindi names: diacritic stripping must not strip Devanagari vowel signs; `"दूध"` finds `"दूध पैकेट"` (Task 1).
- "Milk" and "Milk Chocolate" (or two brands) never merge into one profile (Task 1).
- Picking suggestion A then suggestion B must not prompt "replace what you entered?" for values A filled (Task 3).
- A consumed/discarded batch still teaches defaults (Task 1 + Task 3); a deleted product stops teaching because profiles are rebuilt from live products.

---

### Task 1: Learning, profiles, search (domain)

**Files:**

- Create: `src/domain/smartDefaults.ts`
- Test: `src/domain/__tests__/smartDefaults.test.ts`

**Interfaces:**

- Consumes: `Product` from `@/domain/types`, `makeProduct` from `@/test-utils/fixtures`.
- Produces (exact):

```ts
export interface DefaultsProfile {
  key: string; // normalized effective name; identity of the "known product"
  label: string; // display name, e.g. "Amul Milk" (brand prepended only if the name lacks it)
  name: string; // name of the most recent batch (what selecting writes into the Name field)
  brand: string | null;
  category: string;
  storageLocation: string | null;
  quantity: number | null;
  unit: string | null;
  lowStockThreshold: number | null; // null whenever quantity is null
  remindersEnabled: boolean;
  reminderOffsets: number[];
  barcodes: string[]; // distinct barcodes over all batches
  barcode: string | null; // the barcode only if barcodes.length === 1
  imageUrl: string | null; // imageUrl of the most recent batch with that single barcode; null otherwise
  batchCount: number;
  lastUsed: string; // max createdAt
}
export const SUGGESTION_WINDOW = 5;
export const MIN_QUERY_LENGTH = 2;
export function normalizeText(s: string): string;
export function buildProfiles(products: readonly Product[]): DefaultsProfile[];
export function searchProfiles(
  profiles: readonly DefaultsProfile[],
  query: string,
  limit?: number,
): DefaultsProfile[]; // limit default 5
export function findProfileByBarcode(
  profiles: readonly DefaultsProfile[],
  barcode: string,
): DefaultsProfile | null;
```

- [ ] **Step 1: Write the failing tests** in `smartDefaults.test.ts` (use `makeProduct` with explicit `createdAt` so recency is deterministic). Test names and key assertions:
  - `normalizeText`: `"  Amul   MILK! "` → `"amul milk"`; `"Café"` → `"cafe"`; `"दूध"` stays `"दूध"` (Devanagari vowel signs kept).
  - `first-time user: buildProfiles([]) is []` and `searchProfiles([], 'milk')` is `[]`.
  - `groups batches of the same product case/space-insensitively`: "Amul Milk", "amul milk", brand `null` → one profile, `batchCount` 2.
  - `merges "Milk"+brand Amul with "Amul Milk"` into one profile whose `label` is `"Amul Milk"`.
  - `keeps different brands and different products apart`: "Amul Milk", "Mother Dairy Milk", "Milk Chocolate" → 3 profiles; `searchProfiles(p,'milk')` returns all three; `searchProfiles(p,'amul')` returns only Amul Milk.
  - `counts consumed and discarded batches` (`status: 'consumed'`) toward `batchCount`/defaults.
  - Learning: `uses the most frequent value of the last 5 batches` (storage: 4×Refrigerator then 1 newest Pantry → Refrigerator); `ties go to the most recent` (2×Pantry older, 2×Refrigerator newer → Refrigerator); `one outlier does not override`; `a batch older than the window is ignored` (6th-oldest differing value has no effect); `null values never override` (newest batch has `storageLocation: null` → older value still chosen).
  - `quantity and unit are chosen as a pair` (2×{500,'ml'}, 1×{1,'l'} → 500/'ml', never 500/'l'); `lowStockThreshold is null when quantity is null`; reminders chosen as a pair (`remindersEnabled:false, offsets:[]` majority wins, offsets compared as lists).
  - Barcode: one shared barcode → `barcode` set and `imageUrl` from newest batch; two different barcodes → `barcode: null`, `barcodes` length 2; `findProfileByBarcode` finds the profile via either barcode and returns the one with the latest `lastUsed` if several match; unknown → `null`.
  - Search: `"  amul   MILK! "` finds Amul Milk; `"mil"` (word prefix) finds it; `"m"` (shorter than `MIN_QUERY_LENGTH`) returns `[]`; `"ilk"` (not a word prefix) returns `[]`; `"दूध"` finds `"दूध पैकेट"`; query `"a(b%"` returns `[]` without throwing; ranking: exact label first, then label-starts-with, then word-prefix, then higher `batchCount`, then newer `lastUsed`, then label; `limit` respected.

- [ ] **Step 2: Run** `npx jest src/domain/__tests__/smartDefaults.test.ts` → FAIL (module missing).

- [ ] **Step 3: Implement** `src/domain/smartDefaults.ts` with the signatures above.
  - `normalizeText`: NFD, remove only U+0300–U+036F, NFC, lowercase, replace everything that is not `\p{L}`/`\p{M}`/`\p{N}` with a space (use the `u` flag), collapse spaces, trim. Do not use `\p{M}` stripping (it would damage Devanagari).
  - Effective name = `brand + ' ' + name` unless `${normalize(name)}` already contains `${normalize(brand)}`; `key = normalizeText(effectiveName)`; `label` built from the most recent batch's raw brand/name.
  - Batches per profile are sorted by `createdAt` desc then `id` desc; the window is the first `SUGGESTION_WINDOW`. `chooseMode(values, keyOf)` = most frequent by `keyOf`, ties resolved to the value seen first (most recent). Fields are chosen over window batches where the value is non-null (and for quantity/unit: quantity non-null; for reminders: always present, offsets compared via `JSON.stringify`). `category` and `brand` likewise.
  - Search: tokenize `normalizeText(label)`; every query token must be a prefix of some label token. Return `[]` when `normalizeText(query).length < MIN_QUERY_LENGTH`. Sort per the ranking above.

- [ ] **Step 4: Run** the same command → PASS.

---

### Task 2: Apply planning (domain)

**Files:**

- Modify: `src/domain/smartDefaults.ts`
- Test: `src/domain/__tests__/smartDefaults.test.ts` (new `describe('planApply')`)

**Interfaces:**

- Consumes: `DefaultsProfile` (Task 1), `ProductDraft` from `@/domain/validation`.
- Produces (exact):

```ts
export type DefaultField =
  'brand' | 'category' | 'quantity' | 'storageLocation' | 'lowStockThreshold' | 'reminders';
export interface ApplyPlan {
  fill: DefaultField[];
  conflicts: DefaultField[];
}
export interface ApplyOptions {
  defaultReminderOffsets: number[]; // settings default; draft reminders equal to these (and enabled) count as untouched
  untouched?: ReadonlySet<DefaultField>; // fields previously filled by a suggestion and not edited since
}
export function planApply(
  draft: ProductDraft,
  profile: DefaultsProfile,
  opts: ApplyOptions,
): ApplyPlan;
export function valuesFor(field: DefaultField, profile: DefaultsProfile): Partial<ProductDraft>;
// quantity → { quantity: String(q), unit: unit ?? '' }; lowStockThreshold → String; reminders → { remindersEnabled, reminderOffsets }
```

- [ ] **Step 1: Write failing tests** (`planApply`):
  - `fills every empty field and never touches dates`: empty draft + full profile → `fill` equals all six fields, `conflicts` `[]`; `valuesFor` never returns `expiryDate/purchaseDate/manufacturingDate/batchNumber/notes` keys (assert over all fields).
  - `skips fields the profile does not know` (profile `brand: null` → `brand` in neither list; `lowStockThreshold` absent when null).
  - `typed value that differs is a conflict; identical typed value is neither` (draft.brand `'Nestle'` vs profile `'Amul'` → conflict; same value → neither list).
  - `quantity counts as typed if quantity or unit is non-empty`.
  - `reminders: draft equal to settings default is fill; changed offsets/toggle is conflict; equal to profile is neither`.
  - `untouched fields are treated as empty` (draft.brand `'Amul'` with `untouched={'brand'}` and profile brand `'Nestle'` → `fill`, not conflict).

- [ ] **Step 2: Run** `npx jest src/domain/__tests__/smartDefaults.test.ts -t planApply` → FAIL.

- [ ] **Step 3: Implement** `planApply` and `valuesFor` per the interfaces. Decimal numbers print with `String(n)` (matches how `draftFrom` writes quantities). Compare strings trimmed.

- [ ] **Step 4: Run** the full file → PASS.

---

### Task 3: Suggestions in the Add form

**Files:**

- Create: `src/features/products/SuggestionList.tsx`
- Modify: `src/features/products/ProductForm.tsx`, `src/i18n/locales/en/products.json`, `src/i18n/locales/hi/products.json`
- Test: `src/features/products/__tests__/smartDefaultsForm.test.tsx`

**Interfaces:**

- Consumes: Task 1–2 exports; `displayStorage(i18n, place)` from `@/i18n/labels`; `makeProduct`; `renderApp`; `mockRouter`/`pickerControl` helpers (see `ProductForm.test.tsx` for `pickExpiry`).
- Produces: `SuggestionList` props `{ suggestions: DefaultsProfile[]; query: string; onPick(p: DefaultsProfile): void; onNewProduct(): void }`. Rows: `testID="suggestion-<key>"` showing `label · <category label> · <storage>` (storage omitted when null) with `accessibilityRole="button"`; last row `testID="suggestion-new"` text `Use "<query>" as a new product`. Renders nothing when `suggestions` is empty.
- New i18n keys under `form.suggest` (en wording; write natural Hindi): `newProduct` = `Use "{{name}}" as a new product`; `filled` = `Filled in from your earlier "{{name}}": {{fields}}. Add the new dates.`; `filledByBarcode` = `Recognised from your earlier "{{name}}": {{fields}}.`; `overwrite.title` = `Replace what you entered?`; `overwrite.message` = `Your earlier "{{name}}" used different values for: {{fields}}.`; `overwrite.keep` = `Keep mine`; `overwrite.replace` = `Use earlier`. Field names reuse `form.brand`, `form.category`, `form.quantity`, `form.storage`, `form.lowStock`, `form.remind`.

State in `ProductForm` (add mode only; skip all of it when `editing`):

- `profiles = useMemo(() => (editing ? [] : buildProfiles(app.products)), [editing, app.products])`.
- `suggestState: 'open' | 'picked' | 'dismissed'` (initial `'open'`). Name `onChangeText` sets `'open'` unless `'dismissed'`. `suggestions = suggestState === 'open' ? searchProfiles(profiles, draft.name) : []`.
- `autoFilled: Set<DefaultField>` (state). `set(key, …)` removes the `DefaultField` that `key` belongs to (`quantity|unit→quantity`, `remindersEnabled|reminderOffsets→reminders`, others identity).
- `pickSuggestion(p)`: set `name = p.name`, `suggestState='picked'`; `plan = planApply({...draft, name: p.name}, p, { defaultReminderOffsets: app.settings.defaultReminderOffsets, untouched: autoFilled })`; if `p.barcode` and `draft.barcode === ''` also set `barcode`/`imageUrl ?? ''`. Fill `plan.fill` immediately; if `plan.conflicts` non-empty show `Alert.alert` (title/message above, `cancelable:false`, `Keep mine` → nothing, `Use earlier` → also apply conflicts). Add applied fields to `autoFilled`, clear their errors, set `suggestMessage` (testID `suggest-message`, caption styled like `scan-message`). `forceOpen` of the "More details" collapsible also true when `suggestMessage !== null && !startedWithOptional`.
- Render `SuggestionList` directly under the Name `TextField`; `onNewProduct` sets `suggestState='dismissed'`.

- [ ] **Step 1: Write failing tests** (`smartDefaultsForm.test.tsx`, history seeded via `renderApp(<ProductForm />, { products: [...] })`; type with `fireEvent.changeText(screen.getByLabelText('Product name, required'), 'milk')`):
  - `first-time product: no suggestions appear` for unknown text.
  - `typing shows matching known products, case-insensitively`: seeded Amul Milk / Mother Dairy Milk (brand each) → `suggestion-…` rows for both on `'MILK'`; none for `'zzz'`.
  - `selecting fills defaults but not dates`: seeded Amul Milk batch with quantity 2, unit `'l'`, storage `'Refrigerator'`, category `'food'`, reminders `[5]` → after press: name field shows `Amul Milk`, brand/quantity/unit/storage fields have the values (More details open), category chip selected, `expiry-date-field` still empty; choose expiry shortcut `expiry-shortcut-month`, save → saved row has `expiryDate: '2026-11-16'`, `purchaseDate: '2026-10-16'` (today, not the old one), `manufacturingDate: null`, `batchNumber: null`, `quantity: 2`, `unit: 'l'`, `storageLocation: 'Refrigerator'`, `reminderOffsets: [5]`; the old product row is unchanged and `listAll()` length is old+1 (history preserved, no duplicate).
  - `a typed value is kept or replaced only after confirmation`: type brand `'Nestle'` first (open More details), then pick Amul Milk; spy `Alert.alert`; assert prompt was shown naming Brand; invoking the `Keep mine` button leaves `Nestle`, `Use earlier` sets `Amul`. Empty fields were filled either way.
  - `switching suggestions does not prompt about values the previous suggestion filled`: pick Amul Milk, retype `'mother'`, pick Mother Dairy Milk → `Alert.alert` not called; fields now show Mother Dairy's values.
  - `"use as a new product" hides the list and fills nothing`.
  - `same product with different quantities/units/storage learns the most common` (seed 3 batches 2×{1,'l','Refrigerator'}, 1×{500,'ml','Pantry'}) → selected fields show 1 / l / Refrigerator.
  - `no suggestions in Edit mode` (params `{ id }`).
  - `a consumed product still suggests` (seed with `status: 'consumed'`); with no products at all nothing is suggested. (Profiles are rebuilt from the live `app.products`, so a deleted product stops teaching by construction.)

- [ ] **Step 2: Run** `npx jest src/features/products/__tests__/smartDefaultsForm.test.tsx` → FAIL.

- [ ] **Step 3: Implement** `SuggestionList`, i18n keys (en + hi) and the `ProductForm` changes above; reuse `Card`/`AppText`/`Chip` styling from `src/components`, keep the list compact (max 5 rows + the "new product" row), keyboard taps must work (`keyboardShouldPersistTaps` already handled by `Screen`; verify).

- [ ] **Step 4: Run** the new test file plus `npx jest src/features/products src/i18n` → all PASS (existing form tests unaffected).

---

### Task 4: Barcode and OCR scan integration

**Files:**

- Modify: `src/features/products/ProductForm.tsx` (inside `applyScanResult`'s `merge`), `src/i18n/locales/{en,hi}/products.json` (reuse `form.suggest.filledByBarcode`)
- Test: `src/features/products/__tests__/smartDefaultsForm.test.tsx` (new `describe('scanning')`)

**Interfaces:**

- Consumes: `findProfileByBarcode`, `planApply`, `valuesFor`, `autoFilled` state from Task 3; `scanIntoForm`-style helpers from `scanDetailsIntegration.test.tsx` (`cameraControl`, `ocrControl`, `createFakeProvider`; see that file for barcode-scan setup).
- Produces: no new exports.

Behaviour: in `merge`, after the scan values are applied, if `barcode` matches a profile, apply only `plan.fill` fields (treat conflicts as "keep what is there", no prompt) using the already-updated draft; add them to `autoFilled`; append the `filledByBarcode` sentence to `scanMessage`. A name-only (OCR) scan applies nothing, but if `suggestState === 'picked'` reset it to `'open'` so suggestions show for the scanned name.

- [ ] **Step 1: Write failing tests**:
  - `a scanned barcode of a known product fills the empty defaults` (seed a product with that barcode, quantity 2 'l', storage 'Pantry'; scan the barcode via the camera fake) → quantity/unit/storage filled, expiry empty, message mentions the earlier product.
  - `scan never overwrites what the user already typed`: type storage `'Freezer'` (and brand) first → after scan, storage still `Freezer`, no extra prompt for those fields beyond the existing scan overwrite prompt.
  - `an OCR scan with a known name shows suggestions but applies nothing`: seed "Toned Milk" with quantity; run `scanIntoForm()` (name "Toned Milk") → `suggestion-…` row visible, quantity field still empty.
  - `an unknown barcode behaves exactly as before` (existing scan tests still pass).

- [ ] **Step 2: Run** the new `describe` → FAIL.

- [ ] **Step 3: Implement** per the behaviour above (the `setDraft` updater must stay pure: compute the plan from the updater's `d`; update `autoFilled` outside the updater from the same computation, e.g. compute plan once from the current `draft` plus the scan's changes).

- [ ] **Step 4: Run** `npx jest src/features` → PASS.

---

### Task 5: Full verification and notes

**Files:**

- Modify: `docs/PROGRESS.md` (append a "Smart Defaults (2026-11-26)" section: what shipped, files, **database changes: none**, test count, limitations)

- [ ] **Step 1:** Run `npm run check` (eslint + prettier + `tsc --noEmit` + jest). Expected: exit 0, all suites pass. Fix lint/format with `npm run format` if needed.
- [ ] **Step 2:** Run `npx expo-doctor` only if dependencies changed (they should not have). Expected: nothing to do.
- [ ] **Step 3:** If an emulator/device is available, manually verify once: seed two batches, add a third by selecting a suggestion, confirm dates empty. If not available, say so in PROGRESS.md as "not verified on a device".
- [ ] **Step 4:** Write the PROGRESS.md section, including limitations: matches word prefixes only (no typo tolerance), learning window of 5, one profile per brand+name, no undo, suggestions require 2+ characters, products whose name text differs materially ("Toned Milk" vs "Milk") are separate profiles.

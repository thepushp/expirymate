# Duplicate Detection on Save Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (the user chose inline execution earlier). Steps use checkbox syntax.

**Goal:** Prompt before saving a product that matches an active product by brand+name and expiry date.

**Architecture:** A pure `findDuplicate` in `src/domain/duplicates.ts` built on a new exported `productKey` from `smartDefaults.ts`; `ProductForm.submit` calls it in Add mode and shows an `Alert`.

**Tech Stack:** TypeScript, React Native, i18next, Jest + RNTL (real SQLite via `renderApp`).

**Spec:** `docs/superpowers/specs/2026-11-26-duplicate-detection-design.md`

## Global Constraints

- No schema, migration, import/export or scanner-prompt change. Add mode only. Never delete/merge/overwrite.
- Strings in `src/i18n/locales/{en,hi}/products.json` under `form.duplicate` (parity test exists).
- Do not commit unless asked. `npm run check` must pass.

## Review Focus

- Same name, different expiry → no prompt (new batch). Different brands / "Milk" vs "Milk Chocolate" → no prompt.
- Consumed/discarded product with same name+expiry → no prompt (only active counts).
- Different batch numbers or different barcodes → no prompt; one side missing a batch/barcode → still a match.
- Rapid double tap on Save while the prompt is open must not show a second prompt or save twice.

### Task 1: Domain rule

**Files:** Create `src/domain/duplicates.ts`, `src/domain/__tests__/duplicates.test.ts`; modify `src/domain/smartDefaults.ts` (export `productKey(name: string, brand: string | null): string` = `normalizeText(effectiveName(name, brand))`, used by `buildProfiles`).

**Interfaces:** Produces `findDuplicate(products: readonly Product[], candidate: Pick<ProductInput, 'name'|'brand'|'expiryDate'|'batchNumber'|'barcode'>): Product | null` (earliest `createdAt` match).

- [ ] Write failing tests (`makeProduct` fixtures): same name+expiry matches; `"  MILK "` vs `"Milk"` matches; different expiry → null; brand Amul vs Mother Dairy same name → null; "Milk" vs "Milk Chocolate" → null; `status:'consumed'`/`'discarded'` → null; both batch numbers differ → null, one missing → match, equal ignoring case → match; both barcodes differ → null, one missing → match; brand folded (`"Milk"/Amul` matches `"Amul Milk"`); returns the earliest of several matches.
- [ ] Run `npx jest src/domain/__tests__/duplicates.test.ts` → FAIL. Implement. → PASS.

### Task 2: Prompt on Save

**Files:** Modify `src/features/products/ProductForm.tsx` (split `submit` into validation + duplicate check + `save(value, another)`; guard `submitting.current` while the prompt is open), `products.json` (en/hi: `form.duplicate.{title,message,cancel,open,addAnyway}`); test `src/features/products/__tests__/duplicateOnSave.test.tsx`.

- [ ] Write failing form tests: existing active "Milk" expiring 2026-11-16 + type "milk", category, shortcut month (2026-11-16) + Save → `Alert` title "Looks like you already added this", message contains `"Milk"` and `16 Nov 2026`, nothing saved yet (`listAll` length 1), `router.back` not called; **Add anyway** → 2 rows, original untouched, router back; **Cancel** → still 1 row, form still shown, a second Save shows the prompt again; **Open existing** → `mockRouter.push` with `{ pathname: '/product/[id]', params: { id } }`, nothing saved; different expiry → no Alert, saved; different brand → no Alert; consumed twin → no Alert; Edit mode → never prompts; "Save and add another batch" prompts the same way and **Add anyway** keeps the form usable; double press on Save while prompt open → `Alert.alert` called once.
- [ ] Run → FAIL. Implement. → PASS. Run `npm run check` → exit 0.
- [ ] Add a short "Duplicate detection" section to `docs/PROGRESS.md`.

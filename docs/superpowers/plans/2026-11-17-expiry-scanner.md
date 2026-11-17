# Smart Expiry Date Scanner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users photograph packaging, OCR it on-device, verify the extracted details, and fill the Add Product form.

**Architecture:** A pure-TS parser (`src/domain/expiryScan/`) turns OCR lines into per-field candidates with confidence. A thin OCR service wraps ML Kit behind an interface so tests inject a fake. A modal (capture → processing → review) returns a `ScanDetails` result to `ProductForm`, which merges it without overwriting typed values.

**Tech Stack:** Expo SDK 58, RN 0.88, `expo-camera`, `expo-image-picker` (new), `@react-native-ml-kit/text-recognition` (new), expo-sqlite, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-17-expiry-scanner-design.md`

## Global Constraints

- Use `npx expo install <pkg>` for dependencies; run `npm run check` (eslint + prettier + tsc + jest) before done.
- Migrations are append-only: add version 4, never edit 1–3.
- Dates are `YYYY-MM-DD` strings (`DateString`); use helpers in `src/domain/dates.ts`.
- All user-visible strings in EN **and** HI (`src/i18n/__tests__/translations.test.ts` enforces equal keys and placeholders).
- No network use for OCR; delete captured image after OCR; never store photos.
- Never silently select an uncertain date; never derive expiry from manufacturing date; never assume latest date = expiry.
- Existing barcode scanner, Open Food Facts lookup, quantity/batch logic and backup import must keep working (old v1 backups must still import).
- Do not edit `android/` by hand (generated, gitignored).

## Review Focus

- OCR returns empty/garbage text → parser returns no candidates, review screen shows "Not detected" for all, user can enter manually.
- Expiry written as `EXP 12/2027` (month/year) → `2027-12-31`; `high` because the label is explicit and month/year is unambiguous.
- `05/06/2027` (both ≤12) → read as DD/MM, `verify`.
- MFG later than the printed expiry candidate, or only a MFG date present → expiry stays "Not detected".
- Two EXP-labelled dates → both returned as candidates; no auto-pick.
- OCR digits confusions (`O`→0, `l`/`I`→1 inside date tokens) → tolerated, confidence `verify`.
- Scan result when form already has a different typed expiry → confirmation before overwriting.
- Old backup (schemaVersion 1) imports; new backup round-trips new fields.

---

### Task 1: Data model, migration v4, repository, validation, backup

**Files:**

- Modify: `src/domain/types.ts`, `src/domain/validation.ts`, `src/domain/importExport.ts`, `src/database/migrations/index.ts`, `src/database/repositories/productRepository.ts`, `src/test-utils/fixtures.ts` (if `makeProduct` builds full Product), `src/features/products/ProductForm.tsx` (draft defaults only, in this task)
- Test: `src/database/__tests__/database.test.ts`, `src/domain/__tests__/validation.test.ts`, `src/domain/__tests__/importExport.test.ts`

**Interfaces:**

- Produces: `Product.manufacturingDate: DateString | null`, `Product.batchNumber: string | null`; both in `ProductInput` and `ProductDraft` (`manufacturingDate: string`, `batchNumber: string`); `MAX_BATCH_LENGTH = 50`; `BACKUP_VERSION = 2`.

- [ ] **Step 1: Write failing tests**
  - database: `migration 4 upgrades a v3 database keeping rows, adding NULL manufacturing_date and batch_number` (build v3 via `runMigrations(db, MIGRATIONS.slice(0,3))`, insert row, run all, assert row intact and new columns null); `repository round-trips manufacturingDate and batchNumber`; `rejects malformed manufacturing_date via CHECK`.
  - validation: `accepts empty manufacturingDate/batchNumber as null`; `rejects invalid manufacturingDate` (`common:validation.dateInvalid`); `rejects manufacturing date after expiry date` (new key `common:validation.manufacturingAfterExpiry`); `rejects batch longer than 50`.
  - importExport: `imports a schemaVersion 1 backup without the new fields (null)`; `round-trips manufacturingDate and batchNumber`; CSV header includes `manufacturing_date,batch_number`.
- [ ] **Step 2: Run** `npx jest src/database src/domain` — expect FAIL.
- [ ] **Step 3: Implement.** Migration 4: `ALTER TABLE products ADD COLUMN manufacturing_date TEXT CHECK (manufacturing_date IS NULL OR manufacturing_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'); ALTER TABLE products ADD COLUMN batch_number TEXT;`. Update `Row`, `fromRow`, `COLUMNS`, `toParams`, `PLACEHOLDERS` (count+2). Validation: trimOrNull, `isValidDate`, `daysBetween(manufacturingDate, expiryDate) < 0` error only when both valid; error key added to EN+HI `common.json`. `parseProduct` passes `str(raw.manufacturingDate)`/`str(raw.batchNumber)`. `BACKUP_VERSION = 2` (the `> BACKUP_VERSION` check keeps v1 importable). Add the two CSV columns after `purchase_date`. ProductForm `draftFrom` gets `''`/copied values (copy-as-new-batch clears both).
- [ ] **Step 4: Run** `npx jest` — expect PASS; fix any fixtures that build full `Product` objects.
- [ ] **Step 5: Commit** `feat: manufacturing date and batch number (migration v4, backup v2)`.

### Task 2: Packaging text parser

**Files:**

- Create: `src/domain/expiryScan/parse.ts`, `src/domain/expiryScan/types.ts`, `src/domain/expiryScan/dates.ts`
- Test: `src/domain/__tests__/expiryScan.test.ts`

**Interfaces:**

- Produces:
  ```ts
  export type Confidence = 'high' | 'verify' | 'none';
  export interface OcrLine {
    text: string;
    top?: number;
    height?: number;
  } // top/height in image px, optional
  export interface DateCandidate {
    date: DateString;
    confidence: Exclude<Confidence, 'none'>;
    raw: string;
    monthOnly: boolean;
    ambiguous: boolean;
  }
  export interface TextCandidate {
    value: string;
    confidence: Exclude<Confidence, 'none'>;
  }
  export interface ParsedPackaging {
    expiry: DateCandidate[]; // every plausible expiry/BB/use-by date, best first
    manufacturing: DateCandidate[];
    unlabeled: DateCandidate[]; // dates with no recognisable label; never auto-assigned
    batch: TextCandidate[];
    name: TextCandidate | null;
    brand: TextCandidate | null;
  }
  export function parsePackaging(lines: OcrLine[]): ParsedPackaging;
  export function parseDateToken(s: string, today?: DateString): DateCandidate | null;
  ```
- Consumes: `isValidDate`, `daysInMonth`, `formatDate` from `@/domain/dates`.

- [ ] **Step 1: Write failing tests** (name → assertion):
  - `EXP/MFG/LOT sample`: lines `["EXP: 12/2027","MFG: 12/2026","LOT: AB12345"]` → expiry[0].date `2027-12-31` monthOnly, manufacturing[0].date `2026-12-01`, batch[0].value `AB12345`, unlabeled empty.
  - each format with EXP label: `22/11/2026`, `22-11-2026`, `22.11.2026`, `2026-11-22`, `NOV 2026`, `22 NOV 2026`, `22NOV26` → expected dates; `confidence` high for unambiguous (day>12 or ISO or month name).
  - labels: `BB`, `BEST BEFORE`, `BEST BEFORE END`, `USE BY`, `EXPIRY DATE`, `EXP.` , `MFD`, `MFG.`, `MANUFACTURED ON`, `PKD`, `B.NO`, `BATCH NO.`, `LOT`; label and date on separate adjacent lines (`"EXP"` then `"12/2027"`); label/spaces/punctuation variants (`EXP:12/27`, `Exp Date : 12 / 2027`).
  - `05/06/2027` labelled EXP → date `2027-06-05`, `ambiguous: true`, confidence `verify`.
  - `31/02/2027` → rejected (no candidate); `00/2027`, `13/2027` as MM/YYYY → none.
  - multiple EXP-labelled dates → both in `expiry`, none dropped.
  - dates with no label → only in `unlabeled`; MFG-only text → `expiry` empty.
  - `no expiry present` and garbage input (`""`, `"@#$%"`, very long line) → all lists empty, no throw.
  - OCR confusions: `EXP 1O/11/2O26` → `2026-11-10`, confidence `verify`.
  - `parseDateToken` two-digit years map to 2000+; year outside 2000–2100 rejected.
  - name: largest-height non-label line without digits-only content → `verify`; null when no height info and ambiguous.
- [ ] **Step 2: Run** `npx jest src/domain/__tests__/expiryScan.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** in the three files. Approach: normalise each line (uppercase, collapse whitespace, fix O/I/l → digits only inside tokens matching date shape); scan for label keywords with regexes (expiry set vs manufacturing set; "BEST BEFORE"/"USE BY" → expiry); a label claims the first date token on its line, else the next line; month/year → expiry last day / manufacturing first day; ambiguity rule: `a/b/yyyy` with a,b ≤ 12 and a≠b → ambiguous; sort expiry candidates by confidence then input order (never by date). Batch: token after LOT/BATCH/B.NO keyword, 3–20 chars alphanumeric/-/. No date shall be both labelled and in `unlabeled`.
- [ ] **Step 4: Run** the suite — expect PASS.
- [ ] **Step 5: Commit** `feat: parse expiry, manufacturing and batch details from packaging text`.

### Task 3: OCR service, dependencies, native config

**Files:**

- Create: `src/services/ocr/types.ts`, `src/services/ocr/mlkitOcr.ts`, `src/test-utils/ocr.ts`
- Modify: `package.json` (via expo install), `app.json`, `src/test-utils/setup.tsx`, `src/features/app/AppProvider.tsx` (only if services are injected there; otherwise export a module-level `ocr` singleton like `haptics`)
- Test: `src/services/ocr/__tests__/ocr.test.ts`

**Interfaces:**

- Produces:
  ```ts
  export interface TextRecognizer { recognize(imageUri: string): Promise<OcrLine[]> }  // throws OcrError
  export class OcrError extends Error { constructor(public reason: 'unavailable' | 'failed') }
  export const ocr: TextRecognizer  // mlkitOcr
  export const ocrControl  // test-utils: { lines: OcrLine[]; error: OcrError | null; calls: string[] }
  ```
- [ ] **Step 1: Install** `npx expo install expo-image-picker` and `npm install @react-native-ml-kit/text-recognition` (verify RN 0.88 builds; fallback `expo-text-extractor` if autolinking/build fails — record outcome in the plan notes).
- [ ] **Step 2: Failing test:** `mlkitOcr maps blocks→lines with top/height and drops empty text`; `wraps native failure in OcrError('failed')`; `missing native module → OcrError('unavailable')` (mock the package).
- [ ] **Step 3: Implement** `mlkitOcr.ts` (lazy `require` inside `recognize` so Expo Go/Jest without the module yields `unavailable`, not a crash). Test-util mock registered in `setup.tsx` for `@react-native-ml-kit/text-recognition` and `expo-image-picker`.
- [ ] **Step 4: app.json:** add `expo-image-picker` plugin with `photosPermission` (EN text: "ExpiryMate reads the photo you choose on this phone to find the expiry date. It is never uploaded or saved."), update `expo-camera` `cameraPermission` to "ExpiryMate uses the camera to read barcodes and printed dates on packages. Photos are processed on this phone, never uploaded, and deleted right after." (keep locales/en.json, locales/hi.json in sync if they hold the permission strings).
- [ ] **Step 5: Run** tests + `npx tsc --noEmit` — PASS. **Commit** `feat: on-device OCR service`.

### Task 4: Scan details modal (capture → processing → review)

**Files:**

- Create: `src/features/scan/ScanDetailsModal.tsx`, `src/features/scan/scanDetails.ts` (pure: `buildReview(parsed): ReviewState`, `toResult(review): ScanDetails`)
- Modify: `src/i18n/locales/{en,hi}/scan.json` (new `details.*` keys), `src/test-utils/camera.tsx` (add `takePictureAsync` stub returning a file uri; record calls)
- Test: `src/features/scan/__tests__/scanDetails.test.tsx`, `src/features/scan/__tests__/scanDetailsFlow.test.tsx`

**Interfaces:**

- Produces:
  ```ts
  export interface ScanDetails {
    name: string; brand: string; expiryDate: string; manufacturingDate: string; batchNumber: string; // '' = not provided
  }
  <ScanDetailsModal visible onClose={() => void} onUse={(d: ScanDetails) => void} />
  ```
- Consumes: `ocr` (Task 3), `parsePackaging` (Task 2), `DateField`, `TextField`, `Button`, `Card`.

- [ ] **Step 1: Failing tests.** Pure: `buildReview` pre-selects an expiry only when exactly one candidate that is `high`; with 2+ candidates or any `verify` → `needsChoice`/verify badge, field empty until picked; `toResult` never returns a date the user didn't confirm. Flow (fake camera + `ocrControl`): capture → shows loading → review with detected values and badges "High confidence"/"Needs verification"/"Not detected"; multiple expiry candidates render as selectable options and "Use these details" is blocked from silently choosing; editing a field then "Use these details" returns edited values; "Scan again" returns to camera and the captured file was deleted (`FileSystem.deleteAsync` called with the uri, also after failure); OCR error → message with Retry/Pick from gallery/Enter manually; gallery pick (mock `launchImageLibraryAsync`) runs the same path; camera permission denied → explain + gallery option still available; no text found → friendly message and manual fields.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Modal mirrors `ScannerModal` structure (header, Close, permission card, `CameraView` with frame guide text "Frame the printed date", shutter `Button` testID `scan-details-capture`, gallery `Button` testID `scan-details-gallery`). Capture via `cameraRef.takePictureAsync({ quality: 0.7, skipProcessing: false })`; run OCR in `try/finally` that deletes the file (`expo-file-system` `File(uri).delete()` per SDK 58 docs — check `https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/` before writing). Gallery images are the picker's cache copy: delete it too, never the user's original. Review UI: one `Card` per field with badge, `TextField` for name/brand/batch, `DateField` for dates, choice chips for multiple expiry candidates, unlabeled dates offered as "Other dates found" chips that fill a chosen field only on tap. Testids: `scan-details-use`, `scan-details-again`.
- [ ] **Step 4: Run** — PASS; check EN/HI parity test passes.
- [ ] **Step 5: Commit** `feat: scan expiry details modal with review step`.

### Task 5: Form integration, new fields, display

**Files:**

- Modify: `src/features/products/ProductForm.tsx`, `src/features/products/ProductDetail.tsx`, `src/i18n/locales/{en,hi}/products.json`
- Test: `src/features/products/__tests__/ProductForm.test.tsx` (extend), new `src/features/products/__tests__/scanDetailsIntegration.test.tsx`

**Interfaces:** Consumes `ScanDetailsModal`, `ScanDetails`. Add testid `scan-details` button (add mode only, beside `scan-barcode`).

- [ ] **Step 1: Failing tests:** button `Scan expiry details` appears in add mode, not in edit mode; barcode scanner button still present and unchanged; applying details into an empty form fills name, brand, expiry, manufacturing, batch and saving persists them via `app.addProduct` (assert repository row); typed name preserved when scan returns a different name — a confirmation `Alert` lists conflicting fields and "Keep mine" leaves values, "Use scanned" replaces; empty-field fills need no confirmation; expiry/validation still required (save blocked without expiry); manufacturing after expiry shows validation error; ProductDetail shows manufacturing date and batch when present (EN and HI), hides when null; existing ProductForm tests untouched and passing.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `applyScanDetails(details)`: compute `conflicts` = fields where draft is non-empty and differs; if none, merge; else `Alert.alert` with Keep mine (fill only empty) / Use scanned (replace). Show manufacturing date `DateField` (clearable) and batch `TextField` inside "More details" (open when scanned values present: reuse `forceOpen`). Set `scanMessage` summarising filled fields. Never touch category.
- [ ] **Step 4: Run** full `npx jest` — PASS.
- [ ] **Step 5: Commit** `feat: fill Add Product form from scanned details`.

### Task 6: Verification and docs

**Files:** Modify `README.md`, `docs/PROGRESS.md`; no product code.

- [ ] **Step 1:** `npm run check` — expect lint, typecheck, all tests pass; paste counts into PROGRESS.md.
- [ ] **Step 2:** Attempt `npx expo prebuild --no-install --platform android` is NOT run (android/ is generated); instead try `cd android && ./gradlew :app:assembleDebug` only if the Android SDK is present; report honestly if the native build could not be run.
- [ ] **Step 3:** Write the manual device test checklist (README section "Testing the expiry scanner"): dev build commands (`npx expo run:android`, `npx expo run:ios`), cases (curved pack, low light, glossy, MM/YYYY, two dates, Hindi UI, airplane mode, deny camera, gallery).
- [ ] **Step 4: Commit** `docs: expiry scanner notes and manual test checklist`.

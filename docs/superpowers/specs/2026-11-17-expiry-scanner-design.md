# Smart Expiry Date Scanner (OCR) — design

Status: approved by the user on 2026-11-17 (conversation). Size: project.

## Intent

Make adding a product fast: photograph the packaging, read the printed details on-device, let the user verify and edit them, then fill the existing Add Product form. Privacy first: no uploads, works offline, no retained photos.

## Goals

- "Scan expiry details" option on Add Product (camera capture + gallery pick).
- Extract: product name, brand, expiry / best-before / use-by, manufacturing date, batch/lot.
- Review screen with editable fields and confidence badges (High / Needs verification / Not detected); actions "Use these details" and "Scan again".
- Populate the existing form without overwriting typed values (ask first).
- New nullable `manufacturing_date` and `batch_number` fields, safe migration, included in backup/restore.
- Tests for parser, migration, backup, form integration, barcode regression.

## Non-goals / anti-goals

- No backend, no auth, no cloud OCR, no stored photos.
- Never silently pick an uncertain date. Never derive expiry from manufacturing date. Never assume the latest date is the expiry.
- Do not change or replace the barcode scanner or Open Food Facts lookup.
- No in-app cropping (retake instead).

## Approaches considered

1. **`@react-native-ml-kit/text-recognition` (chosen)** — on-device ML Kit/Vision, returns lines with positions (helps name detection). Community native module; needs dev build.
2. `expo-text-extractor` — Expo module, text only (no positions). Fallback if (1) does not build on RN 0.88.
3. `react-native-vision-camera` frame processors — live OCR, heavy native setup, overkill.

## Design (calls made by the builder, not the user)

- **Parser** `src/domain/expiryScan/` — pure TS, separate from OCR. Input: OCR lines. Output: candidates per field with `confidence: 'high' | 'verify' | 'none'`. Label-keyword driven (EXP, EXPIRY, BB, BEST BEFORE, USE BY, MFG, MFD, PKD, LOT, BATCH, B.NO). Dates: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, MM/YYYY, YYYY-MM-DD, month names, 2-digit years. Numeric `a/b/yyyy` read as DD/MM; flagged `verify` when both ≤12 and a≠b. Month/year → last day of month for expiry, first day for manufacturing. Unlabelled dates are `verify` and never auto-assigned. Multiple expiry candidates → user picks.
- **Capture** `ScanDetailsModal` using existing `expo-camera` (`takePictureAsync`) and `expo-image-picker` for gallery. Image deleted after OCR.
- **Review** step inside the same modal; reuses `Button`, `Card`, `TextField`, `DateField`, theme tokens; EN + HI strings.
- **Form integration** `applyScanDetails` in `ProductForm`: fills empty fields; for non-empty fields that differ, a confirm dialog lists them.
- **DB** migration v4: `ALTER TABLE products ADD COLUMN manufacturing_date TEXT` (GLOB-checked) and `batch_number TEXT`. Existing rows get NULL.
- **Backup** `BACKUP_VERSION` 2; import tolerates v1 files (fields absent → null).
- **Permissions** camera copy updated; photo library via the image-picker plugin (no permission needed on modern OS for the system picker).

## Left to the builder

Exact heuristics for product name/brand (largest/top lines, marked `verify`), Hindi copy, test fixtures, icon choices.

## Known limitations to report

Cannot be verified on physical devices from the dev environment; OCR accuracy depends on print quality; name/brand are best-effort.

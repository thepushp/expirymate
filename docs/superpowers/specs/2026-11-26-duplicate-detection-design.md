# Duplicate detection on Save — design

Status: approved by the user on 2026-11-26 (short design, small change).

## Audit (what existed)

- Only the scanner detects duplicates: `ScanProductModal.finish` prompts when an **active** product has the same barcode
  (Cancel / Open existing / Add another batch). Name-only and manually added products had no check at all.
- No unique constraints in SQLite; `findActiveByBarcode` is only used by tests. "Add another batch" on the detail screen
  opens the form with `copyFrom`.

## Goal

Warn, gently, when Save would add a product that is almost certainly an accidental duplicate; never merge, delete or
overwrite anything.

## Rule (deterministic)

An **active** product is a possible duplicate of the one being saved when all hold:

1. same normalized brand + name (`productKey`, shared with Smart Defaults: case, spacing, accents, punctuation ignored;
   brand folded in only when the name lacks it);
2. same expiry date;
3. NOT (both have a batch number and they differ) and NOT (both have a barcode and they differ).

A different expiry date is a new batch and is never flagged. Different brands or merely similar names never match.

## Behaviour

- Add mode only (Save and "Save and add another batch"). Editing is untouched.
- On a match: "Looks like you already added this" — `"<name>", expiring <date>, is already in your list.` with
  Cancel (back to the form), Open existing, Add anyway. Nothing is saved until the user chooses.
- The scanner's barcode prompt is unchanged.

## Non-goals

No schema/migration change, no fuzzy name matching, no automatic merge/delete, no change to import.

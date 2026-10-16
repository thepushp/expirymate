import { Alert } from 'react-native';

import { createBackup, parseBackup, planImport, toCsv } from '@/domain/importExport';
import { localDateOf } from '@/domain/dates';
import type { AppContextValue } from '@/features/app/AppProvider';

export async function exportData(app: AppContextValue, format: 'json' | 'csv'): Promise<void> {
  const now = app.services.now();
  const stamp = localDateOf(now);
  try {
    const name = `expirymate-${stamp}.${format}`;
    const content =
      format === 'json'
        ? JSON.stringify(createBackup(app.products, now), null, 2)
        : toCsv(app.products);
    const result = await app.services.files.exportTextFile(
      name,
      content,
      format === 'json' ? 'application/json' : 'text/csv',
    );
    if (result === 'unavailable') {
      Alert.alert(
        'Sharing unavailable',
        'This device cannot open the share sheet, so the file could not be saved.',
      );
    }
  } catch (e) {
    console.error('Export failed', e);
    Alert.alert(
      'Export failed',
      'The file could not be created. Check that your phone has free storage and try again.',
    );
  }
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Picks a backup, validates it, and asks before changing anything. Never deletes existing products. */
export async function importData(app: AppContextValue): Promise<void> {
  try {
    const file = await app.services.files.pickTextFile();
    if (!file) return;
    const parsed = parseBackup(file.text, app.services.now());
    if (!parsed.ok) {
      Alert.alert('Cannot import this file', parsed.error);
      return;
    }
    const { products, rejected } = parsed.value;
    const plan = planImport(new Set(app.products.map((p) => p.id)), products);
    const skippedNote = rejected.length
      ? `\n\n${plural(rejected.length, 'entry')} in the file had problems and will be ignored (e.g. #${rejected[0].index}: ${rejected[0].reason})`
      : '';

    if (products.length === 0) {
      Alert.alert('Nothing to import', `The file contains no valid products.${skippedNote}`);
      return;
    }

    const done = (r: { added: number; replaced: number; skipped: number }) =>
      Alert.alert(
        'Import complete',
        `Added ${r.added}, replaced ${r.replaced}, left ${r.skipped} unchanged.`,
      );
    const run = async (replace: boolean) => {
      try {
        done(await app.importProducts(products, replace));
      } catch (e) {
        console.error('Import failed', e);
        Alert.alert('Import failed', 'No changes were made. Your existing products are untouched.');
      }
    };

    if (plan.duplicates.length === 0) {
      Alert.alert(
        'Import backup?',
        `Add ${plural(plan.added.length, 'product')} from this file. Your current products stay as they are.${skippedNote}`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Import', onPress: () => void run(false) },
        ],
      );
      return;
    }
    Alert.alert(
      'Some products already exist',
      `${plural(plan.added.length, 'product')} in this file are new and ${plan.duplicates.length} already exist on this phone.\n\nReplacing overwrites those ${plan.duplicates.length} with the versions from the file.${skippedNote}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Add new only', onPress: () => void run(false) },
        {
          text: `Replace ${plan.duplicates.length} existing`,
          style: 'destructive',
          onPress: () => void run(true),
        },
      ],
    );
  } catch (e) {
    console.error('Import failed', e);
    Alert.alert('Import failed', 'The file could not be read. No changes were made.');
  }
}

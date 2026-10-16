import { Alert } from 'react-native';
import type { TFunction } from 'i18next';

import { localDateOf } from '@/domain/dates';
import { createBackup, parseBackup, planImport, toCsv } from '@/domain/importExport';
import type { Msg } from '@/domain/messages';
import type { AppContextValue } from '@/features/app/AppProvider';

type Tr = TFunction;
const m = (t: Tr, msg: Msg) => String(t(msg.key, (msg.params ?? {}) as never));

export async function exportData(
  app: AppContextValue,
  t: Tr,
  format: 'json' | 'csv',
): Promise<void> {
  const now = app.services.now();
  try {
    const name = `expirymate-${localDateOf(now)}.${format}`;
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
        t('settings:data.sharingUnavailableTitle'),
        t('settings:data.sharingUnavailable'),
      );
    }
  } catch (e) {
    console.error('Export failed', e);
    Alert.alert(t('settings:data.exportFailedTitle'), t('settings:data.exportFailed'));
  }
}

/** Picks a backup, validates it, and asks before changing anything. Never deletes existing products. */
export async function importData(app: AppContextValue, t: Tr): Promise<void> {
  try {
    const file = await app.services.files.pickTextFile();
    if (!file) return;
    const parsed = parseBackup(file.text, app.services.now());
    if (!parsed.ok) {
      Alert.alert(t('settings:import.cannotTitle'), m(t, parsed.error));
      return;
    }
    const { products, rejected } = parsed.value;
    const plan = planImport(new Set(app.products.map((p) => p.id)), products);
    const note =
      rejected.length > 0
        ? t('settings:import.ignoredNote', {
            count: rejected.length,
            index: rejected[0].index,
            reason: m(t, rejected[0].reason),
          })
        : '';

    if (products.length === 0) {
      Alert.alert(t('settings:import.nothingTitle'), t('settings:import.nothingMessage', { note }));
      return;
    }

    const run = async (replace: boolean) => {
      try {
        const r = await app.importProducts(products, replace);
        Alert.alert(t('settings:import.doneTitle'), t('settings:import.doneMessage', r));
      } catch (e) {
        console.error('Import failed', e);
        Alert.alert(t('settings:import.failedTitle'), t('settings:import.failedNoChange'));
      }
    };

    if (plan.duplicates.length === 0) {
      Alert.alert(
        t('settings:import.confirmTitle'),
        t('settings:import.confirmMessage', { count: plan.added.length, note }),
        [
          { text: t('common:actions.cancel'), style: 'cancel' },
          { text: t('settings:import.confirm'), onPress: () => void run(false) },
        ],
      );
      return;
    }
    Alert.alert(
      t('settings:import.existTitle'),
      t('settings:import.existMessage', {
        added: plan.added.length,
        dup: plan.duplicates.length,
        note,
      }),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        { text: t('settings:import.addNewOnly'), onPress: () => void run(false) },
        {
          text: t('settings:import.replace', { count: plan.duplicates.length }),
          style: 'destructive',
          onPress: () => void run(true),
        },
      ],
    );
  } catch (e) {
    console.error('Import failed', e);
    Alert.alert(t('settings:import.failedTitle'), t('settings:import.failedRead'));
  }
}

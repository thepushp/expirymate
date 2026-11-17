import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { Card } from '@/components/Card';
import { AppText } from '@/components/Text';
import type { ParsedPackaging } from '@/domain/expiryScan/types';
import { useFormat } from '@/i18n/useFormat';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

interface RowProps {
  label: string;
  value: string;
  /** Seen in more than one frame, so unlikely to be a blur or glare artefact. */
  steady: boolean;
  testID: string;
}

function Row({ label, value, steady, testID }: RowProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.row} testID={testID}>
      <Ionicons
        name={steady ? 'checkmark-circle' : 'time-outline'}
        size={18}
        color={steady ? colors.ok : colors.textMuted}
      />
      <AppText variant="caption" muted style={styles.label}>
        {label}
      </AppText>
      <AppText style={styles.value}>{value}</AppText>
    </View>
  );
}

/** What the camera has read so far, updated as frames come in, so the user can see it working. */
export function LiveFindings({ parsed }: { parsed: ParsedPackaging }) {
  const { t } = useTranslation('scan');
  const f = useFormat();
  const expiry = parsed.expiry;
  const mfg = parsed.manufacturing;
  const dateText = (list: typeof expiry) =>
    list.length === 0 ? null : list.length === 1 ? f.date(list[0].date) : t('details.live.several');
  const rows = [
    parsed.name && {
      id: 'name',
      label: t('details.review.name'),
      value: parsed.name.value,
      steady: (parsed.name.votes ?? 1) >= 2,
    },
    parsed.brand && {
      id: 'brand',
      label: t('details.review.brand'),
      value: parsed.brand.value,
      steady: (parsed.brand.votes ?? 1) >= 2,
    },
    dateText(expiry) && {
      id: 'expiry',
      label: t('details.review.expiry'),
      value: dateText(expiry)!,
      steady: expiry.some((c) => (c.votes ?? 1) >= 2),
    },
    dateText(mfg) && {
      id: 'manufacturing',
      label: t('details.review.manufacturing'),
      value: dateText(mfg)!,
      steady: mfg.some((c) => (c.votes ?? 1) >= 2),
    },
    parsed.batch[0] && {
      id: 'batch',
      label: t('details.review.batch'),
      value: parsed.batch[0].value,
      steady: (parsed.batch[0].votes ?? 1) >= 2,
    },
  ].filter(Boolean) as { id: string; label: string; value: string; steady: boolean }[];

  if (rows.length === 0) return null;
  return (
    <Card style={styles.card} accessibilityLiveRegion="polite" testID="scan-live">
      <AppText variant="label">{t('details.live.title')}</AppText>
      {rows.map((r) => (
        <Row key={r.id} label={r.label} value={r.value} steady={r.steady} testID={`live-${r.id}`} />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { width: 110 },
  value: { flex: 1 },
});

import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { DateField } from '@/components/DateField';
import { AppText } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { useFormat } from '@/i18n/useFormat';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';
import { BarcodeCard, type BarcodeLookup } from './BarcodeCard';
import {
  applyLookup,
  assignOtherDate,
  badgeOf,
  chooseOption,
  confirmField,
  editField,
  problemOf,
  toResult,
  type Badge,
  type Review,
  type ReviewField,
  type ScanDetails,
} from './scanDetails';

function badgeColors(badge: Badge, c: ReturnType<typeof useTheme>['colors']) {
  switch (badge) {
    case 'high':
      return { fg: c.ok, bg: c.okBg };
    case 'verify':
      return { fg: c.warning, bg: c.warningBg };
    case 'manual':
      return { fg: c.primary, bg: c.primarySoft };
    default:
      return { fg: c.neutral, bg: c.neutralBg };
  }
}

function ConfidenceBadge({ badge, testID }: { badge: Badge; testID?: string }) {
  const { colors } = useTheme();
  const { t } = useTranslation('scan');
  const { fg, bg } = badgeColors(badge, colors);
  return (
    <View style={[styles.badge, { backgroundColor: bg }]} testID={testID}>
      <AppText variant="caption" color={fg}>
        {t(`details.badge.${badge}`)}
      </AppText>
    </View>
  );
}

/** The field's own label sits on the input below; this row only says how sure the scan was. */
function FieldHeader({ badge, id }: { badge: Badge; id: string }) {
  return (
    <View style={styles.fieldHeader}>
      <ConfidenceBadge badge={badge} testID={`badge-${id}`} />
    </View>
  );
}

export function ReviewStep({
  initial,
  empty,
  bottomInset,
  lookup,
  onRetry,
  onRefresh,
  onRemove,
  onUse,
  onAgain,
}: {
  initial: Review;
  empty: boolean;
  bottomInset: number;
  /** The barcode lookup running alongside the photo, if a barcode was read. */
  lookup: BarcodeLookup | null;
  onRetry: () => void;
  onRefresh: () => void;
  onRemove: () => void;
  onUse: (details: ScanDetails) => void;
  onAgain: () => void;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation('scan');
  const f = useFormat();
  const [edited, setReview] = useState<Review>(initial);
  // Name and brand from the barcode lookup are layered on top while rendering, so a lookup that finishes mid-review
  // fills what the user has not typed without any extra state, and never overrides what they have.
  const review = lookup?.status === 'found' ? applyLookup(edited, lookup.product) : edited;
  const waiting = lookup?.status === 'looking';
  const problem = problemOf(review);

  const setField = (key: 'name' | 'brand' | 'batch', value: string) =>
    setReview((r) => ({ ...r, [key]: editField(r[key], value) }));
  const setDate = (key: 'expiry' | 'manufacturing', value: string) =>
    setReview((r) => ({
      ...r,
      [key]: editField(r[key], value),
      [`${key}Options`]: value ? [] : r[`${key}Options`],
    }));
  const confirm = (key: 'expiry' | 'manufacturing') =>
    setReview((r) => ({ ...r, [key]: confirmField(r[key]) }));

  const dateBlock = (key: 'expiry' | 'manufacturing') => {
    const field: ReviewField = review[key];
    const options = review[`${key}Options`];
    const label = t(`details.review.${key}`);
    return (
      <Card style={styles.gap} testID={`review-${key}`}>
        <FieldHeader badge={badgeOf(field, options.length > 0)} id={key} />
        {options.length > 0 && field.value === '' ? (
          <View style={styles.gap}>
            <AppText variant="caption" muted accessibilityLiveRegion="polite">
              {t(
                key === 'expiry'
                  ? 'details.review.chooseExpiry'
                  : 'details.review.chooseManufacturing',
              )}
            </AppText>
            <View style={styles.chips}>
              {options.map((o) => (
                <Chip
                  key={o.date}
                  testID={`option-${key}-${o.date}`}
                  label={f.date(o.date)}
                  selected={false}
                  onPress={() => setReview((r) => chooseOption(r, key, o.date))}
                />
              ))}
            </View>
          </View>
        ) : null}
        <DateField
          testID={`review-${key}-field`}
          label={label}
          value={field.value}
          onChange={(v) => setDate(key, v)}
          clearable
        />
        {field.value !== '' && field.note && !field.manual ? (
          <AppText variant="caption" muted testID={`note-${key}`}>
            {field.note.kind === 'order'
              ? t('details.review.noteOrder')
              : t('details.review.noteShelfLife', {
                  amount: field.note.amount,
                  unit: t(`details.review.unit.${field.note.unit}`, { count: field.note.amount }),
                })}
          </AppText>
        ) : null}
        {field.value !== '' && !field.confirmed ? (
          <View style={styles.row}>
            <Button
              testID={`confirm-${key}`}
              title={t('details.review.confirm')}
              variant="secondary"
              accessibilityLabel={t('details.review.confirmA11y', { field: label })}
              onPress={() => confirm(key)}
            />
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={styles.flex}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        testID="scan-details-review"
      >
        <AppText muted>{empty ? t('details.review.nothing') : t('details.review.intro')}</AppText>

        {lookup ? (
          <BarcodeCard
            lookup={lookup}
            onRetry={onRetry}
            onRefresh={onRefresh}
            onRemove={onRemove}
          />
        ) : null}

        <Card style={styles.gap}>
          <FieldHeader badge={badgeOf(review.name)} id="name" />
          <TextField
            label={t('details.review.name')}
            value={review.name.value}
            onChangeText={(v) => setField('name', v)}
            maxLength={100}
            testID="review-name"
          />
        </Card>

        <Card style={styles.gap}>
          <FieldHeader badge={badgeOf(review.brand)} id="brand" />
          <TextField
            label={t('details.review.brand')}
            value={review.brand.value}
            onChangeText={(v) => setField('brand', v)}
            maxLength={100}
            testID="review-brand"
          />
        </Card>

        {dateBlock('expiry')}
        {dateBlock('manufacturing')}

        <Card style={styles.gap}>
          <FieldHeader badge={badgeOf(review.batch)} id="batch" />
          <TextField
            label={t('details.review.batch')}
            value={review.batch.value}
            onChangeText={(v) => setField('batch', v)}
            maxLength={50}
            autoCapitalize="characters"
            testID="review-batch"
          />
        </Card>

        {review.otherDates.length > 0 ? (
          <Card style={styles.gap} testID="review-other-dates">
            <AppText variant="subheading">{t('details.review.otherTitle')}</AppText>
            <AppText variant="caption" muted>
              {t('details.review.otherHint')}
            </AppText>
            {review.otherDates.map((o) => (
              <View key={o.date} style={styles.gap}>
                <AppText>{f.date(o.date)}</AppText>
                <View style={styles.row}>
                  <Button
                    testID={`other-expiry-${o.date}`}
                    title={t('details.review.asExpiry')}
                    variant="secondary"
                    style={styles.flex}
                    onPress={() => setReview((r) => assignOtherDate(r, 'expiry', o.date))}
                  />
                  <Button
                    testID={`other-manufacturing-${o.date}`}
                    title={t('details.review.asManufacturing')}
                    variant="secondary"
                    style={styles.flex}
                    onPress={() => setReview((r) => assignOtherDate(r, 'manufacturing', o.date))}
                  />
                </View>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
            paddingBottom: Math.max(bottomInset, spacing.md),
          },
        ]}
      >
        {waiting ? (
          <AppText variant="caption" muted accessibilityLiveRegion="polite">
            {t('looking')}
          </AppText>
        ) : problem ? (
          <AppText
            variant="caption"
            color={colors.warning}
            accessibilityLiveRegion="polite"
            testID="scan-details-problem"
          >
            {t(`details.problem.${problem}`)}
          </AppText>
        ) : null}
        <Button
          testID="scan-details-use"
          title={t('details.review.use')}
          disabled={problem !== null || waiting}
          onPress={() => onUse(toResult(review))}
        />
        <Button
          testID="scan-details-again"
          title={t('details.review.again')}
          variant="secondary"
          onPress={onAgain}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  gap: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  fieldHeader: { flexDirection: 'row', justifyContent: 'flex-start' },
  badge: { borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  bar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

import React, { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Collapsible } from '@/components/Collapsible';
import { DateField } from '@/components/DateField';
import { ReminderOffsetsPicker } from '@/components/ReminderOffsetsPicker';
import { Screen } from '@/components/Screen';
import { Toggle } from '@/components/Toggle';
import { showToast } from '@/components/Toast';
import { AppText } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { addDays, addMonths } from '@/domain/dates';
import { CATEGORIES, STORAGE_LOCATIONS, UNITS, type Product, type Settings } from '@/domain/types';
import { validateDraft, type FieldErrors, type ProductDraft } from '@/domain/validation';
import { useApp } from '@/features/app/AppProvider';
import { ScanProductModal } from '@/features/scan/ScanProductModal';
import type { ScanResult } from '@/features/scan/scanDetails';
import {
  canonicalStorage,
  canonicalUnit,
  displayStorage,
  displayUnit,
  storageLabelKey,
} from '@/i18n/labels';
import { useFormat } from '@/i18n/useFormat';
import { haptics } from '@/services/haptics';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

const SHORTCUTS = [
  { key: 'week', make: (d: string) => addDays(d, 7) },
  { key: 'month', make: (d: string) => addMonths(d, 1) },
  { key: 'threeMonths', make: (d: string) => addMonths(d, 3) },
  { key: 'sixMonths', make: (d: string) => addMonths(d, 6) },
  { key: 'year', make: (d: string) => addMonths(d, 12) },
] as const;

/** Whether any optional field already has a value, so "More details" should start open. */
function hasOptionalData(d: ProductDraft, editing: boolean): boolean {
  return !!(
    d.brand ||
    d.quantity ||
    d.unit ||
    d.lowStockThreshold ||
    d.storageLocation ||
    d.manufacturingDate ||
    d.batchNumber ||
    d.notes ||
    (editing && d.purchaseDate)
  );
}

function draftFrom(
  p: Product | undefined,
  settings: Settings,
  asNewBatch: boolean,
  defaultPurchaseDate: string,
): ProductDraft {
  if (!p) {
    return {
      name: '',
      category: '',
      brand: '',
      barcode: '',
      imageUrl: '',
      expiryDate: '',
      purchaseDate: defaultPurchaseDate,
      manufacturingDate: '',
      batchNumber: '',
      quantity: '',
      unit: '',
      lowStockThreshold: '',
      storageLocation: '',
      notes: '',
      remindersEnabled: true,
      reminderOffsets: settings.defaultReminderOffsets,
    };
  }
  return {
    name: p.name,
    category: p.category,
    brand: p.brand ?? '',
    barcode: p.barcode ?? '',
    imageUrl: p.imageUrl ?? '',
    expiryDate: asNewBatch ? '' : p.expiryDate,
    purchaseDate: asNewBatch ? defaultPurchaseDate : (p.purchaseDate ?? ''),
    manufacturingDate: asNewBatch ? '' : (p.manufacturingDate ?? ''),
    batchNumber: asNewBatch ? '' : (p.batchNumber ?? ''),
    quantity: p.quantity !== null && !asNewBatch ? String(p.quantity) : '',
    unit: p.unit ?? '',
    lowStockThreshold: p.lowStockThreshold !== null ? String(p.lowStockThreshold) : '',
    storageLocation: p.storageLocation ?? '',
    notes: asNewBatch ? '' : (p.notes ?? ''),
    remindersEnabled: p.remindersEnabled,
    reminderOffsets: p.reminderOffsets,
  };
}

export function ProductForm() {
  const router = useRouter();
  const { id, copyFrom } = useLocalSearchParams<{ id?: string; copyFrom?: string }>();
  const app = useApp();
  const { colors } = useTheme();
  const { t, i18n } = useTranslation(['products', 'common']);
  const f = useFormat();
  const existing = id ? app.products.find((p) => p.id === id) : undefined;
  const template = copyFrom ? app.products.find((p) => p.id === copyFrom) : undefined;
  const editing = !!id;

  const [draft, setDraft] = useState<ProductDraft>(() =>
    draftFrom(
      existing ?? template,
      app.settings,
      !!template && !existing,
      editing ? '' : app.today,
    ),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const submitting = useRef(false);
  const insets = useSafeAreaInsets();
  const [startedWithOptional] = useState(() => hasOptionalData(draft, editing));

  if (editing && !existing) {
    return (
      <Screen>
        <AppText variant="heading">{t('notFound.title')}</AppText>
        <AppText muted>{t('notFound.message')}</AppText>
        <Button title={t('common:actions.goBack')} onPress={() => router.back()} />
      </Screen>
    );
  }

  const set = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setSavedMessage(null);
    if (errors[key as keyof FieldErrors]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const err = (key: keyof FieldErrors) => (errors[key] ? f.msg(errors[key]) : undefined);

  /**
   * Merges a finished scan into the form. The barcode, picture and category are set directly; empty fields are
   * filled; a field the user already filled in with something different is only replaced after they say so.
   */
  const applyScanResult = ({ details, barcode, product }: ScanResult) => {
    setScanOpen(false);
    const fields = [
      { key: 'name', label: t('fields.name') },
      { key: 'brand', label: t('fields.brand') },
      { key: 'expiryDate', label: t('fields.expiry') },
      { key: 'manufacturingDate', label: t('fields.manufacturing') },
      { key: 'batchNumber', label: t('fields.batch') },
    ] as const;
    const incoming = fields.filter((x) => details[x.key] !== '');
    const fill = incoming.filter((x) => draft[x.key].trim() === '');
    const conflicts = incoming.filter(
      (x) => draft[x.key].trim() !== '' && draft[x.key].trim() !== details[x.key],
    );
    const fillCategory = !!product && draft.category === '';

    const merge = (replace: typeof conflicts) => {
      const apply = [...fill, ...replace];
      setDraft((d) => {
        const next = { ...d };
        for (const x of apply) next[x.key] = details[x.key];
        if (barcode) {
          next.barcode = barcode;
          // The picture belongs to the scanned item; keep the current one only if the barcode is unchanged.
          next.imageUrl = product?.imageUrl ?? (barcode === d.barcode ? d.imageUrl : '');
        }
        if (fillCategory && product) next.category = product.category;
        return next;
      });
      setErrors((e) => {
        const next = { ...e };
        for (const x of apply) delete next[x.key];
        if (barcode) delete next.barcode;
        if (fillCategory) delete next.category;
        return next;
      });
      setSavedMessage(null);
      const order = ['name', 'brand', 'category', 'expiryDate', 'manufacturingDate', 'batchNumber'];
      const label = (k: string) =>
        k === 'category' ? t('fields.category') : fields.find((x) => x.key === k)?.label;
      const filled = order
        .filter((k) => (k === 'category' ? fillCategory : apply.some((x) => x.key === k)))
        .map(label);
      const gotDates = apply.some((x) => x.key === 'expiryDate');
      setScanMessage(
        filled.length === 0
          ? t(barcode ? 'form.scanFilledNothing' : 'form.scanDetailsNothing')
          : t(gotDates ? 'form.scanDetailsFilled' : 'form.scanFilled', {
              fields: filled.join(', '),
            }),
      );
    };

    if (conflicts.length === 0) {
      merge([]);
      return;
    }
    Alert.alert(
      t('form.overwrite.title'),
      t('form.overwrite.message', { fields: conflicts.map((x) => x.label).join(', ') }),
      [
        { text: t('form.overwrite.keep'), style: 'cancel', onPress: () => merge([]) },
        { text: t('form.overwrite.replace'), onPress: () => merge(conflicts) },
      ],
      { cancelable: false },
    );
  };

  const promptForPermission = () => {
    if (
      app.permission !== 'undetermined' ||
      !app.settings.notificationsEnabled ||
      !draft.remindersEnabled
    )
      return;
    Alert.alert(t('permissionPrompt.title'), t('permissionPrompt.message'), [
      { text: t('permissionPrompt.notNow'), style: 'cancel' },
      {
        text: t('permissionPrompt.allow'),
        onPress: () => void app.requestNotificationPermission(),
      },
    ]);
  };

  const submit = async (another: boolean) => {
    if (submitting.current) return;
    const result = validateDraft(draft);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      if (editing && existing) {
        const r = await app.updateProduct(existing.id, result.value);
        if (!r.ok) {
          Alert.alert(t('form.saveFailedTitle'), f.msg(r.error));
          return;
        }
        haptics.success();
        showToast(t('form.toastUpdated', { name: result.value.name }));
        router.back();
      } else {
        await app.addProduct(result.value);
        haptics.success();
        if (another) {
          setDraft((d) => ({
            ...d,
            expiryDate: '',
            purchaseDate: app.today,
            manufacturingDate: '',
            batchNumber: '',
            quantity: '',
            notes: '',
          }));
          setErrors({});
          setSavedMessage(t('form.saved', { name: result.value.name }));
        } else {
          showToast(t('form.toastSaved', { name: result.value.name }));
          router.back();
          promptForPermission();
        }
      }
    } catch (e) {
      console.error('Save failed', e);
      Alert.alert(t('form.saveFailedTitle'), t('form.saveFailedMessage'));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const hiddenError = !!(
    errors.brand ||
    errors.quantity ||
    errors.unit ||
    errors.lowStockThreshold ||
    errors.purchaseDate ||
    errors.manufacturingDate ||
    errors.batchNumber ||
    errors.storageLocation ||
    errors.notes ||
    errors.reminderOffsets
  );
  const scanFilledOptional =
    (draft.brand.trim() !== '' ||
      draft.manufacturingDate !== '' ||
      draft.batchNumber.trim() !== '') &&
    !startedWithOptional &&
    scanMessage !== null;

  return (
    <View style={styles.flex}>
      <Screen bottomPadding={96}>
        <Stack.Screen options={{ title: editing ? t('screen.edit') : t('screen.add') }} />
        {savedMessage ? (
          <Card accessibilityLiveRegion="polite">
            <AppText>{savedMessage}</AppText>
          </Card>
        ) : null}
        {template && !existing ? (
          <AppText muted>{t('form.newBatch', { name: template.name })}</AppText>
        ) : null}

        <TextField
          label={t('form.name')}
          required
          value={draft.name}
          onChangeText={(v) => set('name', v)}
          error={err('name')}
          placeholder={t('form.namePlaceholder')}
          returnKeyType="next"
          maxLength={100}
          autoFocus={!editing && draft.name === ''}
        />

        {!editing ? (
          <View style={styles.group}>
            <Button
              testID="scan-product"
              title={t('form.scanProduct')}
              icon={['barcode-outline', 'calendar-outline']}
              variant="secondary"
              onPress={() => setScanOpen(true)}
            />
            {draft.barcode ? (
              <Card style={styles.barcodeRow} testID="barcode-row">
                <Ionicons name="barcode-outline" size={22} color={colors.textMuted} />
                <AppText style={styles.flex}>
                  {t('form.barcodeValue', { code: draft.barcode })}
                </AppText>
                <Button
                  title={t('form.removeBarcode')}
                  variant="ghost"
                  onPress={() => {
                    set('barcode', '');
                    setScanMessage(null);
                  }}
                />
              </Card>
            ) : null}
            {scanMessage ? (
              <AppText
                variant="caption"
                muted
                accessibilityLiveRegion="polite"
                testID="scan-message"
              >
                {scanMessage}
              </AppText>
            ) : null}
          </View>
        ) : draft.barcode ? (
          <Card style={styles.barcodeRow} testID="barcode-row">
            <AppText style={styles.flex}>{t('form.barcodeValue', { code: draft.barcode })}</AppText>
            <Button
              title={t('form.removeBarcode')}
              variant="ghost"
              onPress={() => {
                set('barcode', '');
                setScanMessage(null);
              }}
            />
          </Card>
        ) : null}

        <View style={styles.group}>
          <AppText variant="label">{t('form.category')} *</AppText>
          <View style={styles.chips}>
            {CATEGORIES.map((c) => (
              <Chip
                key={c.key}
                label={t(`common:categories.${c.key}`)}
                selected={draft.category === c.key}
                onPress={() => set('category', c.key)}
              />
            ))}
          </View>
          {errors.category ? (
            <AppText variant="caption" accessibilityRole="alert" color={colors.danger}>
              {err('category')}
            </AppText>
          ) : null}
        </View>

        <View style={styles.group}>
          <DateField
            testID="expiry-date-field"
            label={t('form.expiry')}
            required
            value={draft.expiryDate}
            onChange={(v) => set('expiryDate', v)}
            error={err('expiryDate')}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.shortcuts}
          >
            {SHORTCUTS.map((sc) => {
              const value = sc.make(app.today);
              return (
                <Chip
                  key={sc.key}
                  testID={`expiry-shortcut-${sc.key}`}
                  label={t(`form.shortcut.${sc.key}`)}
                  accessibilityLabel={t('form.shortcutA11y', {
                    label: t(`form.shortcut.${sc.key}`),
                    date: f.date(value),
                  })}
                  selected={draft.expiryDate === value}
                  onPress={() => set('expiryDate', value)}
                />
              );
            })}
          </ScrollView>
          <AppText variant="caption" muted>
            {t('form.expiryHint')}
          </AppText>
        </View>

        <Collapsible
          title={t('form.moreDetails')}
          testID="more-details"
          defaultOpen={startedWithOptional}
          forceOpen={hiddenError || scanFilledOptional}
        >
          <TextField
            label={t('form.brand')}
            value={draft.brand}
            onChangeText={(v) => set('brand', v)}
            error={err('brand')}
            maxLength={100}
          />

          <View style={styles.group}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <TextField
                  label={t('form.quantity')}
                  value={draft.quantity}
                  onChangeText={(v) => set('quantity', v)}
                  keyboardType="decimal-pad"
                  error={err('quantity')}
                  placeholder={t('form.quantityPlaceholder')}
                />
              </View>
              <View style={styles.flex}>
                <TextField
                  label={t('form.unit')}
                  value={displayUnit(i18n, draft.unit)}
                  onChangeText={(v) => set('unit', canonicalUnit(v))}
                  error={err('unit')}
                  placeholder={t('form.unitPlaceholder')}
                  maxLength={20}
                />
              </View>
            </View>
            <View style={styles.chips}>
              {UNITS.map((u) => (
                <Chip
                  key={u}
                  label={t(`common:units.${u}`)}
                  selected={draft.unit === u}
                  onPress={() => set('unit', draft.unit === u ? '' : u)}
                />
              ))}
            </View>
          </View>
          {draft.quantity.trim() !== '' ? (
            <TextField
              label={t('form.lowStock')}
              value={draft.lowStockThreshold}
              onChangeText={(v) => set('lowStockThreshold', v)}
              keyboardType="decimal-pad"
              error={err('lowStockThreshold')}
              hint={t('form.lowStockHint', { value: f.number(app.settings.lowStockThreshold) })}
            />
          ) : null}

          <DateField
            testID="manufacturing-date-field"
            label={t('form.manufacturing')}
            value={draft.manufacturingDate}
            onChange={(v) => set('manufacturingDate', v)}
            error={err('manufacturingDate')}
            clearable
          />

          <TextField
            label={t('form.batch')}
            value={draft.batchNumber}
            onChangeText={(v) => set('batchNumber', v)}
            error={err('batchNumber')}
            maxLength={50}
            autoCapitalize="characters"
            testID="batch-number-field"
          />

          <DateField
            testID="purchase-date-field"
            label={t('form.purchase')}
            value={draft.purchaseDate}
            onChange={(v) => set('purchaseDate', v)}
            error={err('purchaseDate')}
            clearable
          />

          <View style={styles.group}>
            <TextField
              label={t('form.storage')}
              value={displayStorage(i18n, draft.storageLocation)}
              onChangeText={(v) => set('storageLocation', canonicalStorage(v))}
              placeholder={t('form.storagePlaceholder')}
              maxLength={60}
            />
            <View style={styles.chips}>
              {STORAGE_LOCATIONS.map((l) => (
                <Chip
                  key={l}
                  label={t(`common:storage.${storageLabelKey(l)}`)}
                  selected={draft.storageLocation === l}
                  onPress={() => set('storageLocation', draft.storageLocation === l ? '' : l)}
                />
              ))}
            </View>
          </View>

          <TextField
            label={t('form.notes')}
            value={draft.notes}
            onChangeText={(v) => set('notes', v)}
            multiline
            error={err('notes')}
            maxLength={1000}
          />

          <Card style={styles.group}>
            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <AppText variant="subheading">{t('form.remind')}</AppText>
                {!app.settings.notificationsEnabled ? (
                  <AppText variant="caption" muted>
                    {t('form.remindersOff')}
                  </AppText>
                ) : null}
              </View>
              <Toggle
                accessibilityLabel={t('form.remind')}
                value={draft.remindersEnabled}
                onValueChange={(v) => set('remindersEnabled', v)}
              />
            </View>
            {draft.remindersEnabled ? (
              <ReminderOffsetsPicker
                value={draft.reminderOffsets}
                onChange={(v) => set('reminderOffsets', v)}
                error={err('reminderOffsets')}
              />
            ) : null}
          </Card>
        </Collapsible>

        <ScanProductModal
          visible={scanOpen}
          onClose={() => setScanOpen(false)}
          onUse={applyScanResult}
        />
      </Screen>

      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, spacing.md),
          },
        ]}
      >
        <Button
          testID="save-product"
          title={editing ? t('form.saveChanges') : t('form.save')}
          onPress={() => void submit(false)}
          loading={saving}
        />
        {!editing ? (
          <Button
            title={t('form.saveAnother')}
            variant="ghost"
            onPress={() => void submit(true)}
            disabled={saving}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  shortcuts: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  barcodeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

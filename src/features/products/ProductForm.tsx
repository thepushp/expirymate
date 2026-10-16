import React, { useRef, useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { DateField } from '@/components/DateField';
import { ReminderOffsetsPicker } from '@/components/ReminderOffsetsPicker';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { CATEGORIES, STORAGE_LOCATIONS, UNITS, type Product, type Settings } from '@/domain/types';
import { validateDraft, type FieldErrors, type ProductDraft } from '@/domain/validation';
import { useApp } from '@/features/app/AppProvider';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

function draftFrom(p: Product | undefined, settings: Settings, asNewBatch: boolean): ProductDraft {
  if (!p) {
    return {
      name: '',
      category: '',
      brand: '',
      expiryDate: '',
      purchaseDate: '',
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
    expiryDate: asNewBatch ? '' : p.expiryDate,
    purchaseDate: asNewBatch ? '' : (p.purchaseDate ?? ''),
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
  const existing = id ? app.products.find((p) => p.id === id) : undefined;
  const template = copyFrom ? app.products.find((p) => p.id === copyFrom) : undefined;
  const editing = !!id;

  const [draft, setDraft] = useState<ProductDraft>(() =>
    draftFrom(existing ?? template, app.settings, !!template && !existing),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const submitting = useRef(false);

  if (editing && !existing) {
    return (
      <Screen>
        <AppText variant="heading">Product not found</AppText>
        <AppText muted>It may have been deleted.</AppText>
        <Button title="Go back" onPress={() => router.back()} />
      </Screen>
    );
  }

  const set = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setSavedMessage(null);
    if (errors[key as keyof FieldErrors]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const promptForPermission = () => {
    if (
      app.permission !== 'undetermined' ||
      !app.settings.notificationsEnabled ||
      !draft.remindersEnabled
    )
      return;
    Alert.alert(
      'Get expiry reminders?',
      'ExpiryMate can notify you before items expire. Reminders are created on your phone and work without internet. Nothing is sent anywhere.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Allow notifications', onPress: () => void app.requestNotificationPermission() },
      ],
    );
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
          Alert.alert('Could not save', r.error);
          return;
        }
        router.back();
      } else {
        await app.addProduct(result.value);
        if (another) {
          setDraft((d) => ({ ...d, expiryDate: '', purchaseDate: '', quantity: '', notes: '' }));
          setErrors({});
          setSavedMessage(`Saved "${result.value.name}". Enter the next batch below.`);
        } else {
          router.back();
          promptForPermission();
        }
      }
    } catch (e) {
      console.error('Save failed', e);
      Alert.alert(
        'Could not save',
        'Something went wrong while saving. Your entries are still on screen; please try again.',
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: editing ? 'Edit product' : 'Add product' }} />
      {savedMessage ? (
        <Card accessibilityLiveRegion="polite">
          <AppText>{savedMessage}</AppText>
        </Card>
      ) : null}
      {template && !existing ? (
        <AppText muted>
          Adding another batch of {template.name}. Each batch keeps its own expiry date.
        </AppText>
      ) : null}

      <TextField
        label="Product name"
        required
        value={draft.name}
        onChangeText={(t) => set('name', t)}
        error={errors.name}
        placeholder="e.g. Whole milk"
        returnKeyType="next"
        maxLength={100}
      />

      <View style={styles.group}>
        <AppText variant="label">Category *</AppText>
        <View style={styles.chips}>
          {CATEGORIES.map((c) => (
            <Chip
              key={c.key}
              label={c.label}
              selected={draft.category === c.key}
              onPress={() => set('category', c.key)}
            />
          ))}
        </View>
        {errors.category ? (
          <AppText variant="caption" accessibilityRole="alert" color={colors.danger}>
            {errors.category}
          </AppText>
        ) : null}
      </View>

      <DateField
        testID="expiry-date-field"
        label="Expiry date"
        required
        value={draft.expiryDate}
        onChange={(v) => set('expiryDate', v)}
        error={errors.expiryDate}
        hint="Required in this version. Use the date printed on the package. This is a reminder aid, not a guarantee that a product is safe to use."
      />

      <TextField
        label="Brand"
        value={draft.brand}
        onChangeText={(t) => set('brand', t)}
        error={errors.brand}
        maxLength={100}
      />

      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField
            label="Quantity"
            value={draft.quantity}
            onChangeText={(t) => set('quantity', t)}
            keyboardType="decimal-pad"
            error={errors.quantity}
            placeholder="e.g. 2"
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label="Unit"
            value={draft.unit}
            onChangeText={(t) => set('unit', t)}
            error={errors.unit}
            placeholder="e.g. packets"
            maxLength={20}
          />
        </View>
      </View>
      <View style={styles.chips}>
        {UNITS.map((u) => (
          <Chip
            key={u}
            label={u}
            selected={draft.unit === u}
            onPress={() => set('unit', draft.unit === u ? '' : u)}
          />
        ))}
      </View>
      {draft.quantity.trim() !== '' ? (
        <TextField
          label="Low-stock alert at or below"
          value={draft.lowStockThreshold}
          onChangeText={(t) => set('lowStockThreshold', t)}
          keyboardType="decimal-pad"
          error={errors.lowStockThreshold}
          hint={`Optional. Leave empty to use the default (${app.settings.lowStockThreshold}).`}
        />
      ) : null}

      <DateField
        testID="purchase-date-field"
        label="Purchase date"
        value={draft.purchaseDate}
        onChange={(v) => set('purchaseDate', v)}
        error={errors.purchaseDate}
        clearable
      />

      <View style={styles.group}>
        <TextField
          label="Storage location"
          value={draft.storageLocation}
          onChangeText={(t) => set('storageLocation', t)}
          placeholder="e.g. Refrigerator"
          maxLength={60}
        />
        <View style={styles.chips}>
          {STORAGE_LOCATIONS.map((l) => (
            <Chip
              key={l}
              label={l}
              selected={draft.storageLocation === l}
              onPress={() => set('storageLocation', draft.storageLocation === l ? '' : l)}
            />
          ))}
        </View>
      </View>

      <TextField
        label="Notes"
        value={draft.notes}
        onChangeText={(t) => set('notes', t)}
        multiline
        error={errors.notes}
        maxLength={1000}
      />

      <Card style={styles.group}>
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <AppText variant="subheading">Remind me about this product</AppText>
            {!app.settings.notificationsEnabled ? (
              <AppText variant="caption" muted>
                Reminders are turned off in Settings, so none will be sent for now.
              </AppText>
            ) : null}
          </View>
          <Switch
            accessibilityLabel="Remind me about this product"
            value={draft.remindersEnabled}
            onValueChange={(v) => set('remindersEnabled', v)}
          />
        </View>
        {draft.remindersEnabled ? (
          <ReminderOffsetsPicker
            value={draft.reminderOffsets}
            onChange={(v) => set('reminderOffsets', v)}
            error={errors.reminderOffsets}
          />
        ) : null}
      </Card>

      <View style={styles.group}>
        <Button
          testID="save-product"
          title={editing ? 'Save changes' : 'Save product'}
          onPress={() => void submit(false)}
          loading={saving}
        />
        {!editing ? (
          <Button
            title="Save and add another batch"
            variant="secondary"
            onPress={() => void submit(true)}
            disabled={saving}
          />
        ) : null}
        <Button title="Cancel" variant="ghost" onPress={() => router.back()} disabled={saving} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});

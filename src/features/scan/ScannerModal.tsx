import React, { useCallback, useRef, useState } from 'react';
import { Alert, Image, Linking, Modal, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { AppText } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { normalizeBarcode, SCANNER_FORMATS } from '@/domain/barcode';
import { useApp } from '@/features/app/AppProvider';
import { useFormat } from '@/i18n/useFormat';
import type { LookupFailure, ProductMetadata } from '@/services/lookup/types';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

export interface ScanOutcome {
  /** Canonical barcode (always set, even when the lookup failed). */
  barcode: string;
  /** Provider metadata when found; null means "use the barcode, enter the rest by hand". */
  product: ProductMetadata | null;
}

type Phase =
  | { name: 'scan' }
  | { name: 'looking'; code: string }
  | {
      name: 'found';
      code: string;
      product: ProductMetadata;
      source: 'cache' | 'network';
      stale: boolean;
    }
  | { name: 'notFound'; code: string }
  | { name: 'error'; code: string; reason: LookupFailure };

interface Props {
  visible: boolean;
  onClose: () => void;
  onUse: (outcome: ScanOutcome) => void;
}

export function ScannerModal({ visible, onClose, onUse }: Props) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {visible ? <ScannerBody onClose={onClose} onUse={onUse} /> : null}
    </Modal>
  );
}

function ScannerBody({ onClose, onUse }: Omit<Props, 'visible'>) {
  const { colors } = useTheme();
  const { t } = useTranslation('scan');
  const { t: tc } = useTranslation('common');
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const app = useApp();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>({ name: 'scan' });
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState<string | undefined>();
  const scanLock = useRef(false);
  const requestId = useRef(0);

  const runLookup = useCallback(
    async (code: string, forceRefresh = false) => {
      const id = ++requestId.current;
      setPhase({ name: 'looking', code });
      const result = await app.services.lookup.lookup(code, { forceRefresh });
      if (id !== requestId.current) return; // a newer request replaced this one
      if (result.status === 'found') {
        setPhase({
          name: 'found',
          code,
          product: result.product,
          source: result.source,
          stale: result.stale,
        });
      } else if (result.status === 'not_found') {
        setPhase({ name: 'notFound', code });
      } else {
        setPhase({ name: 'error', code, reason: result.reason });
      }
    },
    [app.services.lookup],
  );

  const rescan = () => {
    requestId.current++;
    scanLock.current = false;
    setManualError(undefined);
    setPhase({ name: 'scan' });
  };

  const onBarcodeScanned = (event: { data: string; type: string }) => {
    if (scanLock.current) return;
    const normalized = normalizeBarcode(event.data, event.type);
    if (!normalized.ok) return; // not a retail product code; keep scanning
    scanLock.current = true;
    void runLookup(normalized.code);
  };

  const submitManual = () => {
    const normalized = normalizeBarcode(manual);
    if (!normalized.ok) {
      setManualError(t(`invalid.${normalized.reason}`));
      return;
    }
    setManualError(undefined);
    scanLock.current = true;
    void runLookup(normalized.code);
  };

  const confirmUse = (code: string, product: ProductMetadata | null) => {
    const existing = app.products
      .filter((p) => p.status === 'active' && p.barcode === code)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    if (existing.length === 0) {
      onUse({ barcode: code, product });
      return;
    }
    Alert.alert(
      t('duplicate.title'),
      t('duplicate.message', {
        count: existing.length,
        dates: existing.map((p) => f.date(p.expiryDate)).join(', '),
      }),
      [
        { text: t('duplicate.cancel'), style: 'cancel' },
        {
          text: t('duplicate.openExisting'),
          onPress: () => {
            onClose();
            router.push({ pathname: '/product/[id]', params: { id: existing[0].id } });
          },
        },
        { text: t('duplicate.addBatch'), onPress: () => onUse({ barcode: code, product }) },
      ],
    );
  };

  const granted = cameraPermission?.granted === true;
  const canAsk = cameraPermission?.canAskAgain !== false;
  const scanning = phase.name === 'scan';

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
          {t('title')}
        </AppText>
        <Button title={t('close')} variant="ghost" onPress={onClose} testID="scanner-close" />
      </View>

      <View style={styles.content}>
        {scanning ? (
          <>
            {granted ? (
              <View style={[styles.cameraWrap, { backgroundColor: colors.camera }]}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: SCANNER_FORMATS }}
                  onBarcodeScanned={onBarcodeScanned}
                />
                <View
                  style={[styles.frame, { borderColor: colors.primary }]}
                  accessibilityLabel={t('frame')}
                  pointerEvents="none"
                />
              </View>
            ) : cameraPermission ? (
              <Card style={styles.gap}>
                <AppText variant="subheading">{t('camera.title')}</AppText>
                <AppText muted>{canAsk ? t('camera.explain') : t('camera.blocked')}</AppText>
                {canAsk ? (
                  <Button
                    title={t('camera.allow')}
                    onPress={() => void requestCameraPermission()}
                  />
                ) : (
                  <Button
                    title={tc('actions.openSettings')}
                    variant="secondary"
                    onPress={() => void Linking.openSettings()}
                  />
                )}
              </Card>
            ) : null}
            {granted ? <AppText muted>{t('instructions')}</AppText> : null}
            <AppText variant="caption" muted>
              {t('formats')}
            </AppText>

            <TextField
              label={t('manual.label')}
              value={manual}
              onChangeText={(v) => {
                setManual(v);
                setManualError(undefined);
              }}
              placeholder={t('manual.placeholder')}
              keyboardType="number-pad"
              error={manualError}
              maxLength={20}
              onSubmitEditing={submitManual}
              returnKeyType="search"
            />
            <Button title={t('manual.lookup')} variant="secondary" onPress={submitManual} />
          </>
        ) : null}

        {phase.name === 'looking' ? (
          <Card style={styles.gap} accessibilityLiveRegion="polite">
            <AppText variant="subheading">{phase.code}</AppText>
            <AppText muted>{t('looking')}</AppText>
          </Card>
        ) : null}

        {phase.name === 'found' ? (
          <Card style={styles.gap} testID="scan-found">
            <AppText variant="subheading" accessibilityRole="header">
              {t('found.title')}
            </AppText>
            <View style={styles.productRow}>
              {phase.product.imageUrl ? (
                <Image
                  source={{ uri: phase.product.imageUrl }}
                  style={[styles.image, { backgroundColor: colors.surfaceAlt }]}
                  accessibilityIgnoresInvertColors
                />
              ) : null}
              <View style={styles.flex}>
                <AppText variant="subheading">{phase.product.name ?? t('found.unnamed')}</AppText>
                {phase.product.brand ? <AppText muted>{phase.product.brand}</AppText> : null}
                {phase.product.packageSize ? (
                  <AppText variant="caption" muted>
                    {t('found.packageSize', { size: phase.product.packageSize })}
                  </AppText>
                ) : null}
                <AppText variant="caption" muted>
                  {phase.code}
                </AppText>
              </View>
            </View>
            {phase.stale ? (
              <AppText variant="caption" color={colors.warning}>
                {t('found.stale')}
              </AppText>
            ) : phase.source === 'cache' ? (
              <AppText variant="caption" muted>
                {t('found.fromCache')}
              </AppText>
            ) : null}
            <AppText variant="caption" muted>
              {t('found.reminder')}
            </AppText>
            <Button
              title={t('found.use')}
              onPress={() => confirmUse(phase.code, phase.product)}
              testID="scan-use"
            />
            <View style={styles.row}>
              <Button
                title={t('found.refresh')}
                variant="secondary"
                style={styles.flex}
                onPress={() => void runLookup(phase.code, true)}
              />
              <Button
                title={t('found.scanAgain')}
                variant="secondary"
                style={styles.flex}
                onPress={rescan}
              />
            </View>
          </Card>
        ) : null}

        {phase.name === 'notFound' ? (
          <Card style={styles.gap} testID="scan-not-found">
            <AppText variant="subheading" accessibilityRole="header">
              {t('notFound.title')}
            </AppText>
            <AppText muted>{t('notFound.message')}</AppText>
            <AppText variant="caption" muted>
              {phase.code}
            </AppText>
            <Button
              title={t('notFound.manual')}
              onPress={() => confirmUse(phase.code, null)}
              testID="scan-manual"
            />
            <Button title={t('found.scanAgain')} variant="secondary" onPress={rescan} />
          </Card>
        ) : null}

        {phase.name === 'error' ? (
          <Card style={styles.gap} testID="scan-error">
            <AppText variant="subheading" accessibilityRole="header">
              {t('error.title')}
            </AppText>
            <AppText>{t(`error.${phase.reason}`)}</AppText>
            <AppText muted>{t('error.keptNote')}</AppText>
            <AppText variant="caption" muted>
              {phase.code}
            </AppText>
            <Button
              title={tc('actions.retry')}
              onPress={() => void runLookup(phase.code, true)}
              testID="scan-retry"
            />
            <Button
              title={t('notFound.manual')}
              variant="secondary"
              onPress={() => confirmUse(phase.code, null)}
              testID="scan-manual"
            />
          </Card>
        ) : null}

        <View style={styles.attribution}>
          <AppText variant="caption" muted>
            {t('attribution')}
          </AppText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg },
  content: { flex: 1, padding: spacing.lg, gap: spacing.md },
  gap: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  cameraWrap: { height: 260, borderRadius: radius.lg, overflow: 'hidden' },
  frame: {
    position: 'absolute',
    left: '10%',
    right: '10%',
    top: '25%',
    bottom: '25%',
    borderWidth: 3,
    borderRadius: radius.md,
  },
  productRow: { flexDirection: 'row', gap: spacing.md },
  image: { width: 72, height: 72, borderRadius: radius.md },
  attribution: { marginTop: 'auto' },
});

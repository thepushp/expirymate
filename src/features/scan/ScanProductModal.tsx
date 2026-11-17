import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Collapsible } from '@/components/Collapsible';
import { AppText } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { normalizeBarcode, SCANNER_FORMATS } from '@/domain/barcode';
import {
  addFrame,
  createAccumulator,
  isStable,
  resolveFrames,
} from '@/domain/expiryScan/accumulate';
import { parseFrame } from '@/domain/expiryScan/parse';
import type { ParsedPackaging } from '@/domain/expiryScan/types';
import { useApp } from '@/features/app/AppProvider';
import { useFormat } from '@/i18n/useFormat';
import { discardTempImage, OcrError, readPackaging } from '@/services/ocr';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';
import { autoScanConfig } from './autoScan';
import { BarcodeCard, type BarcodeLookup } from './BarcodeCard';
import { LiveFindings } from './LiveFindings';
import { ReviewStep } from './ReviewStep';
import {
  applyLookup,
  buildReview,
  toResult,
  type Review,
  type ScanDetails,
  type ScanResult,
} from './scanDetails';

type Phase =
  | { name: 'capture' }
  | { name: 'reading' }
  | { name: 'review'; review: Review; empty: boolean }
  | { name: 'error'; reason: 'failed' | 'unavailable' | 'capture' };

interface Props {
  visible: boolean;
  onClose: () => void;
  onUse: (result: ScanResult) => void;
}

/**
 * One scanner for everything on a package. The live preview reads a barcode by itself (and starts the product
 * lookup in the background); one photo reads the printed dates and batch number, and finds a barcode too if none
 * was seen yet. Everything ends on a single review screen.
 */
export function ScanProductModal({ visible, onClose, onUse }: Props) {
  // The phone's Back button asks the screen inside first: from the review it goes back to the camera.
  const back = useRef<(() => boolean) | null>(null);
  return (
    <Modal
      testID="scan-modal"
      visible={visible}
      animationType="slide"
      onRequestClose={() => {
        if (!back.current?.()) onClose();
      }}
    >
      {visible ? (
        <Body
          onClose={onClose}
          onUse={onUse}
          registerBack={(handler) => {
            back.current = handler;
          }}
        />
      ) : null}
    </Modal>
  );
}

function Body({
  onClose,
  onUse,
  registerBack,
}: Omit<Props, 'visible'> & { registerBack: (handler: (() => boolean) | null) => void }) {
  const { colors } = useTheme();
  const { t } = useTranslation('scan');
  const { t: tc } = useTranslation('common');
  const f = useFormat();
  const router = useRouter();
  const app = useApp();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>({ name: 'capture' });
  const [lookup, setLookup] = useState<BarcodeLookup | null>(null);
  const [torch, setTorch] = useState(false);
  const [live, setLive] = useState<ParsedPackaging | null>(null);
  /** Why hands-free reading stopped: the frame limit (battery) or nothing new left to find. */
  const [pause, setPause] = useState<'battery' | 'idle' | null>(null);
  const paused = pause !== null;
  const [autoOff, setAutoOff] = useState(false);
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState<string | undefined>();
  const camera = useRef<CameraView>(null);
  const busy = useRef(false);
  const requestId = useRef(0);
  const lookupId = useRef(0);
  /** True while a barcode is held, so repeated detections of the same code do nothing. */
  const barcodeLocked = useRef(false);
  /** What the camera frames have agreed on so far. Reset by "Scan again". */
  const acc = useRef(createAccumulator());

  const runLookup = useCallback(
    async (code: string, forceRefresh = false) => {
      const id = ++lookupId.current;
      setLookup({ status: 'looking', code });
      const result = await app.services.lookup.lookup(code, { forceRefresh });
      if (id !== lookupId.current) return; // a newer lookup (or removing the barcode) replaced this one
      if (result.status === 'found') {
        setLookup({
          status: 'found',
          code,
          product: result.product,
          source: result.source,
          stale: result.stale,
        });
      } else if (result.status === 'not_found') {
        setLookup({ status: 'notFound', code });
      } else {
        setLookup({ status: 'error', code, reason: result.reason });
      }
    },
    [app.services.lookup],
  );

  const adoptBarcode = (code: string) => {
    barcodeLocked.current = true;
    void runLookup(code);
  };

  const removeBarcode = () => {
    lookupId.current++;
    barcodeLocked.current = false;
    setLookup(null);
    setManualError(undefined);
  };

  const onBarcodeScanned = (event: { data: string; type: string }) => {
    if (barcodeLocked.current) return;
    const normalized = normalizeBarcode(event.data, event.type);
    if (!normalized.ok) return; // not a retail product code; keep looking
    adoptBarcode(normalized.code);
  };

  const submitManual = () => {
    const normalized = normalizeBarcode(manual);
    if (!normalized.ok) {
      setManualError(t(`invalid.${normalized.reason}`));
      return;
    }
    setManualError(undefined);
    setManual('');
    adoptBarcode(normalized.code);
  };

  /** Shows the review built from everything the frames agreed on. */
  const goReview = (resolved: ParsedPackaging) => {
    const review = buildReview(resolved);
    const empty =
      review.expiry.value === '' &&
      review.expiryOptions.length === 0 &&
      review.manufacturing.value === '' &&
      review.manufacturingOptions.length === 0 &&
      review.otherDates.length === 0 &&
      review.batch.value === '' &&
      review.name.value === '';
    setPhase({ name: 'review', review, empty });
  };

  /** A photo the user chose to take or pick: read it once, add it to what the live frames saw, and review. */
  const read = async (uri: string) => {
    const id = ++requestId.current;
    setPhase({ name: 'reading' });
    try {
      // Also look for a barcode in this photo, unless the live preview already found one.
      const { lines, barcode } = await readPackaging(uri, { findBarcode: !barcodeLocked.current }); // deletes the photo
      if (id !== requestId.current) return;
      if (barcode && !barcodeLocked.current) {
        const normalized = normalizeBarcode(barcode.data, barcode.type);
        if (normalized.ok) adoptBarcode(normalized.code);
      }
      addFrame(acc.current, parseFrame(lines));
      goReview(resolveFrames(acc.current));
    } catch (e) {
      if (id !== requestId.current) return;
      setPhase({ name: 'error', reason: e instanceof OcrError ? e.reason : 'failed' });
    } finally {
      busy.current = false;
    }
  };

  const takePhoto = async () => {
    if (busy.current || !camera.current) return;
    busy.current = true;
    let uri: string;
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.8 });
      uri = photo.uri;
    } catch {
      busy.current = false;
      setPhase({ name: 'error', reason: 'capture' });
      return;
    }
    await read(uri);
  };

  const pickFromGallery = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets?.[0]) {
        busy.current = false;
        return;
      }
      // The picker hands us its own cache copy, which is deleted after reading. The original stays untouched.
      await read(result.assets[0].uri);
    } catch {
      busy.current = false;
      setPhase({ name: 'error', reason: 'failed' });
    }
  };

  const scanAgain = () => {
    requestId.current++;
    busy.current = false;
    acc.current = createAccumulator();
    setLive(null);
    setPause(null);
    setPhase({ name: 'capture' });
  };

  const close = () => {
    requestId.current++;
    lookupId.current++;
    onClose();
  };

  /** Hands the verified result to the form, first asking if this barcode is already in the inventory. */
  const finish = (details: ScanDetails) => {
    const code = lookup?.code ?? null;
    const result: ScanResult = {
      details,
      barcode: code,
      product: lookup?.status === 'found' ? lookup.product : null,
    };
    const existing = code
      ? app.products
          .filter((p) => p.status === 'active' && p.barcode === code)
          .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
      : [];
    if (existing.length === 0) {
      onUse(result);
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
            close();
            router.push({ pathname: '/product/[id]', params: { id: existing[0].id } });
          },
        },
        { text: t('duplicate.addBatch'), onPress: () => onUse(result) },
      ],
    );
  };

  const useBarcodeOnly = () => {
    const empty = buildReview(resolveFrames(createAccumulator()));
    finish(toResult(lookup?.status === 'found' ? applyLookup(empty, lookup.product) : empty));
  };

  const granted = permission?.granted === true;

  // Back from the review returns to the camera (like "Scan again") instead of throwing the review away.
  useEffect(() => {
    registerBack(() => {
      if (phase.name !== 'review') return false;
      scanAgain();
      return true;
    });
    return () => registerBack(null);
  });

  // Hands-free reading: while the camera is up, read a small photo every moment and stop as soon as the
  // expiry date has been seen twice. Blurred frames are outvoted by the clear ones (see accumulate.ts).
  const barcodeFound = lookup?.status === 'found';
  const latest = useRef({ goReview, adoptBarcode, barcodeFound });
  useEffect(() => {
    latest.current = { goReview, adoptBarcode, barcodeFound };
  });
  const scanning = phase.name === 'capture' && granted && !paused && !autoOff;
  useEffect(() => {
    if (!autoScanConfig.enabled || !scanning) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let idle = 0; // frames in a row that found nothing new
    let lastFindings = '';
    const frame = async () => {
      if (cancelled || busy.current || !camera.current) return;
      busy.current = true;
      try {
        const photo = await camera.current.takePictureAsync({
          quality: 0.5,
          skipProcessing: true,
          shutterSound: false,
        });
        if (cancelled) {
          discardTempImage(photo.uri); // the user moved on while the photo was being taken
          return;
        }
        const { lines } = await readPackaging(photo.uri, { findBarcode: false }); // also deletes the photo
        if (cancelled) return;
        failures = 0;
        addFrame(acc.current, parseFrame(lines));
        const resolved = resolveFrames(acc.current);
        setLive(resolved);
        const findings = findingsKey(resolved);
        idle = findings === lastFindings ? idle + 1 : 0;
        lastFindings = findings;
        if (isStable(resolved)) {
          latest.current.goReview(resolved);
        } else if (idle >= autoScanConfig.idleFrames && hasFindings(resolved)) {
          // Everything this pack will give has been read: stop photographing and show it.
          latest.current.goReview(resolved);
        } else if (idle >= autoScanConfig.idleFrames && latest.current.barcodeFound) {
          setPause('idle'); // only the barcode is known and the camera sees nothing else to read
        } else if (acc.current.frames >= autoScanConfig.maxFrames) {
          setPause('battery');
        }
      } catch (e) {
        if (cancelled) return; // the scanner was closed while this frame was still being read
        if (e instanceof OcrError && e.reason === 'unavailable') setAutoOff(true);
        else if (++failures >= autoScanConfig.maxFailures) setAutoOff(true);
      } finally {
        busy.current = false;
      }
    };
    const tick = async () => {
      await frame();
      if (!cancelled) timer = setTimeout(tick, autoScanConfig.intervalMs);
    };
    timer = setTimeout(tick, autoScanConfig.intervalMs);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [scanning]);

  const canAsk = permission?.canAskAgain !== false;
  const lookupProps = {
    onRetry: () => lookup && void runLookup(lookup.code, true),
    onRefresh: () => lookup && void runLookup(lookup.code, true),
    onRemove: removeBarcode,
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
          {phase.name === 'review' ? t('details.review.title') : t('details.title')}
        </AppText>
        <Button title={t('close')} variant="ghost" onPress={close} testID="scan-details-close" />
      </View>

      {phase.name === 'capture' ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {granted ? (
            <View style={[styles.cameraWrap, { backgroundColor: colors.camera }]}>
              <CameraView
                ref={camera}
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torch}
                barcodeScannerSettings={{ barcodeTypes: SCANNER_FORMATS }}
                onBarcodeScanned={onBarcodeScanned}
              />
              <View
                style={[styles.frame, { borderColor: colors.primary }]}
                accessibilityLabel={t('details.frame')}
                pointerEvents="none"
              />
            </View>
          ) : permission ? (
            <Card style={styles.gap}>
              <AppText variant="subheading">{t('details.camera.title')}</AppText>
              <AppText muted>
                {canAsk ? t('details.camera.explain') : t('details.camera.blocked')}
              </AppText>
              {canAsk ? (
                <Button
                  title={t('details.camera.allow')}
                  onPress={() => void requestPermission()}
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

          {lookup ? <BarcodeCard lookup={lookup} showExpiryNote {...lookupProps} /> : null}
          {granted ? (
            <AppText muted accessibilityLiveRegion="polite" testID="scan-hint">
              {pause
                ? t(pause === 'idle' ? 'details.pausedIdle' : 'details.paused')
                : autoScanConfig.enabled && !autoOff
                  ? t('details.instructionsAuto')
                  : t('details.instructions')}
            </AppText>
          ) : null}
          {live ? <LiveFindings parsed={live} /> : null}

          {live && hasFindings(live) ? (
            <Button
              testID="scan-review-now"
              title={t('details.reviewNow')}
              onPress={() => goReview(resolveFrames(acc.current))}
            />
          ) : null}
          {paused ? (
            <Button
              testID="scan-resume"
              title={t('details.resume')}
              variant="secondary"
              onPress={() => {
                acc.current = createAccumulator();
                setPause(null);
              }}
            />
          ) : null}
          {granted ? (
            <Button
              testID="scan-details-capture"
              title={t('details.take')}
              icon="camera-outline"
              variant={live && hasFindings(live) ? 'secondary' : 'primary'}
              onPress={() => void takePhoto()}
            />
          ) : null}
          {lookup && lookup.status !== 'looking' ? (
            <Button
              testID="scan-use-barcode"
              title={t('details.barcodeOnly')}
              variant="secondary"
              onPress={useBarcodeOnly}
            />
          ) : null}
          <View style={styles.row}>
            <Button
              testID="scan-details-gallery"
              title={t('details.gallery')}
              icon="images-outline"
              variant="secondary"
              style={styles.flex}
              onPress={() => void pickFromGallery()}
            />
            {granted ? (
              <Button
                testID="scan-details-torch"
                title={torch ? t('details.lightOff') : t('details.lightOn')}
                icon={torch ? 'flashlight' : 'flashlight-outline'}
                variant="secondary"
                style={styles.flex}
                onPress={() => setTorch((v) => !v)}
              />
            ) : null}
          </View>

          {!lookup ? (
            <Collapsible title={t('details.manualToggle')} testID="manual-barcode-toggle">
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
            </Collapsible>
          ) : null}

          <AppText variant="caption" muted>
            {t('details.privacy')}
          </AppText>
          <AppText variant="caption" muted>
            {t('attribution')}
          </AppText>
        </ScrollView>
      ) : null}

      {phase.name === 'reading' ? (
        <View style={styles.content}>
          <Card
            style={styles.center}
            accessibilityLiveRegion="polite"
            testID="scan-details-reading"
          >
            <ActivityIndicator color={colors.primary} />
            <AppText muted>{t('details.reading')}</AppText>
          </Card>
        </View>
      ) : null}

      {phase.name === 'error' ? (
        <View style={styles.content}>
          <Card style={styles.gap} testID="scan-details-error">
            <AppText variant="subheading" accessibilityRole="header">
              {t('details.error.title')}
            </AppText>
            <AppText>{t(`details.error.${phase.reason}`)}</AppText>
            {phase.reason !== 'unavailable' ? (
              <Button
                testID="scan-details-retry"
                title={t('details.error.retry')}
                onPress={scanAgain}
              />
            ) : null}
            <Button
              testID="scan-details-manual"
              title={t('details.error.manual')}
              variant="secondary"
              onPress={close}
            />
          </Card>
        </View>
      ) : null}

      {phase.name === 'review' ? (
        <ReviewStep
          initial={phase.review}
          empty={phase.empty}
          bottomInset={insets.bottom}
          lookup={lookup}
          onUse={finish}
          onAgain={scanAgain}
          {...lookupProps}
        />
      ) : null}
    </View>
  );
}

/** Whether the frames have found anything worth showing the user. */
function hasFindings(p: ParsedPackaging): boolean {
  return !!(
    p.name ||
    p.brand ||
    p.expiry.length ||
    p.manufacturing.length ||
    p.batch.length ||
    p.unlabeled.length
  );
}

/** What has been read, ignoring how many frames agreed, so "nothing new" can be told from "more votes". */
function findingsKey(p: ParsedPackaging): string {
  return JSON.stringify([
    p.name?.value,
    p.brand?.value,
    p.expiry.map((c) => c.date),
    p.manufacturing.map((c) => c.date),
    p.unlabeled.map((c) => c.date),
    p.batch.map((b) => b.value),
    p.shelfLife && [p.shelfLife.amount, p.shelfLife.unit],
  ]);
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg },
  content: { padding: spacing.lg, gap: spacing.md },
  gap: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  center: { alignItems: 'center', gap: spacing.md },
  cameraWrap: { height: 300, borderRadius: radius.lg, overflow: 'hidden' },
  frame: {
    position: 'absolute',
    left: '8%',
    right: '8%',
    top: '28%',
    bottom: '28%',
    borderWidth: 3,
    borderRadius: radius.md,
  },
});

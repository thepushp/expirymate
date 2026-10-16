import React, { memo, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { radius } from '@/theme';
import { useTheme } from '@/theme/useTheme';

type IconName = keyof typeof Ionicons.glyphMap;

interface Props {
  /** https URL, or null/empty for "no picture". */
  uri: string | null;
  size: number;
  /** Shown when there is no picture or it cannot be loaded. */
  icon?: IconName;
  /** Omit for decorative use (e.g. next to the product name). */
  label?: string;
  /** Label when there is no picture. */
  placeholderLabel?: string;
  /** Label when the picture failed to load. */
  errorLabel?: string;
  testID?: string;
}

/**
 * Loads a remote picture with a consistent placeholder for every failure mode (missing, invalid, offline, HTTP error,
 * slow). The picture is never persisted by the app; the platform image cache handles repeat loads.
 */
function ProductImageBase({
  uri,
  size,
  icon = 'cube-outline',
  label,
  placeholderLabel,
  errorLabel,
  testID,
}: Props) {
  const { colors } = useTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [loadedUri, setLoadedUri] = useState<string | null>(null);

  const url = uri && uri.trim() !== '' ? uri : null;
  const showImage = url !== null && failedUri !== url;
  const loading = showImage && loadedUri !== url;
  const a11yLabel = showImage ? label : url !== null ? errorLabel : placeholderLabel;
  const a11y = {
    accessible: !!a11yLabel,
    accessibilityLabel: a11yLabel,
    accessibilityRole: 'image' as const,
  };

  return (
    <View
      testID={testID}
      {...a11y}
      importantForAccessibility={a11y.accessible ? 'yes' : 'no-hide-descendants'}
      style={[
        styles.box,
        {
          width: size,
          height: size,
          backgroundColor: colors.surfaceAlt,
          borderColor: colors.border,
        },
      ]}
    >
      {!showImage || loading ? (
        <View style={styles.center} testID={testID ? `${testID}-placeholder` : undefined}>
          {loading && size >= 96 ? (
            <ActivityIndicator color={colors.textMuted} />
          ) : (
            <Ionicons name={icon} size={Math.round(size * 0.5)} color={colors.textMuted} />
          )}
        </View>
      ) : null}
      {showImage ? (
        <Image
          testID={testID ? `${testID}-image` : undefined}
          source={{ uri: url, cache: 'force-cache' }}
          resizeMode="cover"
          style={[StyleSheet.absoluteFill, loading ? styles.hidden : null]}
          onLoad={() => setLoadedUri(url)}
          onError={() => setFailedUri(url)}
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </View>
  );
}

export const ProductImage = memo(ProductImageBase);

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
});

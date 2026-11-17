import * as Haptics from 'expo-haptics';

/**
 * Thin wrapper so a missing or unsupported haptics engine never breaks an action.
 * Every function is fire-and-forget.
 */
const safe = (run: () => Promise<void>) => {
  try {
    void run().catch(() => undefined);
  } catch {
    // Haptics are a nicety; ignore platforms that do not support them.
  }
};

export const haptics = {
  /** Light tap for primary buttons and the add button. */
  tap: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Selection tick for chips and toggles. */
  select: () => safe(() => Haptics.selectionAsync()),
  /** A meaningful action completed (saved, marked as consumed). */
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something was thrown away or removed. */
  warning: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};

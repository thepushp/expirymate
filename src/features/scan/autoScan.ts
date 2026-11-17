/**
 * Tuning for hands-free reading. `expo-camera` offers no live video frames, so the scanner takes a small photo
 * every `intervalMs`, reads it on the phone, deletes it, and votes across frames (see domain/expiryScan/accumulate).
 * Tests switch it off (or speed it up) by changing this object.
 */
export const autoScanConfig = {
  enabled: true,
  intervalMs: 1100,
  /** Stops after this many frames to save battery; the user can resume. */
  maxFrames: 40,
  /**
   * Once something has been read, stop after this many frames that found nothing new. Taking photos of a pack
   * that has nothing more to give only wastes battery.
   */
  idleFrames: 8,
  /** Give up on hands-free reading after this many camera failures in a row. */
  maxFailures: 3,
};

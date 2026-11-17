import { File, Paths } from 'expo-file-system';

/**
 * Deletes a picture we were handed, but only if it is one of the app's own temporary copies
 * (camera captures and the picker's cache copies). A photo in the user's gallery is never touched.
 */
export function discardTempImage(uri: string): void {
  try {
    if (!uri.startsWith(Paths.cache.uri)) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Nothing useful to do: the OS clears the cache directory on its own.
  }
}

import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export interface FileService {
  /** Opens the system file picker. Resolves null if the user cancels. */
  pickTextFile(): Promise<{ name: string; text: string } | null>;
  /** Writes a file and opens the share sheet so the user can save it to Files/Drive/etc. */
  exportTextFile(
    name: string,
    content: string,
    mimeType: string,
  ): Promise<'shared' | 'unavailable'>;
}

export function createFileService(): FileService {
  return {
    async pickTextFile() {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', 'application/octet-stream'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || result.assets.length === 0) return null;
      const asset = result.assets[0];
      const text = await new File(asset.uri).text();
      return { name: asset.name, text };
    },
    async exportTextFile(name, content, mimeType) {
      if (!(await Sharing.isAvailableAsync())) return 'unavailable';
      const file = new File(Paths.cache, name);
      if (file.exists) file.delete();
      file.create();
      await file.write(content);
      await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: `Save ${name}` });
      return 'shared';
    },
  };
}

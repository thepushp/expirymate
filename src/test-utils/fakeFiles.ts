import type { FileService } from '@/services/files';

export interface FakeFiles extends FileService {
  nextPick: { name: string; text: string } | null;
  exported: { name: string; content: string; mimeType: string }[];
}

export function createFakeFiles(): FakeFiles {
  const fake: FakeFiles = {
    nextPick: null,
    exported: [],
    async pickTextFile() {
      return fake.nextPick;
    },
    async exportTextFile(name, content, mimeType) {
      fake.exported.push({ name, content, mimeType });
      return 'shared';
    },
  };
  return fake;
}

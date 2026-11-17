import { sanitizeImageUrl, validateDraft, type ProductDraft } from '../validation';

const draft = (imageUrl: string): ProductDraft => ({
  name: 'Milk',
  category: 'food',
  brand: '',
  barcode: '',
  imageUrl,
  expiryDate: '2026-10-20',
  purchaseDate: '',
  manufacturingDate: '',
  batchNumber: '',
  quantity: '',
  unit: '',
  lowStockThreshold: '',
  storageLocation: '',
  notes: '',
  remindersEnabled: true,
  reminderOffsets: [0],
});

describe('sanitizeImageUrl', () => {
  it('keeps well-formed https URLs', () => {
    expect(sanitizeImageUrl('  https://images.openfoodfacts.org/a/b.jpg ')).toBe(
      'https://images.openfoodfacts.org/a/b.jpg',
    );
  });

  it.each([
    '',
    '   ',
    'http://example.com/a.jpg',
    'ftp://example.com/a.jpg',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:image/png;base64,AAAA',
    'https://',
    'https:///x.jpg',
    'not a url',
    'https://example.com/with space.jpg',
    'https://example.com/' + 'a'.repeat(2000),
  ])('rejects %j', (value) => {
    expect(sanitizeImageUrl(value)).toBeNull();
  });

  it('treats null and undefined as no image', () => {
    expect(sanitizeImageUrl(null)).toBeNull();
    expect(sanitizeImageUrl(undefined)).toBeNull();
  });
});

describe('validateDraft imageUrl', () => {
  it('carries a valid URL through and never fails the form because of a bad one', () => {
    const ok = validateDraft(draft('https://img.example/a.jpg'));
    expect(ok.ok && ok.value.imageUrl).toBe('https://img.example/a.jpg');
    const bad = validateDraft(draft('http://img.example/a.jpg'));
    expect(bad.ok && bad.value.imageUrl).toBeNull();
    const none = validateDraft(draft(''));
    expect(none.ok && none.value.imageUrl).toBeNull();
  });
});

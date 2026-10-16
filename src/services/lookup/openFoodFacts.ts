import { normalizeBarcode } from '@/domain/barcode';
import { mapOffCategory } from '@/domain/offCategory';
import type { ProductMetadata, ProductProvider, ProviderResult } from './types';

export const OFF_PROVIDER = 'openfoodfacts';
const BASE_URL = 'https://world.openfoodfacts.org/api/v3/product';
/** Only request what we use; keeps responses small. */
const FIELDS = [
  'code',
  'product_name',
  'brands',
  'image_front_small_url',
  'image_url',
  'quantity',
  'categories_tags',
  'product_type',
].join(',');

export interface OffClientOptions {
  fetchFn?: typeof fetch;
  /** Sent as the User-Agent, as required by Open Food Facts: "AppName/Version (contact)". */
  userAgent: string;
  timeoutMs?: number;
  /** Extra attempts after a transient failure (network, timeout, 5xx). Never used for 404/429/bad input. */
  retries?: number;
  retryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null;

/** Open Food Facts brands are a comma separated list; the first is the primary brand. */
function firstBrand(v: unknown): string | null {
  const t = text(v);
  return t ? t.split(',')[0].trim() || null : null;
}

function parseFound(barcode: string, body: unknown): ProductMetadata | null {
  if (typeof body !== 'object' || body === null) return null;
  const product = (body as { product?: unknown }).product;
  if (typeof product !== 'object' || product === null) return null;
  const p = product as Record<string, unknown>;
  const tags = Array.isArray(p.categories_tags)
    ? p.categories_tags.filter((t): t is string => typeof t === 'string')
    : [];
  const imageUrl = text(p.image_front_small_url) ?? text(p.image_url);
  return {
    barcode,
    provider: OFF_PROVIDER,
    name: text(p.product_name),
    brand: firstBrand(p.brands),
    imageUrl: imageUrl && /^https:\/\//.test(imageUrl) ? imageUrl : null,
    packageSize: text(p.quantity),
    category: mapOffCategory(tags, text(p.product_type)),
    categoryTags: tags.slice(0, 20),
  };
}

type Attempt = ProviderResult & { transient?: boolean };

export function createOpenFoodFactsClient(options: OffClientOptions): ProductProvider {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  const retries = options.retries ?? 1;
  const retryDelayMs = options.retryDelayMs ?? 600;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const inFlight = new Map<string, Promise<ProviderResult>>();

  async function attempt(barcode: string): Promise<Attempt> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(`${BASE_URL}/${barcode}?product_type=all&fields=${FIELDS}`, {
        headers: { 'User-Agent': options.userAgent, Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.status === 404) return { status: 'not_found' };
      if (res.status === 429) return { status: 'error', reason: 'rate_limited' };
      if (res.status >= 500) return { status: 'error', reason: 'server', transient: true };
      if (!res.ok) return { status: 'error', reason: 'bad_response' };
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        return { status: 'error', reason: 'bad_response' };
      }
      const resultId = (body as { result?: { id?: unknown } } | null)?.result?.id;
      if (resultId === 'product_not_found') return { status: 'not_found' };
      if (
        (body as { status?: unknown } | null)?.status === 'failure' &&
        !(body as { product?: unknown }).product
      )
        return { status: 'error', reason: 'bad_response' };
      const product = parseFound(barcode, body);
      return product ? { status: 'found', product } : { status: 'error', reason: 'bad_response' };
    } catch (e) {
      const aborted = controller.signal.aborted || (e as { name?: string })?.name === 'AbortError';
      return { status: 'error', reason: aborted ? 'timeout' : 'network', transient: true };
    } finally {
      clearTimeout(timer);
    }
  }

  async function run(barcode: string): Promise<ProviderResult> {
    let last: Attempt = { status: 'error', reason: 'network' };
    for (let i = 0; i <= retries; i++) {
      last = await attempt(barcode);
      if (!(last.status === 'error' && last.transient) || i === retries) break;
      await sleep(retryDelayMs * (i + 1));
    }
    if (last.status === 'error') return { status: 'error', reason: last.reason };
    return last;
  }

  return {
    lookup(input) {
      const normalized = normalizeBarcode(input);
      if (!normalized.ok) return Promise.resolve({ status: 'error', reason: 'invalid_barcode' });
      const code = normalized.code;
      const existing = inFlight.get(code);
      if (existing) return existing;
      const promise = run(code).finally(() => inFlight.delete(code));
      inFlight.set(code, promise);
      return promise;
    },
  };
}

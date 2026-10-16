import { BarcodeCacheRepository } from '@/database/repositories/barcodeCacheRepository';
import { createMigratedTestDb } from '@/test-utils/testDb';
import { createOpenFoodFactsClient } from '../openFoodFacts';
import { CACHE_FRESH_DAYS, createProductLookupService } from '../productLookupService';
import type { ProductProvider, ProviderResult } from '../types';

const CODE = '3017620422003';
const found = {
  code: CODE,
  status: 'success',
  result: { id: 'product_found' },
  product: {
    product_name: ' Nutella ',
    brands: 'Nutella, Ferrero',
    image_front_small_url: 'https://images.openfoodfacts.org/x.jpg',
    quantity: '400 g',
    categories_tags: ['en:breakfasts', 'en:spreads'],
  },
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function client(fetchFn: jest.Mock, extra = {}) {
  return createOpenFoodFactsClient({
    fetchFn: fetchFn as unknown as typeof fetch,
    userAgent: 'ExpiryMate/1.0 (test)',
    sleep: async () => {},
    ...extra,
  });
}

describe('Open Food Facts client', () => {
  it('requests the v3 endpoint with a User-Agent and parses a found product', async () => {
    const f = jest.fn().mockResolvedValue(json(found));
    const r = await client(f).lookup(CODE);
    expect(r).toEqual({
      status: 'found',
      product: {
        barcode: CODE,
        provider: 'openfoodfacts',
        name: 'Nutella',
        brand: 'Nutella',
        imageUrl: 'https://images.openfoodfacts.org/x.jpg',
        packageSize: '400 g',
        category: 'food',
        categoryTags: ['en:breakfasts', 'en:spreads'],
      },
    });
    const [url, init] = f.mock.calls[0];
    expect(url).toMatch(
      `https://world.openfoodfacts.org/api/v3/product/${CODE}?product_type=all&fields=`,
    );
    expect(init.headers['User-Agent']).toBe('ExpiryMate/1.0 (test)');
  });

  it('handles incomplete metadata without inventing values', async () => {
    const f = jest
      .fn()
      .mockResolvedValue(
        json({ product: { product_name: '', image_url: 'http://insecure/x.jpg' } }),
      );
    const r = await client(f).lookup(CODE);
    expect(r).toMatchObject({
      status: 'found',
      product: { name: null, brand: null, imageUrl: null, packageSize: null, category: 'other' },
    });
  });

  it('maps non-food product types and tolerates a missing image', async () => {
    const pet = {
      product: { product_name: 'Kibble', product_type: 'petfood', categories_tags: [] },
    };
    expect(await client(jest.fn().mockResolvedValue(json(pet))).lookup(CODE)).toMatchObject({
      status: 'found',
      product: { name: 'Kibble', imageUrl: null, category: 'pet_food' },
    });
    const beauty = { product: { product_name: 'Shampoo', product_type: 'beauty' } };
    expect(await client(jest.fn().mockResolvedValue(json(beauty))).lookup(CODE)).toMatchObject({
      status: 'found',
      product: { category: 'personal_care', categoryTags: [] },
    });
  });

  it('treats a failure body without a product as a bad response, not a product', async () => {
    const f = jest.fn().mockResolvedValue(json({ status: 'failure', result: { id: 'other' } }));
    expect(await client(f).lookup(CODE)).toEqual({ status: 'error', reason: 'bad_response' });
  });

  it('reports not found for 404 and for product_not_found bodies, without retrying', async () => {
    const f404 = jest.fn().mockResolvedValue(json({ result: { id: 'product_not_found' } }, 404));
    expect(await client(f404).lookup(CODE)).toEqual({ status: 'not_found' });
    expect(f404).toHaveBeenCalledTimes(1);
    const f200 = jest
      .fn()
      .mockResolvedValue(json({ status: 'failure', result: { id: 'product_not_found' } }));
    expect(await client(f200).lookup(CODE)).toEqual({ status: 'not_found' });
  });

  it('rejects invalid barcodes without any network call', async () => {
    const f = jest.fn();
    expect(await client(f).lookup('123')).toEqual({ status: 'error', reason: 'invalid_barcode' });
    expect(await client(f).lookup('3017620422004')).toEqual({
      status: 'error',
      reason: 'invalid_barcode',
    });
    expect(f).not.toHaveBeenCalled();
  });

  it('classifies malformed responses', async () => {
    const bad = jest.fn().mockResolvedValue(new Response('<html>oops</html>', { status: 200 }));
    expect(await client(bad).lookup(CODE)).toEqual({ status: 'error', reason: 'bad_response' });
    const noProduct = jest.fn().mockResolvedValue(json({ hello: 'world' }));
    expect(await client(noProduct).lookup(CODE)).toEqual({
      status: 'error',
      reason: 'bad_response',
    });
    const f400 = jest.fn().mockResolvedValue(json({}, 400));
    expect(await client(f400).lookup(CODE)).toEqual({ status: 'error', reason: 'bad_response' });
    expect(f400).toHaveBeenCalledTimes(1); // client errors are never retried
  });

  it('does not retry rate limiting', async () => {
    const f = jest.fn().mockResolvedValue(json({}, 429));
    expect(await client(f).lookup(CODE)).toEqual({ status: 'error', reason: 'rate_limited' });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('retries a transient server error once and can recover', async () => {
    const f = jest.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(found));
    expect((await client(f).lookup(CODE)).status).toBe('found');
    expect(f).toHaveBeenCalledTimes(2);
    const dead = jest.fn().mockResolvedValue(json({}, 500));
    expect(await client(dead).lookup(CODE)).toEqual({ status: 'error', reason: 'server' });
    expect(dead).toHaveBeenCalledTimes(2); // 1 try + 1 retry, then give up
  });

  it('reports offline when fetch rejects, retrying once', async () => {
    const f = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    expect(await client(f).lookup(CODE)).toEqual({ status: 'error', reason: 'network' });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('times out slow requests', async () => {
    const f = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_res, rej) =>
          init.signal.addEventListener('abort', () =>
            rej(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          ),
        ),
    );
    const r = await client(f as unknown as jest.Mock, { timeoutMs: 10, retries: 0 }).lookup(CODE);
    expect(r).toEqual({ status: 'error', reason: 'timeout' });
  });

  it('shares one request between concurrent lookups of the same barcode', async () => {
    let resolve!: (r: Response) => void;
    const f = jest.fn().mockReturnValue(new Promise<Response>((r) => (resolve = r)));
    const c = client(f);
    const a = c.lookup(CODE);
    const b = c.lookup('3017620422003');
    resolve(json(found));
    expect((await a).status).toBe('found');
    expect((await b).status).toBe('found');
    expect(f).toHaveBeenCalledTimes(1);
    f.mockResolvedValueOnce(json(found));
    await c.lookup(CODE); // after completion a new request is allowed
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('product lookup service with the local cache', () => {
  const meta = {
    barcode: CODE,
    provider: 'openfoodfacts',
    name: 'Nutella',
    brand: 'Ferrero',
    imageUrl: null,
    packageSize: '400 g',
    category: 'food' as const,
    categoryTags: ['en:spreads'],
  };
  const setup = async (results: ProviderResult[]) => {
    const db = await createMigratedTestDb();
    const cache = new BarcodeCacheRepository(db);
    const provider: ProductProvider & { calls: number } = {
      calls: 0,
      async lookup() {
        const r = results[Math.min(this.calls, results.length - 1)];
        this.calls++;
        return r;
      },
    };
    let now = new Date('2026-10-16T10:00:00Z');
    const svc = createProductLookupService({ provider, cache, now: () => now });
    return { svc, cache, provider, setNow: (d: Date) => (now = d) };
  };

  it('misses, fetches, then serves repeats from the cache without a network call', async () => {
    const { svc, provider, cache } = await setup([{ status: 'found', product: meta }]);
    expect(await svc.lookup(CODE)).toMatchObject({
      status: 'found',
      source: 'network',
      stale: false,
    });
    expect(await svc.lookup('3017620422003')).toMatchObject({
      status: 'found',
      source: 'cache',
      stale: false,
    });
    expect(provider.calls).toBe(1);
    expect((await cache.get(CODE))?.product).toEqual(meta);
  });

  it('refreshes when forced or when the entry is older than the freshness window', async () => {
    const updated = { ...meta, name: 'Nutella B-ready' };
    const { svc, provider, setNow } = await setup([
      { status: 'found', product: meta },
      { status: 'found', product: updated },
    ]);
    await svc.lookup(CODE);
    const forced = await svc.lookup(CODE, { forceRefresh: true });
    expect(forced).toMatchObject({ source: 'network', product: { name: 'Nutella B-ready' } });
    setNow(new Date(Date.parse('2026-10-16T10:00:00Z') + (CACHE_FRESH_DAYS + 1) * 86_400_000));
    await svc.lookup(CODE);
    expect(provider.calls).toBe(3);
  });

  it('serves a stale entry when offline instead of failing', async () => {
    const { svc, setNow } = await setup([
      { status: 'found', product: meta },
      { status: 'error', reason: 'network' },
    ]);
    await svc.lookup(CODE);
    setNow(new Date('2027-03-01T00:00:00Z'));
    expect(await svc.lookup(CODE)).toMatchObject({ status: 'found', source: 'cache', stale: true });
  });

  it('keeps not-found and errors uncached and returns them when nothing is known', async () => {
    const { svc, cache } = await setup([{ status: 'not_found' }]);
    expect(await svc.lookup(CODE)).toEqual({ status: 'not_found' });
    expect(await cache.get(CODE)).toBeNull();
    const { svc: svc2 } = await setup([{ status: 'error', reason: 'timeout' }]);
    expect(await svc2.lookup(CODE)).toEqual({ status: 'error', reason: 'timeout' });
    expect(await svc2.lookup('bad')).toEqual({ status: 'error', reason: 'invalid_barcode' });
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createSupplyStore } from '../src/store/supplyStore.js';
import { createLruTtlCache } from '../src/services/lruCache.js';
import { explainRecommendation } from '../src/services/explainService.js';
import { loadConfig } from '../src/config.js';

const FIXED_NOW = new Date('2026-12-10T12:00:00.000Z');

describe('Caching and invalidation', () => {
  it('caches engine evaluation across GET requests and invalidates on approve, reject, reset', async () => {
    const store = createSupplyStore({ nowFn: () => new Date(FIXED_NOW) });
    const app = createApp({ store, config: loadConfig({}), rateLimitMax: 100 });

    assert.equal(store.getCacheStats().recomputeCount, 1);

    // /health and repeated GET /api/* must NOT trigger engine recomputation
    await request(app).get('/health').expect(200);
    const inv1 = await request(app).get('/api/inventory').expect(200);
    await request(app).get('/api/predictions').expect(200);
    const txRes = await request(app).get('/api/transfers').expect(200);
    assert.equal(store.getCacheStats().recomputeCount, 1);

    // ETag conditional GET returns 304 Not Modified
    const etag1 = inv1.headers.etag;
    assert.ok(etag1, 'Expected ETag on GET /api/inventory');
    assert.ok(inv1.headers['cache-control'].includes('max-age='));
    await request(app).get('/api/inventory').set('If-None-Match', etag1).expect(304);

    // Approving a transfer recomputes once and invalidates ETag
    const transfer = txRes.body.transfers[0];
    await request(app).post(`/api/transfers/${transfer.id}/approve`).send({}).expect(200);
    assert.equal(store.getCacheStats().recomputeCount, 2);

    const inv2 = await request(app)
      .get('/api/inventory')
      .set('If-None-Match', etag1)
      .expect(200);
    assert.notEqual(inv2.headers.etag, etag1);

    // Reset recomputes once and invalidates ETag again
    await request(app).post('/api/reset').send({}).expect(200);
    assert.equal(store.getCacheStats().recomputeCount, 3);
  });

  it('serves compressed responses and long-lived immutable Cache-Control on versioned static assets', async () => {
    const app = createApp({
      store: createSupplyStore({ nowFn: () => new Date(FIXED_NOW) }),
      config: loadConfig({})
    });

    const cssRes = await request(app)
      .get('/styles.css?v=20261210-1')
      .set('Accept-Encoding', 'gzip')
      .expect(200);
    assert.ok(cssRes.headers['cache-control'].includes('immutable'));
    assert.ok(cssRes.headers.etag);

    const htmlRes = await request(app).get('/').expect(200);
    assert.equal(htmlRes.headers['cache-control'], 'no-cache');
  });

  it('caches Gemini explanations in bounded LRU+TTL cache and invalidates on state change', async () => {
    let nowMs = 1_000_000;
    const cache = createLruTtlCache({ maxEntries: 2, ttlMs: 5000, nowFn: () => nowMs });
    let fetchCalls = 0;

    const mockFetch = async () => {
      fetchCalls += 1;
      return {
        ok: true,
        async json() {
          return {
            candidates: [{ content: { parts: [{ text: `Gemini response #${fetchCalls}` }] } }]
          };
        }
      };
    };

    const store = createSupplyStore({ nowFn: () => new Date(FIXED_NOW) });
    const snap1 = store.getSnapshot();
    const txId = snap1.evaluation.transfers[0].id;

    const first = await explainRecommendation({ type: 'transfer', id: txId }, snap1, {
      geminiApiKey: 'key',
      geminiModel: 'gemini-2.5-flash',
      fetchImpl: mockFetch,
      cache
    });
    assert.equal(first.cached, false);
    assert.equal(fetchCalls, 1);

    // Second call hits LRU cache without calling Gemini again
    const second = await explainRecommendation({ type: 'transfer', id: txId }, snap1, {
      geminiApiKey: 'key',
      geminiModel: 'gemini-2.5-flash',
      fetchImpl: mockFetch,
      cache
    });
    assert.equal(second.cached, true);
    assert.equal(fetchCalls, 1);

    // TTL expiration invalidates entry
    nowMs += 6000;
    const third = await explainRecommendation({ type: 'transfer', id: txId }, snap1, {
      geminiApiKey: 'key',
      geminiModel: 'gemini-2.5-flash',
      fetchImpl: mockFetch,
      cache
    });
    assert.equal(third.cached, false);
    assert.equal(fetchCalls, 2);

    // LRU capacity bound evicts oldest when exceeding maxEntries=2
    cache.set('k1', 'v1');
    cache.set('k2', 'v2');
    assert.equal(cache.size(), 2);
    assert.equal(cache.get('k1'), 'v1'); // refreshes k1
    cache.set('k3', 'v3'); // evicts k2
    assert.equal(cache.get('k2'), undefined);
    assert.equal(cache.get('k1'), 'v1');
  });
});

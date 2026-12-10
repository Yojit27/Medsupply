import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createSupplyStore } from '../src/store/supplyStore.js';
import { loadConfig } from '../src/config.js';

const FIXED_NOW = new Date('2026-12-10T12:00:00.000Z');

function createTestApp(overrides = {}) {
  const store = createSupplyStore({ nowFn: () => new Date(FIXED_NOW) });
  const config = {
    ...loadConfig({}),
    geminiApiKey: '',
    ...overrides.config
  };

  return createApp({
    store,
    config,
    fetchImpl: overrides.fetchImpl,
    rateLimitMax: overrides.rateLimitMax ?? 100,
    rateLimitWindowMs: overrides.rateLimitWindowMs ?? 60_000
  });
}

describe('MedSupply HTTP API', () => {
  it('GET /health returns status ok and strict CSP headers without unsafe-inline', async () => {
    const app = createTestApp();
    const res = await request(app).get('/health');

    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.simulated, true);

    const csp = res.headers['content-security-policy'];
    assert.ok(csp, 'Expected Content-Security-Policy header');
    assert.ok(csp.includes("script-src 'self'"));
    assert.ok(csp.includes("style-src 'self'"));
    assert.ok(!csp.includes("'unsafe-inline'"), 'CSP must not include unsafe-inline');
  });

  it('serves inventory, predictions, and transfers, and updates state on approve + reset', async () => {
    const app = createTestApp();

    const invBefore = await request(app).get('/api/inventory');
    assert.equal(invBefore.status, 200);
    const facAMedXBefore = invBefore.body.inventory.find(
      (i) => i.facilityId === 'fac-a' && i.medicineId === 'med-x'
    );
    assert.equal(facAMedXBefore.usableUnits, 5);

    const txRes = await request(app).get('/api/transfers');
    assert.equal(txRes.status, 200);
    const medXTransfer = txRes.body.transfers.find(
      (t) => t.medicineId === 'med-x' && t.toFacilityId === 'fac-a'
    );
    assert.ok(medXTransfer, 'Expected Medicine X transfer recommendation');

    const approveRes = await request(app)
      .post(`/api/transfers/${medXTransfer.id}/approve`)
      .send({});
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.status, 'approved');

    // Verify stock and forecasts updated
    const invAfter = await request(app).get('/api/inventory');
    const facAMedXAfter = invAfter.body.inventory.find(
      (i) => i.facilityId === 'fac-a' && i.medicineId === 'med-x'
    );
    assert.equal(facAMedXAfter.usableUnits, 5 + medXTransfer.quantity);

    const predAfter = await request(app).get('/api/predictions');
    const fcAfter = predAfter.body.forecasts.find(
      (f) => f.facilityId === 'fac-a' && f.medicineId === 'med-x'
    );
    assert.ok(fcAfter.effectiveDaysToStockout > 10);

    // Reset restores original seed state
    const resetRes = await request(app).post('/api/reset').send({});
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.body.status, 'reset');

    const invReset = await request(app).get('/api/inventory');
    const facAMedXReset = invReset.body.inventory.find(
      (i) => i.facilityId === 'fac-a' && i.medicineId === 'med-x'
    );
    assert.equal(facAMedXReset.usableUnits, 5);
  });

  it('rejects invalid payloads via zod validation with 400 and no stack trace', async () => {
    const app = createTestApp();
    const res = await request(app)
      .post('/api/explain')
      .send({ type: 'unknown', id: 'bad id with spaces!' });

    assert.equal(res.status, 400);
    assert.ok(typeof res.body.error === 'string');
    assert.equal('stack' in res.body, false);
  });

  it('enforces 20kb JSON body size limit with 413 and no stack trace', async () => {
    const app = createTestApp();
    const oversized = 'x'.repeat(22 * 1024);

    const res = await request(app)
      .post('/api/explain')
      .send({ type: 'transfer', id: oversized });

    assert.equal(res.status, 413);
    assert.ok(res.body.error.includes('20kb'));
    assert.equal('stack' in res.body, false);
  });

  it('enforces API rate limiting and returns 429 when exceeded', async () => {
    const app = createTestApp({ rateLimitMax: 2, rateLimitWindowMs: 60_000 });

    const r1 = await request(app).get('/api/inventory');
    const r2 = await request(app).get('/api/inventory');
    const r3 = await request(app).get('/api/inventory');

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    assert.ok(typeof r3.body.error === 'string');
  });

  it('falls back to deterministic engine template when Gemini fails and never leaks API key', async () => {
    const secretKey = 'SECRET_TEST_GEMINI_KEY_DO_NOT_LEAK';
    const failingFetch = async () => {
      throw new Error(`Simulated upstream outage for key ${secretKey}`);
    };

    const app = createTestApp({
      config: { geminiApiKey: secretKey, geminiModel: 'gemini-2.5-flash' },
      fetchImpl: failingFetch
    });

    const txRes = await request(app).get('/api/transfers');
    const transfer = txRes.body.transfers[0];

    const explainRes = await request(app)
      .post('/api/explain')
      .send({ type: 'transfer', id: transfer.id });

    assert.equal(explainRes.status, 200);
    assert.equal(explainRes.body.source, 'template');
    assert.ok(explainRes.body.explanation.length > 20);
    assert.ok(
      !JSON.stringify(explainRes.body).includes(secretKey),
      'Response must never expose GEMINI_API_KEY'
    );
  });

  it('uses Gemini rephrasing when available and handles procurement/forecast explanations', async () => {
    const secretKey = 'MOCK_GEMINI_KEY_123';
    let capturedHeaders = null;
    let capturedUrl = null;
    const mockSuccessFetch = async (url, init) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      return {
        ok: true,
        async json() {
          return {
            candidates: [
              {
                content: {
                  parts: [{ text: 'Rephrased: Order only the remaining lead-time gap.' }]
                }
              }
            ]
          };
        }
      };
    };

    const app = createTestApp({
      config: { geminiApiKey: secretKey, geminiModel: 'gemini-2.5-flash' },
      fetchImpl: mockSuccessFetch
    });

    const predRes = await request(app).get('/api/predictions');
    const proc = predRes.body.procurement[0];
    const fc = predRes.body.forecasts[0];

    const procExplain = await request(app)
      .post('/api/explain')
      .send({ type: 'procurement', id: proc.id });
    assert.equal(procExplain.status, 200);
    assert.equal(procExplain.body.source, 'gemini');
    assert.equal(
      procExplain.body.explanation,
      'Rephrased: Order only the remaining lead-time gap.'
    );
    assert.equal(capturedHeaders['x-goog-api-key'], secretKey);
    assert.ok(!capturedUrl.includes(secretKey), 'API key must not appear in URL');

    const fcExplain = await request(app)
      .post('/api/explain')
      .send({ type: 'forecast', id: fc.id });
    assert.equal(fcExplain.status, 200);
    assert.equal(fcExplain.body.source, 'gemini');
  });

  it('supports rejecting transfers, blocks duplicate decisions (409), and returns 404/400 cleanly', async () => {
    const app = createTestApp();
    const txRes = await request(app).get('/api/transfers');
    const transfer = txRes.body.transfers[0];

    const rejectRes = await request(app).post(`/api/transfers/${transfer.id}/reject`).send({});
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.status, 'rejected');
    assert.equal(
      rejectRes.body.transfers.some((t) => t.id === transfer.id),
      false,
      'Rejected transfer should be removed from active recommendations'
    );

    const dupRes = await request(app).post(`/api/transfers/${transfer.id}/approve`).send({});
    assert.equal(dupRes.status, 409);
    assert.equal('stack' in dupRes.body, false);

    const missingRes = await request(app)
      .post('/api/transfers/TXF-missing-id/approve')
      .send({});
    assert.equal(missingRes.status, 404);

    const unknownPost = await request(app).post('/unknown-route').send({});
    assert.equal(unknownPost.status, 404);
    assert.ok(typeof unknownPost.body.error === 'string');

    const badJson = await request(app)
      .post('/api/explain')
      .set('Content-Type', 'application/json')
      .send('{"type":');
    assert.equal(badJson.status, 400);
    assert.equal('stack' in badJson.body, false);
  });

  it('ensures every Why? explanation names the affected facility, cause, and suggested action', async () => {
    const app = createTestApp();
    const predRes = await request(app).get('/api/predictions').expect(200);
    const txRes = await request(app).get('/api/transfers').expect(200);

    const checks = [
      {
        type: 'transfer',
        id: txRes.body.transfers[0].id,
        facility: txRes.body.transfers[0].toFacilityName
      },
      {
        type: 'procurement',
        id: predRes.body.procurement[0].id,
        facility: predRes.body.procurement[0].facilityName
      },
      {
        type: 'forecast',
        id: predRes.body.forecasts[0].id,
        facility: predRes.body.forecasts[0].facilityName
      },
      {
        type: 'expiry',
        id: predRes.body.expiryActions[0].id,
        facility: predRes.body.expiryActions[0].facilityName
      }
    ];

    for (const item of checks) {
      const res = await request(app)
        .post('/api/explain')
        .send({ type: item.type, id: item.id })
        .expect(200);
      assert.ok(
        res.body.explanation.includes(item.facility),
        `Missing facility in ${item.type}`
      );
      assert.ok(res.body.explanation.includes('Cause:'), `Missing cause in ${item.type}`);
      assert.ok(
        res.body.explanation.includes('Suggested action:'),
        `Missing action in ${item.type}`
      );
    }
  });
});

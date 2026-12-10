import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addDaysIso, createSeedData } from '../src/data/seedData.js';
import { evaluateSupplyNetwork } from '../src/engine/index.js';
import { forecastDailyDemand } from '../src/engine/forecast.js';
import { classifyBatches, simulateFefoUsage } from '../src/engine/expiry.js';

const FIXED_NOW = new Date('2026-12-10T12:00:00.000Z');

describe('MedSupply pure engine', () => {
  it('models Facility A (5 units, ~4d) and Facility B (100 units, expiring unused) for Medicine X', () => {
    const seed = createSeedData(FIXED_NOW);
    const result = evaluateSupplyNetwork(seed, FIXED_NOW);

    const facAMedX = result.forecasts.find(
      (f) => f.facilityId === 'fac-a' && f.medicineId === 'med-x'
    );
    const facBMedX = result.forecasts.find(
      (f) => f.facilityId === 'fac-b' && f.medicineId === 'med-x'
    );

    assert.equal(facAMedX.usableUnits, 5);
    assert.ok(
      facAMedX.effectiveDaysToStockout >= 3.5 && facAMedX.effectiveDaysToStockout <= 4.5,
      `Expected Facility A Medicine X runway ~4 days, got ${facAMedX.effectiveDaysToStockout}`
    );
    assert.equal(facAMedX.riskStatus, 'critical');

    assert.equal(facBMedX.usableUnits, 100);
    assert.ok(
      facBMedX.expiringUnusedUnits > 0,
      'Expected Facility B Medicine X to have units expiring unused'
    );

    const medXTransfer = result.transfers.find(
      (t) =>
        t.medicineId === 'med-x' && t.fromFacilityId === 'fac-b' && t.toFacilityId === 'fac-a'
    );
    assert.ok(medXTransfer, 'Expected Medicine X transfer from Facility B to Facility A');
    assert.ok(
      medXTransfer.travelDays < facAMedX.effectiveDaysToStockout,
      'Transfer must arrive before stockout'
    );
    assert.ok(
      medXTransfer.metrics.donorRemainingStock >= medXTransfer.metrics.donorSafetyStock,
      'Donor must keep safety stock'
    );
    assert.equal(
      medXTransfer.batches[0].batchId,
      'BAT-B-MX-01',
      'FEFO picks earliest expiring batch'
    );
  });

  it('handles zero stock cleanly and triggers critical procurement', () => {
    const state = {
      facilities: [{ id: 'fac-a', shortName: 'Facility A' }],
      medicines: [
        {
          id: 'med-1',
          shortName: 'TestMed',
          unit: 'vials',
          supplierLeadTimeDays: 4,
          safetyDays: 7,
          targetCoverageDays: 10
        }
      ],
      travelTimesDays: { 'fac-a': { 'fac-a': 0 } },
      consumptionHistory: {
        'fac-a': { 'med-1': Array(30).fill(2) }
      },
      batches: []
    };

    const result = evaluateSupplyNetwork(state, FIXED_NOW);
    const fc = result.forecasts[0];

    assert.equal(fc.usableUnits, 0);
    assert.equal(fc.effectiveDaysToStockout, 0);
    assert.equal(fc.riskStatus, 'critical');
    assert.equal(result.transfers.length, 0);
    assert.equal(result.procurement.length, 1);
    assert.equal(result.procurement[0].urgency, 'critical');
    assert.equal(result.procurement[0].orderQuantity, 28); // 2 * (4 + 10)
  });

  it('excludes expired batches from usable stock and FEFO consumption', () => {
    const batches = [
      {
        id: 'B-EXP',
        facilityId: 'fac-a',
        medicineId: 'med-1',
        quantity: 25,
        expiryDate: addDaysIso(FIXED_NOW, -2)
      },
      {
        id: 'B-TODAY',
        facilityId: 'fac-a',
        medicineId: 'med-1',
        quantity: 10,
        expiryDate: addDaysIso(FIXED_NOW, 0)
      },
      {
        id: 'B-OK-1',
        facilityId: 'fac-a',
        medicineId: 'med-1',
        quantity: 6,
        expiryDate: addDaysIso(FIXED_NOW, 5)
      },
      {
        id: 'B-OK-2',
        facilityId: 'fac-a',
        medicineId: 'med-1',
        quantity: 12,
        expiryDate: addDaysIso(FIXED_NOW, 30)
      }
    ];

    const classified = classifyBatches(batches, FIXED_NOW);
    assert.equal(classified.expiredUnits, 35);
    assert.equal(classified.usableUnits, 18);
    assert.equal(classified.usableBatches[0].id, 'B-OK-1');

    const fefo = simulateFefoUsage(classified.usableBatches, 1, 14);
    // Consumes 5 units from B-OK-1 in days 0..4; 1 unit of B-OK-1 expires unused on day 5
    assert.equal(fefo.expiringUnusedUnits, 1);
    assert.equal(fefo.effectiveDaysToStockout, 17);
  });

  it('recommends no transfer when no donor has surplus above safety stock or transit is too slow', () => {
    const baseState = {
      facilities: [
        { id: 'fac-a', shortName: 'Facility A' },
        { id: 'fac-b', shortName: 'Facility B' }
      ],
      medicines: [
        {
          id: 'med-1',
          shortName: 'TestMed',
          unit: 'vials',
          supplierLeadTimeDays: 5,
          safetyDays: 7,
          targetCoverageDays: 14
        }
      ],
      travelTimesDays: {
        'fac-a': { 'fac-a': 0, 'fac-b': 2 },
        'fac-b': { 'fac-a': 2, 'fac-b': 0 }
      },
      consumptionHistory: {
        'fac-a': { 'med-1': Array(30).fill(2) }, // safety stock = 14
        'fac-b': { 'med-1': Array(30).fill(2) } // safety stock = 14
      },
      batches: [
        // Facility A has 6 units (3 days)
        {
          id: 'BA-1',
          facilityId: 'fac-a',
          medicineId: 'med-1',
          quantity: 6,
          expiryDate: addDaysIso(FIXED_NOW, 30)
        },
        // Facility B has exactly safety stock (14 units) -> cannot donate
        {
          id: 'BB-1',
          facilityId: 'fac-b',
          medicineId: 'med-1',
          quantity: 14,
          expiryDate: addDaysIso(FIXED_NOW, 30)
        }
      ]
    };

    const noSurplusResult = evaluateSupplyNetwork(baseState, FIXED_NOW);
    assert.equal(noSurplusResult.transfers.length, 0);

    // Even if B has 50 units, if travel time (4d) >= A's runway (3d), transfer cannot arrive in time
    const slowTransitState = {
      ...baseState,
      travelTimesDays: {
        'fac-a': { 'fac-a': 0, 'fac-b': 4 },
        'fac-b': { 'fac-a': 4, 'fac-b': 0 }
      },
      batches: [
        baseState.batches[0],
        {
          id: 'BB-2',
          facilityId: 'fac-b',
          medicineId: 'med-1',
          quantity: 50,
          expiryDate: addDaysIso(FIXED_NOW, 30)
        }
      ]
    };

    const slowResult = evaluateSupplyNetwork(slowTransitState, FIXED_NOW);
    assert.equal(slowResult.transfers.length, 0);
  });

  it('computes weighted moving average with upward trend and handles zero demand', () => {
    const rising = Array.from({ length: 30 }, (_, i) => 1 + i * 0.1);
    const risingForecast = forecastDailyDemand(rising);
    assert.ok(risingForecast.trendPerDay > 0.05);
    assert.ok(risingForecast.dailyDemand > risingForecast.wma);

    const zeroForecast = forecastDailyDemand(Array(30).fill(0));
    assert.equal(zeroForecast.dailyDemand, 0);
    assert.equal(zeroForecast.wma, 0);
  });

  it('rejects transfers when donor batches expire during or immediately upon transit', () => {
    const state = {
      facilities: [
        { id: 'fac-a', shortName: 'Facility A' },
        { id: 'fac-b', shortName: 'Facility B' }
      ],
      medicines: [
        {
          id: 'med-1',
          shortName: 'ShortShelf',
          unit: 'vials',
          supplierLeadTimeDays: 5,
          safetyDays: 7,
          targetCoverageDays: 14
        }
      ],
      travelTimesDays: {
        'fac-a': { 'fac-a': 0, 'fac-b': 2 },
        'fac-b': { 'fac-a': 2, 'fac-b': 0 }
      },
      consumptionHistory: {
        'fac-a': { 'med-1': Array(30).fill(2) }, // 6 units => 3 days > 2d transit
        'fac-b': { 'med-1': Array(30).fill(1) } // safety stock = 7
      },
      batches: [
        {
          id: 'BA-1',
          facilityId: 'fac-a',
          medicineId: 'med-1',
          quantity: 6,
          expiryDate: addDaysIso(FIXED_NOW, 30)
        },
        {
          id: 'BB-SHORT',
          facilityId: 'fac-b',
          medicineId: 'med-1',
          quantity: 40,
          expiryDate: addDaysIso(FIXED_NOW, 2) // expires right on arrival (2 - 2 = 0 < 1)
        }
      ]
    };

    const result = evaluateSupplyNetwork(state, FIXED_NOW);
    assert.equal(result.transfers.length, 0);
  });

  it('sizes procurement orders to the net gap after pending inbound transfers', () => {
    const seed = createSeedData(FIXED_NOW);
    const result = evaluateSupplyNetwork(seed, FIXED_NOW);

    const facAMedXProc = result.procurement.find(
      (p) => p.facilityId === 'fac-a' && p.medicineId === 'med-x'
    );
    assert.ok(facAMedXProc, 'Expected Facility A Medicine X procurement gap');
    assert.equal(facAMedXProc.metrics.inboundTransferUnits, 13);
    assert.equal(
      facAMedXProc.orderQuantity,
      facAMedXProc.metrics.requiredForHorizon - (5 + 13)
    );
  });

  it('enforces route transport capacity limits, flags batch expiry actions, and covers all 3 facilities', () => {
    const seed = createSeedData(FIXED_NOW);
    seed.routeLimits['fac-b']['fac-a'].capacityUnits = 8;
    const capped = evaluateSupplyNetwork(seed, FIXED_NOW);
    const cappedMedX = capped.transfers.find(
      (t) =>
        t.medicineId === 'med-x' && t.fromFacilityId === 'fac-b' && t.toFacilityId === 'fac-a'
    );
    assert.equal(cappedMedX.quantity, 8);
    assert.equal(cappedMedX.transport.capacityUnits, 8);
    assert.equal(cappedMedX.transport.utilizationPct, 100);

    const normal = evaluateSupplyNetwork(createSeedData(FIXED_NOW), FIXED_NOW);
    assert.ok(normal.expiryActions.some((a) => a.actionKey === 'quarantine-dispose'));
    assert.ok(normal.expiryActions.some((a) => a.actionKey === 'transfer'));

    const facilityIdsInRecs = new Set([
      ...normal.transfers.flatMap((t) => [t.fromFacilityId, t.toFacilityId]),
      ...normal.procurement.map((p) => p.facilityId),
      ...normal.expiryActions.map((e) => e.facilityId)
    ]);
    assert.equal(facilityIdsInRecs.has('fac-a'), true);
    assert.equal(facilityIdsInRecs.has('fac-b'), true);
    assert.equal(facilityIdsInRecs.has('fac-c'), true);
  });
});

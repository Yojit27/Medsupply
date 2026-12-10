/**
 * In-memory stateful supply store wrapping the pure simulation seed and engine.
 * Caches computed engine results and recomputes only when state mutates
 * (approve, reject, reset).
 * @module store/supplyStore
 */

import { createSeedData } from '../data/seedData.js';
import { evaluateSupplyNetwork } from '../engine/index.js';

/**
 * Create an HTTP-friendly operational error without leaking internals.
 * @param {number} statusCode - HTTP status code.
 * @param {string} message - Safe client message.
 * @returns {Error & { statusCode: number, expose: boolean }} Error instance.
 */
export function createAppError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.expose = true;
  return err;
}

/**
 * Create a new supply store instance with cached engine evaluation.
 * @param {{ nowFn?: () => Date, evaluator?: typeof evaluateSupplyNetwork }} [options] - Optional clock and engine overrides.
 * @returns {object} Store API.
 */
export function createSupplyStore({
  nowFn = () => new Date(),
  evaluator = evaluateSupplyNetwork
} = {}) {
  let state = createSeedData(nowFn());
  let rejectedTransferIds = new Set();
  let transferHistory = [];
  let transferSeq = 0;
  let version = 1;
  let recomputeCount = 0;
  let evaluation = computeFreshEvaluation();

  function computeFreshEvaluation() {
    recomputeCount += 1;
    return evaluator({ ...state, rejectedTransferIds }, nowFn());
  }

  function findPendingTransfer(transferId) {
    const existingDecision = transferHistory.find((t) => t.id === transferId);
    if (existingDecision) {
      throw createAppError(
        409,
        `Transfer ${transferId} has already been ${existingDecision.status}.`
      );
    }
    const candidate = evaluation.transfers.find((t) => t.id === transferId);
    if (!candidate) {
      throw createAppError(404, `Recommended transfer ${transferId} was not found.`);
    }
    return candidate;
  }

  return {
    /**
     * Return cached engine snapshot without triggering recomputation.
     * @returns {object} Snapshot containing state metadata and cached engine outputs.
     */
    getSnapshot() {
      return {
        version,
        isSimulated: state.isSimulated,
        seed: state.seed,
        generatedAt: state.generatedAt,
        facilities: state.facilities,
        medicines: state.medicines,
        travelTimesDays: state.travelTimesDays,
        batches: state.batches,
        transferHistory,
        evaluation
      };
    },

    /**
     * Return cache statistics (state version and total engine recomputations).
     * @returns {{ version: number, recomputeCount: number }} Cache metrics.
     */
    getCacheStats() {
      return { version, recomputeCount };
    },

    /**
     * Approve a recommended transfer by ID, moving FEFO batches from donor to
     * recipient and invalidating/recomputing cached engine outputs.
     * @param {string} transferId - Recommended transfer identifier.
     * @returns {{ transfer: object, evaluation: object, version: number }} Updated state.
     */
    approveTransfer(transferId) {
      const candidate = findPendingTransfer(transferId);
      transferSeq += 1;

      for (const allocation of candidate.batches) {
        const donorBatch = state.batches.find(
          (b) => b.id === allocation.batchId && b.facilityId === candidate.fromFacilityId
        );
        if (!donorBatch || donorBatch.quantity < allocation.quantity) {
          throw createAppError(
            409,
            `Insufficient stock in batch ${allocation.batchId} to complete transfer.`
          );
        }
        donorBatch.quantity -= allocation.quantity;
        state.batches.push({
          id: `${allocation.batchId}-TX${transferSeq}-${candidate.toFacilityId.toUpperCase()}`,
          facilityId: candidate.toFacilityId,
          medicineId: candidate.medicineId,
          quantity: allocation.quantity,
          expiryDate: allocation.expiryDate
        });
      }

      state.batches = state.batches.filter((b) => b.quantity > 0);
      const approvedRecord = {
        ...candidate,
        status: 'approved',
        decidedAt: nowFn().toISOString()
      };
      transferHistory.unshift(approvedRecord);
      version += 1;
      evaluation = computeFreshEvaluation();
      return { transfer: approvedRecord, evaluation, version };
    },

    /**
     * Reject a recommended transfer by ID and recompute cached recommendations.
     * @param {string} transferId - Recommended transfer identifier.
     * @returns {{ transfer: object, evaluation: object, version: number }} Rejected record and updated state.
     */
    rejectTransfer(transferId) {
      const candidate = findPendingTransfer(transferId);
      rejectedTransferIds.add(transferId);
      const rejectedRecord = {
        ...candidate,
        status: 'rejected',
        decidedAt: nowFn().toISOString()
      };
      transferHistory.unshift(rejectedRecord);
      version += 1;
      evaluation = computeFreshEvaluation();
      return { transfer: rejectedRecord, evaluation, version };
    },

    /**
     * Reset all inventory, transfers, and forecasts back to the fixed seed.
     * @returns {object} Fresh snapshot after reset.
     */
    reset() {
      state = createSeedData(nowFn());
      rejectedTransferIds = new Set();
      transferHistory = [];
      transferSeq = 0;
      version += 1;
      evaluation = computeFreshEvaluation();
      return this.getSnapshot();
    }
  };
}

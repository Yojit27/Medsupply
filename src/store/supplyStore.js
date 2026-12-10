/**
 * In-memory stateful supply store wrapping the pure simulation seed and engine.
 * Supports atomic transfer approval/rejection and full deterministic reset.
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
 * Create a new supply store instance.
 * @param {{ nowFn?: () => Date }} [options] - Optional clock injection for tests.
 * @returns {object} Store API.
 */
export function createSupplyStore({ nowFn = () => new Date() } = {}) {
  let state = createSeedData(nowFn());
  let rejectedTransferIds = new Set();
  let transferHistory = [];
  let transferSeq = 0;
  let evaluation = evaluateSupplyNetwork(
    { ...state, rejectedTransferIds },
    nowFn()
  );

  function recompute() {
    evaluation = evaluateSupplyNetwork(
      { ...state, rejectedTransferIds },
      nowFn()
    );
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
     * Get the current evaluated snapshot and store metadata.
     * @returns {object} Snapshot containing state metadata and engine outputs.
     */
    getSnapshot() {
      return {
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
     * Approve a recommended transfer by ID, moving FEFO batches from donor to
     * recipient and recomputing forecasts, transfers, and procurement.
     * @param {string} transferId - Recommended transfer identifier.
     * @returns {{ transfer: object, evaluation: object }} Updated transfer and evaluation.
     */
    approveTransfer(transferId) {
      const candidate = findPendingTransfer(transferId);
      transferSeq += 1;

      // Move exact FEFO batch allocations from donor to recipient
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
      recompute();

      return {
        transfer: approvedRecord,
        evaluation
      };
    },

    /**
     * Reject a recommended transfer by ID so it is suppressed until reset.
     * @param {string} transferId - Recommended transfer identifier.
     * @returns {{ transfer: object, evaluation: object }} Rejected record and evaluation.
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
      recompute();

      return {
        transfer: rejectedRecord,
        evaluation
      };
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
      recompute();
      return this.getSnapshot();
    }
  };
}

/**
 * MedSupply JSON API routes.
 * @module routes/api
 */

import { Router } from 'express';
import {
  explainBodySchema,
  transferIdParamSchema,
  validateSchema
} from '../middleware/validate.js';
import { explainRecommendation } from '../services/explainService.js';

/**
 * Create the MedSupply API router.
 * @param {{
 *   store: object,
 *   config: object,
 *   fetchImpl?: typeof fetch
 * }} deps - Injected store and configuration.
 * @returns {import('express').Router} Express router.
 */
export function createApiRouter({ store, config, fetchImpl }) {
  const router = Router();

  router.get('/inventory', (_req, res) => {
    const snap = store.getSnapshot();
    res.json({
      isSimulated: snap.isSimulated,
      generatedAt: snap.generatedAt,
      facilities: snap.facilities,
      medicines: snap.medicines,
      travelTimesDays: snap.travelTimesDays,
      kpis: snap.evaluation.kpis,
      inventory: snap.evaluation.inventory
    });
  });

  router.get('/predictions', (_req, res) => {
    const snap = store.getSnapshot();
    res.json({
      isSimulated: snap.isSimulated,
      generatedAt: snap.generatedAt,
      kpis: snap.evaluation.kpis,
      forecasts: snap.evaluation.forecasts,
      procurement: snap.evaluation.procurement
    });
  });

  router.get('/transfers', (_req, res) => {
    const snap = store.getSnapshot();
    res.json({
      isSimulated: snap.isSimulated,
      generatedAt: snap.generatedAt,
      transfers: snap.evaluation.transfers,
      history: snap.transferHistory
    });
  });

  router.post('/transfers/:id/approve', (req, res) => {
    const { id } = validateSchema(transferIdParamSchema, req.params);
    const result = store.approveTransfer(id);
    const snap = store.getSnapshot();

    res.json({
      status: 'approved',
      transfer: result.transfer,
      kpis: result.evaluation.kpis,
      inventory: result.evaluation.inventory,
      forecasts: result.evaluation.forecasts,
      procurement: result.evaluation.procurement,
      transfers: result.evaluation.transfers,
      history: snap.transferHistory
    });
  });

  router.post('/transfers/:id/reject', (req, res) => {
    const { id } = validateSchema(transferIdParamSchema, req.params);
    const result = store.rejectTransfer(id);
    const snap = store.getSnapshot();

    res.json({
      status: 'rejected',
      transfer: result.transfer,
      kpis: result.evaluation.kpis,
      inventory: result.evaluation.inventory,
      forecasts: result.evaluation.forecasts,
      procurement: result.evaluation.procurement,
      transfers: result.evaluation.transfers,
      history: snap.transferHistory
    });
  });

  router.post('/reset', (_req, res) => {
    const snap = store.reset();
    res.json({
      status: 'reset',
      isSimulated: snap.isSimulated,
      generatedAt: snap.generatedAt,
      kpis: snap.evaluation.kpis
    });
  });

  router.post('/explain', async (req, res, next) => {
    try {
      const payload = validateSchema(explainBodySchema, req.body);
      const snap = store.getSnapshot();
      const explanation = await explainRecommendation(payload, snap, {
        geminiApiKey: config.geminiApiKey,
        geminiModel: config.geminiModel,
        fetchImpl
      });
      res.json(explanation);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

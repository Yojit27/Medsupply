/**
 * MedSupply JSON API routes with ETag conditional GET caching and short Cache-Control.
 * @module routes/api
 */

import { Router } from 'express';
import { API_CACHE_MAX_AGE_SECONDS } from '../constants.js';
import {
  explainBodySchema,
  transferIdParamSchema,
  validateSchema
} from '../middleware/validate.js';
import { explainRecommendation } from '../services/explainService.js';

/**
 * Apply ETag and short Cache-Control headers for cached read endpoints;
 * returns true if a 304 Not Modified response was sent.
 * @param {import('express').Request} req - Express request.
 * @param {import('express').Response} res - Express response.
 * @param {string} etag - Weak ETag tied to store version and endpoint.
 * @returns {boolean} Whether 304 was sent.
 */
function handleConditionalGet(req, res, etag) {
  res.set('Cache-Control', `private, max-age=${API_CACHE_MAX_AGE_SECONDS}, must-revalidate`);
  res.set('ETag', etag);

  if (req.headers['if-none-match'] === etag) {
    res.status(304).end();
    return true;
  }
  return false;
}

/**
 * Build full decision payload returned after transfer approval/rejection.
 * @param {string} status - Decision status.
 * @param {object} result - Store decision result.
 * @param {object} snap - Current store snapshot.
 * @returns {object} Response payload.
 */
function buildDecisionPayload(status, result, snap) {
  return {
    status,
    transfer: result.transfer,
    kpis: result.evaluation.kpis,
    inventory: result.evaluation.inventory,
    forecasts: result.evaluation.forecasts,
    procurement: result.evaluation.procurement,
    expiryActions: result.evaluation.expiryActions,
    transfers: result.evaluation.transfers,
    history: snap.transferHistory
  };
}

/**
 * Create the MedSupply API router.
 * @param {{
 *   store: object,
 *   config: object,
 *   fetchImpl?: typeof fetch,
 *   explainCache?: object
 * }} deps - Injected store, config, and optional test doubles.
 * @returns {import('express').Router} Express router.
 */
export function createApiRouter({ store, config, fetchImpl, explainCache }) {
  const router = Router();

  router.get('/inventory', (req, res) => {
    const snap = store.getSnapshot();
    const etag = `W/"inv-v${snap.version}"`;
    if (handleConditionalGet(req, res, etag)) return;

    res.json({
      isSimulated: snap.isSimulated,
      generatedAt: snap.generatedAt,
      facilities: snap.facilities,
      medicines: snap.medicines,
      travelTimesDays: snap.travelTimesDays,
      kpis: snap.evaluation.kpis,
      inventory: snap.evaluation.inventory,
      expiryActions: snap.evaluation.expiryActions
    });
  });

  router.get('/predictions', (req, res) => {
    const snap = store.getSnapshot();
    const etag = `W/"pred-v${snap.version}"`;
    if (handleConditionalGet(req, res, etag)) return;

    res.json({
      isSimulated: snap.isSimulated,
      generatedAt: snap.generatedAt,
      kpis: snap.evaluation.kpis,
      forecasts: snap.evaluation.forecasts,
      procurement: snap.evaluation.procurement,
      expiryActions: snap.evaluation.expiryActions
    });
  });

  router.get('/transfers', (req, res) => {
    const snap = store.getSnapshot();
    const etag = `W/"txf-v${snap.version}"`;
    if (handleConditionalGet(req, res, etag)) return;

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
    res.json(buildDecisionPayload('approved', result, store.getSnapshot()));
  });

  router.post('/transfers/:id/reject', (req, res) => {
    const { id } = validateSchema(transferIdParamSchema, req.params);
    const result = store.rejectTransfer(id);
    res.json(buildDecisionPayload('rejected', result, store.getSnapshot()));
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
        geminiTimeoutMs: config.geminiTimeoutMs,
        fetchImpl,
        cache: explainCache
      });
      res.json(explanation);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

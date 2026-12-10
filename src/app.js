/**
 * Express application factory for MedSupply.
 * Configures security headers (Helmet + strict CSP), body size limits,
 * rate limiting, static frontend serving, API routes, and safe error handling.
 * @module app
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { loadConfig } from './config.js';
import { createSupplyStore } from './store/supplyStore.js';
import { createApiRateLimiter } from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/health.js';
import { createApiRouter } from './routes/api.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');

/**
 * Create a configured Express application instance.
 * @param {{
 *   config?: object,
 *   store?: object,
 *   fetchImpl?: typeof fetch,
 *   rateLimitMax?: number,
 *   rateLimitWindowMs?: number
 * }} [options] - Optional overrides for testing.
 * @returns {import('express').Express} Express app.
 */
export function createApp(options = {}) {
  const config = options.config ?? loadConfig();
  const store = options.store ?? createSupplyStore();
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Strict Helmet + CSP: no 'unsafe-inline' for scripts or styles
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: null
        }
      }
    })
  );

  // Enforce 20kb JSON body size limit
  app.use(express.json({ limit: '20kb' }));

  // Health route (unthrottled for Render readiness probes)
  app.use(createHealthRouter());

  // Rate limit API endpoints (stricter cap on AI explain endpoint)
  const windowMs = options.rateLimitWindowMs ?? config.rateLimitWindowMs;
  const max = options.rateLimitMax ?? config.rateLimitMax;
  const apiLimiter = createApiRateLimiter({ windowMs, max });
  const explainLimiter = createApiRateLimiter({
    windowMs,
    max: Math.min(max, 30)
  });

  app.use('/api/explain', explainLimiter);
  app.use('/api', apiLimiter);
  app.use('/api', createApiRouter({ store, config, fetchImpl: options.fetchImpl }));

  // Serve static frontend files
  app.use(express.static(PUBLIC_DIR));

  // API 404, SPA fallback for browser GET navigation, and JSON 404 for unknown non-GET routes
  app.use(notFoundHandler);
  app.get('*', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  app.use(errorHandler);

  return app;
}

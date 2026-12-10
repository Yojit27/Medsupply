/**
 * Express application factory for MedSupply.
 * Configures gzip compression, Helmet strict CSP, 20kb JSON limit,
 * rate limiting, versioned static asset caching, API routes, and safe errors.
 * @module app
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { EXPLAIN_RATE_LIMIT_MAX, JSON_BODY_LIMIT, STATIC_ASSET_MAX_AGE } from './constants.js';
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
 * Configure Helmet with strict CSP (zero 'unsafe-inline').
 * @returns {import('express').RequestHandler} Helmet middleware.
 */
function createSecurityMiddleware() {
  return helmet({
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
  });
}

/**
 * Configure static file middleware with ETag and long-lived immutable caching
 * for versioned JS/CSS assets, while keeping index.html revalidated.
 * @returns {import('express').RequestHandler} Static middleware.
 */
function createStaticMiddleware() {
  return express.static(PUBLIC_DIR, {
    etag: true,
    maxAge: STATIC_ASSET_MAX_AGE,
    immutable: true,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  });
}

/**
 * Create a configured Express application instance.
 * @param {object} [options] - Optional overrides for testing.
 * @returns {import('express').Express} Express app.
 */
export function createApp(options = {}) {
  const config = options.config ?? loadConfig();
  const store = options.store ?? createSupplyStore();
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(createSecurityMiddleware());
  app.use(compression());

  // Lightweight readiness check with zero engine work
  app.use(createHealthRouter());

  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  const windowMs = options.rateLimitWindowMs ?? config.rateLimitWindowMs;
  const max = options.rateLimitMax ?? config.rateLimitMax;
  app.use(
    '/api/explain',
    createApiRateLimiter({ windowMs, max: Math.min(max, EXPLAIN_RATE_LIMIT_MAX) })
  );
  app.use('/api', createApiRateLimiter({ windowMs, max }));
  app.use(
    '/api',
    createApiRouter({
      store,
      config,
      fetchImpl: options.fetchImpl,
      explainCache: options.explainCache
    })
  );

  app.use(createStaticMiddleware());
  app.use(notFoundHandler);
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });
  app.use(errorHandler);

  return app;
}

/**
 * Health check route for Render and uptime monitors.
 * @module routes/health
 */

import { Router } from 'express';

/**
 * Create the health check router.
 * @returns {import('express').Router} Express router.
 */
export function createHealthRouter() {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'medsupply',
      simulated: true,
      timestamp: new Date().toISOString()
    });
  });

  return router;
}

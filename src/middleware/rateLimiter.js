/**
 * API rate limiter middleware factory.
 * @module middleware/rateLimiter
 */

import rateLimit from 'express-rate-limit';

/**
 * Create an express-rate-limit middleware configured for JSON API endpoints.
 * @param {{ windowMs: number, max: number }} options - Rate limit window and max requests.
 * @returns {import('express').RequestHandler} Express middleware.
 */
export function createApiRateLimiter({ windowMs, max }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many requests. Please wait before retrying.'
    }
  });
}

/**
 * Zod request validation helpers.
 * @module middleware/validate
 */

import { z } from 'zod';
import { createAppError } from '../store/supplyStore.js';

export const transferIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .min(3, 'Transfer ID is required.')
    .max(80, 'Transfer ID is too long.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Transfer ID contains invalid characters.')
});

export const explainBodySchema = z.object({
  type: z.enum(['transfer', 'procurement', 'forecast', 'expiry'], {
    errorMap: () => ({
      message: 'type must be one of: transfer, procurement, forecast, expiry.'
    })
  }),
  id: z
    .string()
    .trim()
    .min(2, 'Recommendation id is required.')
    .max(100, 'Recommendation id is too long.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Recommendation id contains invalid characters.')
});

/**
 * Validate data against a Zod schema, throwing a 400 AppError on failure.
 * @template T
 * @param {import('zod').ZodSchema<T>} schema - Zod schema.
 * @param {unknown} data - Input data to parse.
 * @returns {T} Parsed and validated value.
 */
export function validateSchema(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const message = firstIssue
      ? `${firstIssue.path.join('.') || 'request'}: ${firstIssue.message}`
      : 'Invalid request payload.';
    throw createAppError(400, message);
  }
  return result.data;
}

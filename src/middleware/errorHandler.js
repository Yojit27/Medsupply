/**
 * Centralized Express error-handling and 404 middleware.
 * Never exposes stack traces or internal environment secrets.
 * @module middleware/errorHandler
 */

/**
 * Catch-all handler for unknown API routes.
 * @param {import('express').Request} req - Express request.
 * @param {import('express').Response} res - Express response.
 * @param {import('express').NextFunction} next - Next callback.
 */
export function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'API endpoint not found.' });
    return;
  }
  next();
}

/**
 * Centralized Express error handler returning sanitized JSON errors.
 * @param {Error & { statusCode?: number, status?: number, type?: string, expose?: boolean }} err - Error object.
 * @param {import('express').Request} _req - Express request.
 * @param {import('express').Response} res - Express response.
 * @param {import('express').NextFunction} _next - Next callback.
 */
export function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    res.status(413).json({ error: 'Request payload exceeds 20kb limit.' });
    return;
  }

  if (err instanceof SyntaxError && err?.status === 400 && 'body' in err) {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }

  const statusCode = err?.statusCode || err?.status || 500;
  const safeMessage =
    err?.expose && typeof err.message === 'string'
      ? err.message
      : statusCode >= 500
        ? 'Internal server error.'
        : 'Bad request.';

  res.status(statusCode).json({ error: safeMessage });
}

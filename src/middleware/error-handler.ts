import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../core/errors.js';
import type { Logger } from '../core/logger.js';

/** 404 for any route no module handled. */
export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
};

/** Single place that turns thrown errors into JSON responses. */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    if (res.headersSent) {
      // Mid-stream failure: nothing sensible left to send.
      res.destroy();
      return;
    }
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
      });
      return;
    }
    // Body-parser and similar errors carry an HTTP status.
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) logger.error({ err, path: req.path }, 'Unhandled error');
    res.status(status).json({
      error: { code: status === 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST', message: status === 500 ? 'Internal server error' : String(err.message) },
    });
  };
}

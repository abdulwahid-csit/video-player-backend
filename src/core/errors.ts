/**
 * Application errors carry an HTTP status and a stable machine-readable code. The error
 * middleware turns them into `{ error: { code, message } }` responses.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'BAD_REQUEST', message, details);
  }
}

export class RangeNotSatisfiableError extends AppError {
  constructor(readonly size: number) {
    super(416, 'RANGE_NOT_SATISFIABLE', 'Requested range not satisfiable');
  }
}

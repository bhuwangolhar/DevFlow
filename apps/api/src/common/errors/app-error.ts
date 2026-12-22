import { ERROR_CODES, type ErrorCode } from '@workhub/shared';

export interface AppErrorOptions {
  statusCode: number;
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
  cause?: unknown;
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details: Record<string, unknown>;

  constructor(options: AppErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = 'AppError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details ?? {};
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', details: Record<string, unknown> = {}) {
    super({ statusCode: 404, code: ERROR_CODES.NOT_FOUND, message, details });
    this.name = 'NotFoundError';
  }
}

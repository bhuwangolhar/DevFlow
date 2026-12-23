import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { ValidationError, type ValidationIssue } from '../errors/app-error';

const LOCATIONS = ['params', 'query', 'body'] as const;

export type RequestSchemas = Partial<Record<(typeof LOCATIONS)[number], z.ZodType>>;

export type Validated<S extends RequestSchemas> = {
  [K in keyof S]: S[K] extends z.ZodType ? z.output<S[K]> : never;
};

export type Validator<S extends RequestSchemas> = RequestHandler & {
  data: (req: object) => Validated<S>;
};

export function validate<S extends RequestSchemas>(schemas: S): Validator<S> {
  // Keyed by request object, so entries are garbage-collected with the request.
  const results = new WeakMap<object, Validated<S>>();

  const middleware: RequestHandler = (req, _res, next) => {
    const parsed: Record<string, unknown> = {};
    const issues: ValidationIssue[] = [];

    for (const location of LOCATIONS) {
      const schema = schemas[location];
      if (!schema) continue;
      const input: unknown = req[location];
      const result = schema.safeParse(input);
      if (result.success) {
        parsed[location] = result.data;
      } else {
        issues.push(
          ...result.error.issues.map((issue) => ({
            location,
            path: issue.path.map(String).join('.'),
            message: issue.message,
          })),
        );
      }
    }

    if (issues.length > 0) {
      next(new ValidationError(issues));
      return;
    }
    results.set(req, parsed as Validated<S>);
    next();
  };

  return Object.assign(middleware, {
    data(req: object): Validated<S> {
      const value = results.get(req);
      if (!value) throw new Error('The validate() middleware did not run for this route');
      return value;
    },
  });
}

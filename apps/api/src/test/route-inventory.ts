import express, { type Router } from 'express';
import { vi } from 'vitest';

export interface RouteEntry {
  method: string;
  path: string;
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  handle: { stack?: unknown };
}

/**
 * Every route the app really registers, read from Express itself rather than from a list
 * someone has to remember to update. Mount paths are captured as `app.use` is called.
 */
export function listRoutes(build: () => unknown): RouteEntry[] {
  const use = vi.spyOn(express.application, 'use');
  build();
  const calls = use.mock.calls as unknown as unknown[][];
  use.mockRestore();

  return calls.flatMap(([mount, ...handlers]) => {
    if (typeof mount !== 'string') return [];
    return handlers.flatMap((handler) => {
      const stack = (handler as Partial<Router>).stack as Layer[] | undefined;
      return (stack ?? []).flatMap((layer) => {
        // A nested router would be invisible here, so refuse to carry on.
        if (!layer.route && layer.handle.stack) throw new Error(`Nested router under ${mount}`);
        if (!layer.route) return [];
        const path = `${mount}${layer.route.path}`.replace(/\/$/, '') || '/';
        return Object.keys(layer.route.methods).map((method) => ({
          method: method.toUpperCase(),
          path,
        }));
      });
    });
  });
}

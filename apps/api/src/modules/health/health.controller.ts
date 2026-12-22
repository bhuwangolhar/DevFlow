import type { Request, Response } from 'express';
import type { HealthService } from './health.service';

export function createHealthController(service: HealthService) {
  return {
    liveness: (_req: Request, res: Response): void => {
      res.set('Cache-Control', 'no-store');
      res.status(200).json(service.getLiveness());
    },

    readiness: async (_req: Request, res: Response): Promise<void> => {
      const report = await service.getReadiness();
      res.set('Cache-Control', 'no-store');
      res
        .status(report.ready ? 200 : 503)
        .json({ status: report.ready ? 'ready' : 'not_ready', checks: report.checks });
    },
  };
}

export type HealthController = ReturnType<typeof createHealthController>;

import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { buildSilentLogger, buildTestEnv } from './test/helpers';

const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger() });

describe('API documentation', () => {
  it('documents the public endpoints from the shared schemas', async () => {
    const res = await request(app).get('/api/openapi.json').expect(200);
    const doc = res.body as {
      openapi: string;
      paths: Record<string, unknown>;
      components: { schemas: Record<string, unknown> };
    };
    expect(doc.openapi).toBe('3.1.0');
    expect(Object.keys(doc.paths).sort()).toEqual([
      '/api/health',
      '/api/ready',
      '/api/v1/admin/jobs',
      '/api/v1/admin/jobs/{id}/retry',
      '/api/v1/admin/status',
      '/api/v1/auth/demo',
      '/api/v1/auth/github/callback',
      '/api/v1/auth/github/start',
      '/api/v1/auth/logout',
      '/api/v1/auth/me',
      '/api/v1/auth/refresh',
      '/api/v1/me/tokens',
      '/api/v1/me/tokens/{id}',
      '/api/v1/projects',
      '/api/v1/projects/{projectId}',
      '/api/v1/projects/{projectId}/board',
      '/api/v1/projects/{projectId}/branch-protection',
      '/api/v1/projects/{projectId}/events',
      '/api/v1/projects/{projectId}/issues',
      '/api/v1/projects/{projectId}/issues/duplicates',
      '/api/v1/projects/{projectId}/issues/{number}',
      '/api/v1/projects/{projectId}/issues/{number}/comments',
      '/api/v1/projects/{projectId}/issues/{number}/comments/{commentId}',
      '/api/v1/projects/{projectId}/issues/{number}/duplicates',
      '/api/v1/projects/{projectId}/issues/{number}/move',
      '/api/v1/projects/{projectId}/labels',
      '/api/v1/projects/{projectId}/labels/{labelId}',
      '/api/v1/projects/{projectId}/members',
      '/api/v1/projects/{projectId}/members/{userId}',
      '/api/v1/projects/{projectId}/pulls',
      '/api/v1/projects/{projectId}/pulls/{number}',
      '/api/v1/projects/{projectId}/pulls/{number}/ai-summary',
      '/api/v1/projects/{projectId}/pulls/{number}/ai-summary/regenerate',
      '/api/v1/projects/{projectId}/pulls/{number}/checks',
      '/api/v1/projects/{projectId}/pulls/{number}/close',
      '/api/v1/projects/{projectId}/pulls/{number}/comments',
      '/api/v1/projects/{projectId}/pulls/{number}/comments/{commentId}/resolve',
      '/api/v1/projects/{projectId}/pulls/{number}/comments/{commentId}/unresolve',
      '/api/v1/projects/{projectId}/pulls/{number}/files',
      '/api/v1/projects/{projectId}/pulls/{number}/merge',
      '/api/v1/projects/{projectId}/pulls/{number}/mergeability',
      '/api/v1/projects/{projectId}/pulls/{number}/ready',
      '/api/v1/projects/{projectId}/pulls/{number}/reviews',
      '/api/v1/projects/{projectId}/pulls/{number}/revisions',
      '/api/v1/projects/{projectId}/states',
      '/api/v1/projects/{projectId}/states/{stateId}',
      '/api/v1/projects/{projectId}/webhooks',
      '/api/v1/projects/{projectId}/webhooks/{webhookId}',
      '/api/v1/projects/{projectId}/webhooks/{webhookId}/deliveries',
      '/api/v1/projects/{projectId}/webhooks/{webhookId}/deliveries/{deliveryId}/redeliver',
    ]);
    expect(Object.keys(doc.components.schemas)).toEqual(
      expect.arrayContaining([
        'ErrorResponse',
        'HealthResponse',
        'ReadinessResponse',
        'Session',
        'User',
      ]),
    );
  });

  it('serves Swagger UI', async () => {
    const res = await request(app).get('/api/docs/').expect(200);
    expect(res.text).toContain('swagger-ui');
  });
});

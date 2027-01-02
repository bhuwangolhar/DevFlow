import { OpenApiGeneratorV31, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { registerTokenPaths } from './modules/api-tokens';
import { registerAuthPaths } from './modules/auth';
import { registerEventPaths } from './modules/events';
import { registerHealthPaths } from './modules/health';
import { registerCommentPaths, registerIssuePaths } from './modules/issues';
import { registerProjectPaths } from './modules/projects';
import { registerAdminPaths } from './modules/admin';
import { registerPullPaths } from './modules/pulls';
import { registerWebhookPaths } from './modules/webhooks';

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  registerHealthPaths(registry);
  registerAuthPaths(registry);
  registerTokenPaths(registry);
  registerProjectPaths(registry);
  registerIssuePaths(registry);
  registerCommentPaths(registry);
  registerEventPaths(registry);
  registerPullPaths(registry);
  registerAdminPaths(registry);
  registerWebhookPaths(registry);
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: { title: 'DevFlow API', version: '0.1.0' },
    servers: [{ url: '/' }],
  });
}

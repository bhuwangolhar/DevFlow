import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { errorResponseSchema, sessionSchema, userSchema } from '@devflow/shared';
import { z } from 'zod';
import { jsonContent } from '../../common/openapi/json-content';
import { callbackQuerySchema } from './auth.schemas';

export function registerAuthPaths(registry: OpenAPIRegistry): void {
  const bearer = registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });
  const tags = ['Auth'];
  const failure = (description: string) => ({
    description,
    ...jsonContent(errorResponseSchema),
  });
  const csrf = z.object({ 'X-Requested-With': z.literal('devflow-web') });
  const session = { description: 'Signed in', ...jsonContent(sessionSchema) };

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/github/start',
    tags,
    summary: 'Redirect to GitHub',
    responses: { 302: { description: 'To GitHub' }, 404: failure('Not configured') },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/github/callback',
    tags,
    summary: 'OAuth callback',
    request: { query: callbackQuerySchema },
    responses: { 302: { description: 'To the web app, with ?error= on failure' } },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/demo',
    tags,
    summary: 'Sign in as the demo user',
    request: { headers: csrf },
    responses: { 200: session, 403: failure('Missing header'), 404: failure('Disabled') },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/refresh',
    tags,
    summary: 'Rotate the refresh cookie and get an access token',
    request: { headers: csrf },
    responses: { 200: session, 401: failure('No valid session'), 403: failure('Missing header') },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout',
    tags,
    summary: 'Revoke the session',
    request: { headers: csrf },
    responses: { 204: { description: 'Signed out' }, 403: failure('Missing header') },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/me',
    tags,
    summary: 'Current user',
    security: [{ [bearer.name]: [] }],
    responses: {
      200: { description: 'The user', ...jsonContent(userSchema) },
      401: failure('Not signed in'),
    },
  });
}

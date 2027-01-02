import type { ProjectRole, TokenScope } from '@devflow/shared';

/**
 * Who may call each route. authorization.test.ts compares this with the routes Express
 * really has, so a new route fails the build until someone decides its rule here.
 */
export interface Policy {
  /** 'public': no sign-in. 'user': any signed-in user. A role: that project role or higher. */
  needs: 'public' | 'user' | 'admin' | ProjectRole;
  /** The API token scope that opens the route. Without it, tokens are refused. */
  scope?: TokenScope;
  /** A token is required, and a signed-in session is refused. */
  tokenOnly?: boolean;
}

const open: Policy = { needs: 'public' };
const user: Policy = { needs: 'user' };
/** A login listed in ADMIN_LOGINS. Everyone else is told there is nothing there. */
const admin: Policy = { needs: 'admin' };
const role = (needs: ProjectRole, scope?: TokenScope): Policy => ({
  needs,
  ...(scope && { scope }),
});

const P = '/api/v1/projects/:projectId';
const HOOK = `${P}/webhooks/:webhookId`;
const PULL = `${P}/pulls/:number`;
const ISSUE = `${P}/issues/:number`;

export const ROUTE_POLICY: Record<string, Policy> = {
  'GET //health': open,
  'GET //ready': open,
  'GET /api/health': open,
  'GET /api/ready': open,
  'GET /api/openapi.json': open,
  'GET /api/v1/auth/github/start': open,
  'GET /api/v1/auth/github/callback': open,
  // These three are guarded by the refresh cookie and a custom header: see csrf tests.
  'POST /api/v1/auth/demo': open,
  'POST /api/v1/auth/refresh': open,
  'POST /api/v1/auth/logout': open,
  'GET /api/v1/auth/me': user,

  'GET /api/v1/admin/status': user,
  'GET /api/v1/admin/jobs': admin,
  'POST /api/v1/admin/jobs/:id/retry': admin,

  'GET /api/v1/me/tokens': user,
  'POST /api/v1/me/tokens': user,
  'DELETE /api/v1/me/tokens/:id': user,
  'GET /api/v1/projects': user,
  'POST /api/v1/projects': user,

  [`GET ${P}`]: role('viewer'),
  [`PATCH ${P}`]: role('maintainer'),
  [`GET ${P}/members`]: role('viewer'),
  [`POST ${P}/members`]: role('owner'),
  [`PATCH ${P}/members/:userId`]: role('owner'),
  [`DELETE ${P}/members/:userId`]: role('owner'),
  [`GET ${P}/states`]: role('viewer'),
  [`POST ${P}/states`]: role('maintainer'),
  [`PATCH ${P}/states/:stateId`]: role('maintainer'),
  [`DELETE ${P}/states/:stateId`]: role('maintainer'),
  [`GET ${P}/labels`]: role('viewer'),
  [`POST ${P}/labels`]: role('maintainer'),
  [`PATCH ${P}/labels/:labelId`]: role('maintainer'),
  [`DELETE ${P}/labels/:labelId`]: role('maintainer'),

  [`GET ${P}/branch-protection`]: role('viewer'),
  [`PUT ${P}/branch-protection`]: role('maintainer'),
  [`GET ${P}/events`]: role('viewer'),

  [`GET ${P}/webhooks`]: role('maintainer'),
  [`POST ${P}/webhooks`]: role('maintainer'),
  [`PATCH ${HOOK}`]: role('maintainer'),
  [`DELETE ${HOOK}`]: role('maintainer'),
  [`GET ${HOOK}/deliveries`]: role('maintainer'),
  [`POST ${HOOK}/deliveries/:deliveryId/redeliver`]: role('maintainer'),

  [`GET ${P}/board`]: role('viewer', 'issues:read'),
  [`GET ${P}/issues`]: role('viewer', 'issues:read'),
  [`POST ${P}/issues`]: role('contributor', 'issues:write'),
  [`GET ${ISSUE}`]: role('viewer', 'issues:read'),
  [`PATCH ${ISSUE}`]: role('contributor', 'issues:write'),
  [`POST ${ISSUE}/move`]: role('contributor', 'issues:write'),
  [`GET ${ISSUE}/duplicates`]: role('viewer', 'issues:read'),
  [`POST ${P}/issues/duplicates`]: role('contributor'),
  [`GET ${ISSUE}/comments`]: role('viewer', 'issues:read'),
  [`POST ${ISSUE}/comments`]: role('contributor', 'issues:write'),
  [`PATCH ${ISSUE}/comments/:commentId`]: role('contributor', 'issues:write'),
  [`DELETE ${ISSUE}/comments/:commentId`]: role('contributor', 'issues:write'),

  [`GET ${P}/pulls`]: role('viewer', 'pulls:read'),
  [`POST ${P}/pulls`]: role('contributor', 'pulls:write'),
  [`GET ${PULL}`]: role('viewer', 'pulls:read'),
  [`GET ${PULL}/files`]: role('viewer', 'pulls:read'),
  [`POST ${PULL}/revisions`]: role('contributor', 'pulls:write'),
  [`POST ${PULL}/ready`]: role('contributor', 'pulls:write'),
  [`POST ${PULL}/close`]: role('contributor', 'pulls:write'),
  // No token can merge or spend AI calls: those stay human actions.
  [`POST ${PULL}/merge`]: role('maintainer'),
  [`GET ${PULL}/reviews`]: role('viewer', 'pulls:read'),
  [`POST ${PULL}/reviews`]: role('contributor', 'pulls:write'),
  [`GET ${PULL}/comments`]: role('viewer', 'pulls:read'),
  [`POST ${PULL}/comments`]: role('contributor', 'pulls:write'),
  [`POST ${PULL}/comments/:commentId/resolve`]: role('contributor', 'pulls:write'),
  [`POST ${PULL}/comments/:commentId/unresolve`]: role('contributor', 'pulls:write'),
  [`GET ${PULL}/mergeability`]: role('viewer', 'pulls:read'),
  [`GET ${PULL}/ai-summary`]: role('viewer', 'pulls:read'),
  [`POST ${PULL}/ai-summary/regenerate`]: role('contributor'),
  [`GET ${PULL}/checks`]: role('viewer', 'pulls:read'),
  [`POST ${PULL}/checks`]: { needs: 'contributor', scope: 'checks:write', tokenOnly: true },
};

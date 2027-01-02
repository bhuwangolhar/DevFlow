import type { CreateIssue, ProjectRole } from '@devflow/shared';
import { createIssuesService } from '../../modules/issues';
import { createProjectCatalog } from '../../modules/projects';
import {
  createProtectionService,
  createPullsService,
  createReviewsService,
} from '../../modules/pulls';
import { createUsersService } from '../../modules/users';
import type { Database } from '../client';

const DIFF = `diff --git a/src/auth/session.ts b/src/auth/session.ts
--- a/src/auth/session.ts
+++ b/src/auth/session.ts
@@ -1,6 +1,9 @@
 import { verify } from './token';
 
 export function readSession(header: string | undefined) {
-  const token = header.split(' ')[1];
-  return verify(token);
+  const [scheme, token] = header?.split(' ') ?? [];
+  if (scheme !== 'Bearer' || !token) {
+    return undefined;
+  }
+  return verify(token);
 }
diff --git a/src/auth/session.test.ts b/src/auth/session.test.ts
new file mode 100644
--- /dev/null
+++ b/src/auth/session.test.ts
@@ -0,0 +1,5 @@
+import { readSession } from './session';
+
+test('a missing header is not an error', () => {
+  expect(readSession(undefined)).toBeUndefined();
+});
`;

/** Goes through the services, so numbers, ranks and the activity timeline are real. */
export async function seedSandboxContent(db: Database, projectId: string): Promise<void> {
  const users = createUsersService(db);
  const person = async (login: string) => {
    const user = await users.findDemoByLogin(login);
    if (!user) throw new Error(`Missing demo user ${login}`);
    return user.id;
  };
  const owner = await person('demo-owner');
  const contributor = await person('demo-contributor');
  const maintainer = await person('demo-maintainer');

  const catalog = createProjectCatalog(db);
  const labels = new Map((await catalog.listLabels(projectId)).map((l) => [l.name, l.id]));
  const [, inProgress, done] = await catalog.listStates(projectId);
  const issues = createIssuesService(db);

  const add = (title: string, label: string, extra: Partial<CreateIssue> = {}) =>
    issues.create(projectId, owner, {
      title,
      body: '',
      priority: 'medium',
      assigneeId: null,
      labelIds: [labels.get(label) ?? ''],
      ...extra,
    });

  await add('Add dark mode', 'feature', { priority: 'low' });
  const bug = await add('Request without a token returns 500', 'bug', {
    priority: 'high',
    assigneeId: contributor,
    body: 'Calling any API route **without** an `Authorization` header crashes.\n\nExpected: `401`.',
  });
  const docs = await add('Document the local setup', 'docs', { assigneeId: maintainer });
  const release = await add('Set up continuous integration', 'feature');
  if (inProgress) await issues.update(projectId, owner, bug.number, { stateId: inProgress.id });
  if (done) await issues.update(projectId, owner, release.number, { stateId: done.id });

  // So a visitor sees a merge blocked, then unblocks it with an approval and a passing check.
  await createProtectionService(db).replace(projectId, [
    {
      branchPattern: 'main',
      requiredApprovals: 1,
      requiredCheckNames: ['tests'],
      dismissStaleReviews: true,
      blockOnChangesRequested: true,
    },
  ]);

  const actor = (userId: string, role: ProjectRole) => ({ projectId, userId, role });
  const pull = await createPullsService(db).create(actor(contributor, 'contributor'), {
    title: 'Handle a missing Authorization header',
    body: `Fixes #${String(bug.number)}\n\nReturns no session instead of crashing. See also #${String(docs.number)}.`,
    sourceBranch: 'fix/missing-token',
    isDraft: false,
    diff: DIFF,
  });
  await createReviewsService(db).comment(actor(owner, 'owner'), pull.number, {
    filePath: 'src/auth/session.ts',
    line: 5,
    side: 'right',
    headSha: pull.headSha,
    body: 'Good. Should the scheme check ignore case?',
  });
}

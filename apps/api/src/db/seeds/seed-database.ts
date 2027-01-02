import type { ProjectRole } from '@devflow/shared';
import { createUnitOfWork } from '../../common/unit-of-work';
import { createProjectsRepository, DEFAULT_WORKFLOW_STATES } from '../../modules/projects';
import { createUsersRepository } from '../../modules/users';
import type { Database } from '../client';
import { seedSandboxContent } from './sandbox-content';

const DEMO_MEMBERS: { login: string; displayName: string; role: ProjectRole }[] = [
  { login: 'demo-maintainer', displayName: 'Meera (demo maintainer)', role: 'maintainer' },
  { login: 'demo-contributor', displayName: 'Kabir (demo contributor)', role: 'contributor' },
  { login: 'demo-viewer', displayName: 'Vani (demo viewer)', role: 'viewer' },
];

const LABELS = [
  { name: 'bug', color: '#d73a4a' },
  { name: 'feature', color: '#1d76db' },
  { name: 'docs', color: '#0e8a16' },
];

/** Idempotent: safe to run any number of times. */
export async function seedDatabase(db: Database): Promise<void> {
  const unitOfWork = createUnitOfWork(db);
  const sandbox = await unitOfWork(async (tx) => {
    const usersRepository = createUsersRepository(tx);
    const projectsRepository = createProjectsRepository(tx);

    const owner = await usersRepository.upsertDemoUser({
      login: 'demo-owner',
      displayName: 'Asha (demo owner)',
    });
    const project = await projectsRepository.upsertBySlug({
      ownerId: owner.id,
      slug: 'sandbox',
      name: 'Sandbox',
      description: 'Demo project for trying DevFlow.',
    });

    await projectsRepository.upsertMember(project.id, owner.id, 'owner');
    for (const { role, ...input } of DEMO_MEMBERS) {
      const user = await usersRepository.upsertDemoUser(input);
      await projectsRepository.upsertMember(project.id, user.id, role);
    }

    await projectsRepository.ensureCounter(project.id);
    for (const [position, state] of DEFAULT_WORKFLOW_STATES.entries()) {
      await projectsRepository.addStateIfMissing({ projectId: project.id, position, ...state });
    }
    for (const label of LABELS) {
      await projectsRepository.addLabelIfMissing({ projectId: project.id, ...label });
    }

    const lastNumber = await projectsRepository.lastNumber(project.id);
    return { projectId: project.id, isEmpty: lastNumber === 0 };
  });

  // Only into an empty project, so reseeding never duplicates or overwrites visitors' work.
  if (sandbox.isEmpty) await seedSandboxContent(db, sandbox.projectId);
}

import {
  hasRole,
  type AddMember,
  type AssignableRole,
  type CreateProject,
  type Member,
  type Project,
  type ProjectRole,
  type UpdateProject,
  type User,
  type WorkflowState,
} from '@devflow/shared';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableError,
} from '../../common/errors/app-error';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { createUsersService } from '../users';
import { DEFAULT_WORKFLOW_STATES } from './default-states';
import { createProjectsRepository, type ProjectRow } from './projects.repository';

function toDto(row: ProjectRow, role: ProjectRole): Project {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    defaultBranch: row.defaultBranch,
    repoUrl: row.repoUrl,
    role,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMember(user: User, role: ProjectRole): Member {
  const { id, login, displayName, avatarUrl } = user;
  // No email: other members do not need it.
  return { userId: id, login, displayName, avatarUrl, role };
}

const notFound = () => new NotFoundError('Project not found');

export function createProjectsService(db: Database) {
  const unitOfWork = createUnitOfWork(db);
  const repository = createProjectsRepository(db);
  const usersService = createUsersService(db);

  /** The owner's membership is fixed: every project keeps exactly one owner. */
  async function requireEditableMember(projectId: string, userId: string): Promise<void> {
    const role = await repository.findRole(projectId, userId);
    if (!role) throw new NotFoundError('Member not found');
    if (role === 'owner') throw new UnprocessableError('The owner cannot be changed or removed');
  }

  return {
    /**
     * The one access rule for everything inside a project. Non-members get 404, so they cannot
     * learn that a project exists; members with too low a role get 403.
     */
    async authorize(projectId: string, userId: string, minimum: ProjectRole): Promise<ProjectRole> {
      const role = await repository.findRole(projectId, userId);
      if (!role) throw notFound();
      if (!hasRole(role, minimum)) throw new ForbiddenError(`Requires the ${minimum} role`);
      return role;
    },

    async create(userId: string, input: CreateProject): Promise<Project> {
      return unitOfWork(async (tx) => {
        const projectsTx = createProjectsRepository(tx);
        const project = await projectsTx.insert({ ownerId: userId, ...input });
        if (!project) throw new ConflictError('That slug is already taken');
        await projectsTx.addMember(project.id, userId, 'owner');
        await projectsTx.ensureCounter(project.id);
        for (const [position, state] of DEFAULT_WORKFLOW_STATES.entries()) {
          await projectsTx.addStateIfMissing({ projectId: project.id, position, ...state });
        }
        return toDto(project, 'owner');
      });
    },

    async list(userId: string): Promise<Project[]> {
      const rows = await repository.listForUser(userId);
      return rows.map(({ project, role }) => toDto(project, role));
    },

    async get(projectId: string, userId: string): Promise<Project> {
      const found = await repository.findForUser(projectId, userId);
      if (!found) throw notFound();
      return toDto(found.project, found.role);
    },

    async update(projectId: string, role: ProjectRole, patch: UpdateProject): Promise<Project> {
      // Zod leaves absent keys out, and Drizzle skips undefined values.
      const row = await repository.update(projectId, patch);
      if (!row) throw notFound();
      return toDto(row, role);
    },

    async listStates(projectId: string): Promise<WorkflowState[]> {
      const states = await repository.listStates(projectId);
      return states.map(({ id, name, category, position }) => ({ id, name, category, position }));
    },

    async listMembers(projectId: string): Promise<Member[]> {
      const memberships = await repository.listMembers(projectId);
      const users = await usersService.findByIds(memberships.map((item) => item.userId));
      const byId = new Map(users.map((user) => [user.id, user]));
      return memberships.flatMap(({ userId, role }) => {
        const user = byId.get(userId);
        return user ? [toMember(user, role)] : [];
      });
    },

    async addMember(projectId: string, actorId: string, input: AddMember): Promise<Member> {
      const actor = await usersService.findById(actorId);
      if (!actor) throw new UnauthorizedError();
      // Demo accounts are public. Adding one to a real project would open it to every visitor,
      // so demo users and real users can only add their own kind.
      const user = await usersService.findByLogin(input.login, actor.isDemo);
      if (!user) throw new NotFoundError('No user with that login has signed in');
      if (!(await repository.addMember(projectId, user.id, input.role))) {
        throw new ConflictError('Already a member');
      }
      return toMember(user, input.role);
    },

    async updateMember(projectId: string, userId: string, role: AssignableRole): Promise<Member> {
      await requireEditableMember(projectId, userId);
      await repository.updateRole(projectId, userId, role);
      const user = await usersService.findById(userId);
      if (!user) throw new NotFoundError('Member not found');
      return toMember(user, role);
    },

    async removeMember(projectId: string, userId: string): Promise<void> {
      await requireEditableMember(projectId, userId);
      await repository.removeMember(projectId, userId);
    },
  };
}

export type ProjectsService = ReturnType<typeof createProjectsService>;

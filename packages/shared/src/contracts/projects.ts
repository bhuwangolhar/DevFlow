import { z } from 'zod';
import { ASSIGNABLE_ROLES, PROJECT_ROLES, STATE_CATEGORIES } from '../domain';

const name = z.string().trim().min(1).max(100);
const description = z.string().trim().max(2000);
const defaultBranch = z
  .string()
  .regex(/^[A-Za-z0-9._/-]{1,100}$/, 'letters, numbers, . _ / - only');
// http(s) only: the web app renders this as a link, so javascript: URLs must never be stored.
const repoUrl = z.url({ protocol: /^https?$/ }).max(500);

export const createProjectSchema = z
  .object({
    name,
    slug: z
      .string()
      .min(2)
      .max(50)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'lowercase letters, numbers and single hyphens'),
    description: description.default(''),
    defaultBranch: defaultBranch.default('main'),
    repoUrl: repoUrl.nullable().default(null),
  })
  .meta({ id: 'CreateProject' });

export const updateProjectSchema = z
  .object({ name, description, defaultBranch, repoUrl: repoUrl.nullable() })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'provide at least one field')
  .meta({ id: 'UpdateProject' });

export const projectSchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    name: z.string(),
    description: z.string(),
    defaultBranch: z.string(),
    repoUrl: z.string().nullable(),
    /** The caller's role in this project. */
    role: z.enum(PROJECT_ROLES),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Project' });

export const projectListSchema = z
  .object({ items: z.array(projectSchema) })
  .meta({ id: 'ProjectList' });

export const memberSchema = z
  .object({
    userId: z.uuid(),
    login: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
    role: z.enum(PROJECT_ROLES),
  })
  .meta({ id: 'Member' });

export const memberListSchema = z
  .object({ items: z.array(memberSchema) })
  .meta({ id: 'MemberList' });

export const addMemberSchema = z
  .object({ login: z.string().trim().min(1).max(100), role: z.enum(ASSIGNABLE_ROLES) })
  .meta({ id: 'AddMember' });

export const updateMemberSchema = z
  .object({ role: z.enum(ASSIGNABLE_ROLES) })
  .meta({ id: 'UpdateMember' });

export const workflowStateSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    category: z.enum(STATE_CATEGORIES),
    position: z.number().int(),
  })
  .meta({ id: 'WorkflowState' });

export const workflowStateListSchema = z
  .object({ items: z.array(workflowStateSchema) })
  .meta({ id: 'WorkflowStateList' });

const stateName = z.string().trim().min(1).max(50);
export const createStateSchema = z
  .object({ name: stateName, category: z.enum(STATE_CATEGORIES) })
  .meta({ id: 'CreateWorkflowState' });
// The category is fixed: changing it would silently open or close every issue in the column.
export const updateStateSchema = z
  .object({ name: stateName, position: z.number().int().min(0) })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'provide at least one field')
  .meta({ id: 'UpdateWorkflowState' });

export type CreateState = z.infer<typeof createStateSchema>;
export type UpdateState = z.infer<typeof updateStateSchema>;
export type WorkflowState = z.infer<typeof workflowStateSchema>;
export type CreateProject = z.infer<typeof createProjectSchema>;
export type UpdateProject = z.infer<typeof updateProjectSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Member = z.infer<typeof memberSchema>;
export type AddMember = z.infer<typeof addMemberSchema>;

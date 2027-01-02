export const PROJECT_ROLES = ['owner', 'maintainer', 'contributor', 'viewer'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const STATE_CATEGORIES = ['todo', 'in_progress', 'done'] as const;
export type StateCategory = (typeof STATE_CATEGORIES)[number];

/** A project has exactly one owner, its creator, so "owner" cannot be granted. */
export const ASSIGNABLE_ROLES = ['maintainer', 'contributor', 'viewer'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

const ROLE_RANK: Record<ProjectRole, number> = {
  viewer: 0,
  contributor: 1,
  maintainer: 2,
  owner: 3,
};

export const hasRole = (role: ProjectRole, minimum: ProjectRole): boolean =>
  ROLE_RANK[role] >= ROLE_RANK[minimum];

export const ISSUE_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type IssuePriority = (typeof ISSUE_PRIORITIES)[number];

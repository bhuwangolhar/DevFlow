export const PROJECT_ROLES = ['owner', 'maintainer', 'contributor', 'viewer'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const STATE_CATEGORIES = ['todo', 'in_progress', 'done'] as const;
export type StateCategory = (typeof STATE_CATEGORIES)[number];

import type { PullComment } from '@devflow/shared';

export interface Thread {
  root: PullComment;
  replies: PullComment[];
}

export function toThreads(comments: readonly PullComment[]): Thread[] {
  return comments
    .filter((comment) => comment.parentId === null)
    .map((root) => ({ root, replies: comments.filter((item) => item.parentId === root.id) }));
}

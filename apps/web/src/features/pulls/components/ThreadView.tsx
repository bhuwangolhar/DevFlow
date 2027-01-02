import { useState } from 'react';
import { Markdown } from '@/components/Markdown';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/format';
import { useAddComment, useResolveThread } from '../hooks';
import type { Thread } from '../threads';
import { CommentBox } from './CommentBox';

export function ThreadView({
  projectId,
  number,
  thread,
  canWrite,
  showLocation = false,
}: {
  projectId: string;
  number: string;
  thread: Thread;
  canWrite: boolean;
  showLocation?: boolean;
}) {
  const { root, replies } = thread;
  const reply = useAddComment(projectId, number);
  const resolve = useResolveThread(projectId, number);
  const [replying, setReplying] = useState(false);
  // Resolved threads fold away, and can be opened again.
  const [expanded, setExpanded] = useState(false);
  const resolved = root.resolvedAt !== null;

  return (
    <div className="space-y-2 rounded-lg border bg-card p-3 font-sans text-sm">
      {showLocation && (
        <p className="font-mono text-xs break-all">
          {root.filePath}:{root.line}
          {root.isOutdated && ' · outdated'}
        </p>
      )}
      {resolved && (
        <button
          type="button"
          className="text-xs text-muted-foreground underline"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          Resolved thread by {root.author.displayName}
        </button>
      )}
      {(!resolved || expanded) && (
        <>
          {[root, ...replies].map((comment) => (
            <div key={comment.id}>
              <p className="text-xs text-muted-foreground">
                {comment.author.displayName} · {formatDateTime(comment.createdAt)}
              </p>
              <Markdown>{comment.body}</Markdown>
            </div>
          ))}
          {canWrite &&
            (replying ? (
              <CommentBox
                label="Reply"
                busy={reply.isPending}
                onCancel={() => setReplying(false)}
                onSubmit={(body) =>
                  reply.mutate({ parentId: root.id, body }, { onSuccess: () => setReplying(false) })
                }
              />
            ) : (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setReplying(true)}>
                  Reply
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={resolve.isPending}
                  onClick={() => resolve.mutate({ id: root.id, resolved: !resolved })}
                >
                  {resolved ? 'Unresolve' : 'Resolve'}
                </Button>
              </div>
            ))}
        </>
      )}
    </div>
  );
}

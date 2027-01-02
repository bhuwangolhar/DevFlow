import { createCommentSchema, hasRole, type Comment, type ProjectRole } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ConfirmDelete } from '@/components/ConfirmDelete';
import { Markdown } from '@/components/Markdown';
import { FormRow, Textarea } from '@/components/form-controls';
import { ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/session';
import { formatDateTime } from '@/lib/format';
import type { AutolinkContext } from '@/lib/remark-autolinks';
import { useCommentMutation, useComments } from '../comments';

function CommentForm({
  id,
  label,
  initial = '',
  busy,
  onSubmit,
  onCancel,
}: {
  id: string;
  label: string;
  initial?: string;
  busy: boolean;
  onSubmit: (body: string, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const form = useForm({
    resolver: zodResolver(createCommentSchema),
    defaultValues: { body: initial },
  });

  return (
    <form
      className="space-y-2"
      noValidate
      onSubmit={(event) => {
        void form.handleSubmit(({ body }) => onSubmit(body, () => form.reset({ body: '' })))(event);
      }}
    >
      <FormRow label={label} htmlFor={id} error={form.formState.errors.body?.message}>
        <Textarea id={id} className="min-h-24" {...form.register('body')} />
      </FormRow>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {onCancel ? 'Save' : 'Comment'}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function Comments({
  projectId,
  number,
  role,
  autolinks,
}: {
  projectId: string;
  number: string;
  role: ProjectRole;
  autolinks: AutolinkContext;
}) {
  const { user } = useSession();
  const comments = useComments(projectId, number);
  const change = useCommentMutation(projectId, number);
  const [editing, setEditing] = useState<string | null>(null);
  const canComment = hasRole(role, 'contributor');
  const items = comments.data?.pages.flatMap((page) => page.items) ?? [];

  // The same checks as the API: these only decide which buttons to show.
  const isMine = (comment: Comment) => canComment && comment.author.id === user?.id;
  const canDelete = (comment: Comment) => isMine(comment) || hasRole(role, 'maintainer');

  return (
    <section aria-labelledby="comments-title" className="space-y-3">
      <h2 id="comments-title" className="text-lg font-semibold">
        Comments
      </h2>
      {comments.isPending ? (
        <Loading />
      ) : comments.isError && items.length === 0 ? (
        <ErrorState message={comments.error.message} onRetry={() => void comments.refetch()} />
      ) : items.length === 0 ? (
        <p className="text-muted-foreground">No comments yet.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((comment) => (
            <li key={comment.id} className="space-y-2 rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">
                {comment.author.displayName} · {formatDateTime(comment.createdAt)}
                {comment.editedAt && ' · edited'}
              </p>
              {editing === comment.id ? (
                <CommentForm
                  id={`comment-${comment.id}`}
                  label="Edit comment"
                  initial={comment.body}
                  busy={change.isPending}
                  onCancel={() => setEditing(null)}
                  onSubmit={(body) =>
                    change.mutate(
                      { method: 'PATCH', id: comment.id, body },
                      { onSuccess: () => setEditing(null) },
                    )
                  }
                />
              ) : (
                <>
                  <Markdown autolinks={autolinks}>{comment.body}</Markdown>
                  <div className="flex gap-2">
                    {isMine(comment) && (
                      <Button variant="outline" size="sm" onClick={() => setEditing(comment.id)}>
                        Edit
                      </Button>
                    )}
                    {canDelete(comment) && (
                      <ConfirmDelete
                        name="comment"
                        onConfirm={() => change.mutate({ method: 'DELETE', id: comment.id })}
                      />
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {comments.hasNextPage && (
        <Button
          variant="outline"
          disabled={comments.isFetchingNextPage}
          onClick={() => void comments.fetchNextPage()}
        >
          Load more comments
        </Button>
      )}
      {canComment && (
        <CommentForm
          id="new-comment"
          label="Add a comment (Markdown, @login, #123)"
          busy={change.isPending}
          onSubmit={(body, reset) => change.mutate({ method: 'POST', body }, { onSuccess: reset })}
        />
      )}
    </section>
  );
}

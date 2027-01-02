import { hasRole, type CreateReview, type Pull, type Review } from '@devflow/shared';
import { useState } from 'react';
import { Markdown } from '@/components/Markdown';
import { FormRow, Textarea } from '@/components/form-controls';
import { ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/session';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { formatDateTime } from '@/lib/format';
import { useReviews, useSubmitReview } from '../hooks';

const VERDICTS: Record<Review['state'], string> = {
  approved: 'approved these changes',
  changes_requested: 'requested changes',
  commented: 'reviewed',
  dismissed: 'had a review dismissed',
};

const CHOICES: { value: CreateReview['state']; label: string }[] = [
  { value: 'commented', label: 'Comment' },
  { value: 'approved', label: 'Approve' },
  { value: 'changes_requested', label: 'Request changes' },
];

function ReviewForm({ pull }: { pull: Pull }) {
  const submit = useSubmitReview(useProjectId(), String(pull.number));
  const { user } = useSession();
  const [state, setState] = useState<CreateReview['state']>('commented');
  const [body, setBody] = useState('');
  const own = pull.author.id === user?.id;
  const needsText = state !== 'approved' && !body.trim();

  return (
    <form
      className="space-y-2 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit.mutate(
          { state, body, headSha: pull.headSha },
          {
            onSuccess: () => {
              setBody('');
              setState('commented');
            },
          },
        );
      }}
    >
      <FormRow label="Your review" htmlFor="review-body">
        <Textarea
          id="review-body"
          className="min-h-24"
          maxLength={20_000}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </FormRow>
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="sr-only">Verdict</legend>
        {CHOICES.filter((choice) => !own || choice.value === 'commented').map((choice) => (
          <label key={choice.value} className="flex items-center gap-1">
            <input
              type="radio"
              name="verdict"
              checked={state === choice.value}
              onChange={() => setState(choice.value)}
            />
            {choice.label}
          </label>
        ))}
      </fieldset>
      <Button type="submit" disabled={submit.isPending || needsText}>
        Submit review
      </Button>
    </form>
  );
}

export function ReviewPanel({ pull }: { pull: Pull }) {
  const projectId = useProjectId();
  const role = useProject(projectId).data?.role ?? 'viewer';
  const { data, error, isPending, refetch } = useReviews(projectId, String(pull.number));

  if (isPending) return <Loading />;
  if (!data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  const standing = [
    ...data.summary.approvals.map((entry) => ({ ...entry, text: 'approved' })),
    ...data.summary.changesRequested.map((entry) => ({ ...entry, text: 'requested changes' })),
  ];

  return (
    <section aria-labelledby="reviews-title" className="space-y-3">
      <h2 id="reviews-title" className="text-lg font-semibold">
        Reviews
      </h2>
      {standing.length > 0 && (
        <ul aria-label="Review status" className="rounded-lg border p-3 text-sm">
          {standing.map((entry) => (
            <li key={entry.user.id}>
              {entry.user.displayName} {entry.text}
              {entry.isStale && (
                <span className="text-muted-foreground"> (before the latest changes)</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {data.items.length === 0 && <p className="text-muted-foreground">No reviews yet.</p>}
      {data.items.map((review) => (
        <div key={review.id} className="space-y-1 rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">
            {review.reviewer.displayName} {VERDICTS[review.state]} ·{' '}
            {formatDateTime(review.submittedAt)}
          </p>
          {review.body && <Markdown>{review.body}</Markdown>}
        </div>
      ))}
      {pull.status === 'open' && hasRole(role, 'contributor') && <ReviewForm pull={pull} />}
    </section>
  );
}

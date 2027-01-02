export interface ReviewRecord {
  reviewerId: string;
  state: 'approved' | 'changes_requested' | 'commented' | 'dismissed';
  headSha: string;
}

export interface Standing {
  reviewerId: string;
  isStale: boolean;
}

/**
 * Where each reviewer stands now. Their latest verdict counts; a later plain comment does not
 * take it back, and a dismissed verdict counts for nothing. `reviews` must be oldest first.
 */
export function aggregateReviews(
  reviews: readonly ReviewRecord[],
  headSha: string,
  eligible: ReadonlySet<string>,
) {
  const latest = new Map<string, ReviewRecord>();
  for (const review of reviews) {
    if (review.state !== 'commented') latest.set(review.reviewerId, review);
  }

  const withState = (state: ReviewRecord['state']): Standing[] =>
    [...latest.values()]
      .filter((review) => review.state === state && eligible.has(review.reviewerId))
      .map((review) => ({ reviewerId: review.reviewerId, isStale: review.headSha !== headSha }));

  return {
    approvals: withState('approved'),
    changesRequested: withState('changes_requested'),
    dismissed: withState('dismissed'),
  };
}

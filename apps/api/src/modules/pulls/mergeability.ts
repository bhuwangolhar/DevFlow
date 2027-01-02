import { matchesBranch, type BranchRule, type Mergeability } from '@devflow/shared';
import type { Standing } from './aggregate-reviews';

export type Policy = Omit<BranchRule, 'branchPattern'>;

/** Every rule that matches applies, so the result is the strictest combination of them. */
export function combineRules(rules: readonly BranchRule[], branch: string): Policy {
  const matching = rules.filter((rule) => matchesBranch(rule.branchPattern, branch));
  return {
    requiredApprovals: Math.max(0, ...matching.map((rule) => rule.requiredApprovals)),
    requiredCheckNames: [...new Set(matching.flatMap((rule) => rule.requiredCheckNames))],
    dismissStaleReviews: matching.some((rule) => rule.dismissStaleReviews),
    blockOnChangesRequested: matching.some((rule) => rule.blockOnChangesRequested),
  };
}

export interface MergeFacts {
  isDraft: boolean;
  policy: Policy;
  approvals: readonly Standing[];
  changesRequested: readonly Standing[];
  /** Approvals that a later push dismissed. */
  dismissed: readonly Standing[];
  /** Checks reported for the current head. */
  checks: readonly { name: string; conclusion: string | null }[];
}

/** Pure: everything it needs is passed in, so every combination can be tested. */
export function evaluateMergeability({
  isDraft,
  policy,
  approvals,
  changesRequested,
  dismissed,
  checks,
}: MergeFacts): Mergeability {
  const reasons: Mergeability['reasons'] = [];
  const block = (code: Mergeability['reasons'][number]['code'], message: string) =>
    reasons.push({ code, message });

  if (isDraft) block('DRAFT', 'The pull request is still a draft');

  const counted = approvals.filter((item) => !(policy.dismissStaleReviews && item.isStale));
  if (counted.length < policy.requiredApprovals) {
    block(
      'NEEDS_APPROVALS',
      `${String(counted.length)} of ${String(policy.requiredApprovals)} required approvals`,
    );
    if (counted.length < approvals.length || dismissed.length > 0) {
      block('STALE_REVIEW', 'New changes were pushed after an approval. Review again');
    }
  }

  if (policy.blockOnChangesRequested && changesRequested.length > 0) {
    block('CHANGES_REQUESTED', 'A reviewer has requested changes');
  }

  for (const name of policy.requiredCheckNames) {
    const check = checks.find((item) => item.name === name);
    if (!check?.conclusion) {
      block('CHECK_PENDING', `Waiting for the required check "${name}"`);
    } else if (check.conclusion === 'failure' || check.conclusion === 'cancelled') {
      block('CHECK_FAILED', `The required check "${name}" did not pass`);
    }
  }

  return { mergeable: reasons.length === 0, reasons };
}

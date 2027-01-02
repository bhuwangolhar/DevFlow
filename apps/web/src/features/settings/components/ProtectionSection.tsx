import { branchProtectionSchema, type BranchRule } from '@devflow/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';

/** Check names are typed as one comma-separated line. */
interface Draft extends Omit<BranchRule, 'requiredCheckNames'> {
  key: string;
  checks: string;
}

const toDraft = ({ requiredCheckNames, ...rule }: BranchRule): Draft => ({
  ...rule,
  key: crypto.randomUUID(),
  checks: requiredCheckNames.join(', '),
});

const toRule = ({ key: _key, checks, ...rule }: Draft): BranchRule => ({
  ...rule,
  requiredCheckNames: checks
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean),
});

function RulesForm({
  projectId,
  initial,
  canEdit,
}: {
  projectId: string;
  initial: BranchRule[];
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [rules, setRules] = useState(() => initial.map(toDraft));
  const save = useMutation({
    mutationFn: (body: { rules: BranchRule[] }) =>
      api.request(`/v1/projects/${projectId}/branch-protection`, {
        method: 'PUT',
        body,
        schema: branchProtectionSchema,
      }),
    onSuccess: () => toast.add({ title: 'Rules saved', type: 'success' }),
    onError: (error) => toast.add({ title: error.message, type: 'error' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', projectId] }),
  });

  const change = (key: string, patch: Partial<Draft>) =>
    setRules((old) => old.map((rule) => (rule.key === key ? { ...rule, ...patch } : rule)));

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = branchProtectionSchema.safeParse({ rules: rules.map(toRule) });
        if (parsed.success) save.mutate(parsed.data);
        else {
          toast.add({ title: parsed.error.issues[0]?.message ?? 'Check the rules', type: 'error' });
        }
      }}
    >
      {rules.length === 0 && <p className="text-muted-foreground">No rules: anything can merge.</p>}
      {rules.map((rule) => (
        <fieldset key={rule.key} disabled={!canEdit} className="space-y-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">Rule</legend>
          <label className="block text-sm">
            Branch pattern (* matches anything)
            <Input
              value={rule.branchPattern}
              onChange={(e) => change(rule.key, { branchPattern: e.target.value })}
            />
          </label>
          <label className="block text-sm">
            Required approvals
            <Input
              type="number"
              min={0}
              max={6}
              value={rule.requiredApprovals}
              onChange={(e) => change(rule.key, { requiredApprovals: Number(e.target.value) })}
            />
          </label>
          <label className="block text-sm">
            Required checks (comma-separated)
            <Input
              value={rule.checks}
              onChange={(e) => change(rule.key, { checks: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rule.dismissStaleReviews}
              onChange={(e) => change(rule.key, { dismissStaleReviews: e.target.checked })}
            />
            Dismiss approvals when new changes are pushed
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rule.blockOnChangesRequested}
              onChange={(e) => change(rule.key, { blockOnChangesRequested: e.target.checked })}
            />
            Block while changes are requested
          </label>
          {canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRules((old) => old.filter((item) => item.key !== rule.key))}
            >
              Remove rule
            </Button>
          )}
        </fieldset>
      ))}
      {canEdit && (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setRules((old) => [
                ...old,
                toDraft({
                  branchPattern: 'main',
                  requiredApprovals: 1,
                  requiredCheckNames: [],
                  dismissStaleReviews: true,
                  blockOnChangesRequested: true,
                }),
              ])
            }
          >
            Add rule
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Save rules
          </Button>
        </div>
      )}
    </form>
  );
}

export function ProtectionSection({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const rules = useQuery({
    queryKey: ['projects', projectId, 'branch-protection'],
    queryFn: ({ signal }) =>
      api.request(`/v1/projects/${projectId}/branch-protection`, {
        schema: branchProtectionSchema,
        signal,
      }),
  });

  return (
    <section aria-labelledby="protection-title" className="space-y-2">
      <h2 id="protection-title" className="text-lg font-semibold">
        Branch protection
      </h2>
      {rules.isPending ? (
        <Loading />
      ) : !rules.data ? (
        <ErrorState message={rules.error.message} onRetry={() => void rules.refetch()} />
      ) : (
        // Remounted when the saved rules change, so the form shows what the server holds.
        <RulesForm
          key={JSON.stringify(rules.data.rules)}
          projectId={projectId}
          initial={rules.data.rules}
          canEdit={canEdit}
        />
      )}
    </section>
  );
}

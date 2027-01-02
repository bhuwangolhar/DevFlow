import { createPullSchema } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import { FormRow, Textarea } from '@/components/form-controls';
import { usePageTitle } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { useCreatePull } from '../hooks';

const emptyAsMissing = { setValueAs: (value: string) => value || undefined };

export function NewPullPage() {
  usePageTitle('New pull request');
  const projectId = useProjectId();
  const navigate = useNavigate();
  const create = useCreatePull(projectId);
  const defaultBranch = useProject(projectId).data?.defaultBranch ?? 'main';
  const form = useForm<
    z.input<typeof createPullSchema>,
    unknown,
    z.output<typeof createPullSchema>
  >({
    resolver: zodResolver(createPullSchema),
    defaultValues: { title: '', body: '', sourceBranch: '', diff: '', isDraft: false },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) => {
    create.mutate(values, {
      onSuccess: (pull) => void navigate(`/app/projects/${projectId}/pulls/${String(pull.number)}`),
    });
  });

  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      <h1 className="text-2xl font-semibold">New pull request</h1>
      <FormRow label="Title" htmlFor="title" error={errors.title?.message}>
        <Input id="title" {...form.register('title')} />
      </FormRow>
      <div className="flex flex-wrap gap-3">
        <FormRow label="Source branch" htmlFor="source" error={errors.sourceBranch?.message}>
          <Input id="source" {...form.register('sourceBranch')} />
        </FormRow>
        <FormRow label="Target branch" htmlFor="target" error={errors.targetBranch?.message}>
          <Input
            id="target"
            placeholder={defaultBranch}
            {...form.register('targetBranch', emptyAsMissing)}
          />
        </FormRow>
      </div>
      <FormRow label="Description (Markdown)" htmlFor="body" error={errors.body?.message}>
        <Textarea id="body" className="min-h-24" {...form.register('body')} />
      </FormRow>
      <FormRow label="Unified diff" htmlFor="diff" error={errors.diff?.message}>
        <Textarea
          id="diff"
          className="font-mono text-xs"
          placeholder="Paste the output of: git diff main...your-branch"
          spellCheck={false}
          {...form.register('diff')}
        />
      </FormRow>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" {...form.register('isDraft')} />
        Open as draft
      </label>
      <Button type="submit" disabled={create.isPending}>
        Create pull request
      </Button>
    </form>
  );
}

import { createIssueSchema } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import { FormRow, Textarea } from '@/components/form-controls';
import { usePageTitle } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { useProjectId } from '@/features/projects/hooks';
import { useDebounced } from '@/lib/useDebounced';
import { PossibleDuplicates } from '../components/PossibleDuplicates';
import { useCreateIssue, useDraftDuplicates } from '../hooks';

export function NewIssuePage() {
  usePageTitle('New issue');
  const projectId = useProjectId();
  const navigate = useNavigate();
  const create = useCreateIssue(projectId);
  const form = useForm<
    z.input<typeof createIssueSchema>,
    unknown,
    z.output<typeof createIssueSchema>
  >({
    resolver: zodResolver(createIssueSchema),
    defaultValues: { title: '', body: '' },
  });
  const { errors } = form.formState;
  const title = useWatch({ control: form.control, name: 'title' }) ?? '';
  const body = useWatch({ control: form.control, name: 'body' }) ?? '';
  // Waits for a pause in typing before asking.
  const draftTitle = useDebounced(title.trim(), 800);
  const draftBody = useDebounced(body, 800);
  const duplicates = useDraftDuplicates(projectId, draftTitle, draftBody);

  const submit = form.handleSubmit((values) => {
    create.mutate(values, {
      onSuccess: (issue) => {
        toast.add({ title: `Issue #${String(issue.number)} created`, type: 'success' });
        void navigate(`/app/projects/${projectId}/issues/${String(issue.number)}`);
      },
      onError: (error) => toast.add({ title: error.message, type: 'error' }),
    });
  });

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        void submit(event);
      }}
      noValidate
    >
      <h1 className="text-2xl font-semibold">New issue</h1>
      <FormRow label="Title" htmlFor="title" error={errors.title?.message}>
        <Input id="title" aria-invalid={!!errors.title} {...form.register('title')} />
      </FormRow>
      <FormRow label="Description (Markdown)" htmlFor="body" error={errors.body?.message}>
        <Textarea id="body" {...form.register('body')} />
      </FormRow>
      <PossibleDuplicates projectId={projectId} items={duplicates.data?.items ?? []} newTab />
      <Button type="submit" disabled={create.isPending}>
        Create issue
      </Button>
    </form>
  );
}

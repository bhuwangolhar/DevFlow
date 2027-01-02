import { createIssueSchema, type Issue } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormRow, Textarea } from '@/components/form-controls';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const schema = z.object({
  title: createIssueSchema.shape.title,
  body: z.string().max(50_000),
});

export function EditIssueForm({
  issue,
  busy,
  onSave,
  onCancel,
}: {
  issue: Issue;
  busy: boolean;
  onSave: (values: z.output<typeof schema>) => void;
  onCancel: () => void;
}) {
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { title: issue.title, body: issue.body },
  });
  const { errors } = form.formState;

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        void form.handleSubmit(onSave)(event);
      }}
      noValidate
    >
      <FormRow label="Title" htmlFor="title" error={errors.title?.message}>
        <Input id="title" {...form.register('title')} />
      </FormRow>
      <FormRow label="Description (Markdown)" htmlFor="body" error={errors.body?.message}>
        <Textarea id="body" {...form.register('body')} />
      </FormRow>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          Save
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

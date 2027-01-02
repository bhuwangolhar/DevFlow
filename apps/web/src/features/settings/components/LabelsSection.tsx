import { createLabelSchema } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormRow } from '@/components/form-controls';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LabelChip } from '@/features/issues/components/LabelChip';
import { useLabels } from '@/features/projects/hooks';
import { useSettingsMutation } from '../hooks';
import { ConfirmDelete } from '@/components/ConfirmDelete';

export function LabelsSection({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const labels = useLabels(projectId);
  const change = useSettingsMutation(projectId, 'labels');
  const form = useForm({
    resolver: zodResolver(createLabelSchema),
    defaultValues: { name: '', color: '#1d76db' },
  });
  const { errors } = form.formState;

  return (
    <section aria-labelledby="labels-title" className="space-y-2">
      <h2 id="labels-title" className="text-lg font-semibold">
        Labels
      </h2>
      {labels.isPending ? (
        <Loading />
      ) : labels.error ? (
        <ErrorState message={labels.error.message} onRetry={() => void labels.refetch()} />
      ) : labels.data.items.length === 0 ? (
        <EmptyState>No labels yet.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {labels.data.items.map((label) => (
            <li key={label.id} className="flex flex-wrap items-center gap-2 p-2">
              <LabelChip label={label} />
              {canEdit && (
                <>
                  <form
                    key={`${label.name}-${label.color}`}
                    className="ml-auto flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const data = Object.fromEntries(new FormData(event.currentTarget));
                      change.mutate({ method: 'PATCH', id: label.id, body: data });
                    }}
                  >
                    <Input
                      name="name"
                      aria-label={`Name of label ${label.name}`}
                      defaultValue={label.name}
                      required
                      maxLength={50}
                    />
                    <input
                      type="color"
                      name="color"
                      aria-label={`Colour of label ${label.name}`}
                      defaultValue={label.color}
                    />
                    <Button type="submit" variant="outline" size="sm">
                      Save
                    </Button>
                  </form>
                  <ConfirmDelete
                    name={label.name}
                    onConfirm={() => change.mutate({ method: 'DELETE', id: label.id })}
                  />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form
          className="flex flex-wrap items-end gap-2"
          noValidate
          onSubmit={(event) => {
            void form.handleSubmit((body) =>
              change.mutate({ method: 'POST', body }, { onSuccess: () => form.reset() }),
            )(event);
          }}
        >
          <FormRow label="New label" htmlFor="label-name" error={errors.name?.message}>
            <Input id="label-name" {...form.register('name')} />
          </FormRow>
          <FormRow label="Colour" htmlFor="label-color" error={errors.color?.message}>
            <input id="label-color" type="color" {...form.register('color')} />
          </FormRow>
          <Button type="submit" disabled={change.isPending}>
            Add label
          </Button>
        </form>
      )}
    </section>
  );
}

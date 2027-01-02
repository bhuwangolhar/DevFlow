import { createStateSchema, STATE_CATEGORIES, type WorkflowState } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormRow, Select } from '@/components/form-controls';
import { ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStates } from '@/features/projects/hooks';
import { useSettingsMutation } from '../hooks';
import { ConfirmDelete } from '@/components/ConfirmDelete';

export function ColumnsSection({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const states = useStates(projectId);
  const change = useSettingsMutation(projectId, 'states');
  const form = useForm({
    resolver: zodResolver(createStateSchema),
    defaultValues: { name: '', category: 'in_progress' as const },
  });
  const { errors } = form.formState;

  const patch = (state: WorkflowState, body: { name?: string; position?: number }) =>
    change.mutate({ method: 'PATCH', id: state.id, body });

  return (
    <section aria-labelledby="columns-title" className="space-y-2">
      <h2 id="columns-title" className="text-lg font-semibold">
        Board columns
      </h2>
      {states.isPending ? (
        <Loading />
      ) : states.error ? (
        <ErrorState message={states.error.message} onRetry={() => void states.refetch()} />
      ) : (
        <ul className="divide-y rounded-lg border">
          {states.data.items.map((state, index) => (
            <li key={state.id} className="flex flex-wrap items-center gap-2 p-2">
              {canEdit ? (
                <form
                  className="flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const name = new FormData(event.currentTarget).get('name');
                    if (typeof name === 'string' && name.trim()) patch(state, { name });
                  }}
                >
                  <Input
                    key={state.name}
                    name="name"
                    aria-label={`Name of column ${state.name}`}
                    defaultValue={state.name}
                    maxLength={50}
                  />
                  <Button type="submit" variant="outline" size="sm">
                    Rename
                  </Button>
                </form>
              ) : (
                <span>{state.name}</span>
              )}
              <span className="text-xs text-muted-foreground">{state.category}</span>
              {canEdit && (
                <span className="ml-auto flex gap-1">
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Move ${state.name} up`}
                    disabled={index === 0 || change.isPending}
                    onClick={() => patch(state, { position: index - 1 })}
                  >
                    <ArrowUpIcon aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Move ${state.name} down`}
                    disabled={index === states.data.items.length - 1 || change.isPending}
                    onClick={() => patch(state, { position: index + 1 })}
                  >
                    <ArrowDownIcon aria-hidden="true" />
                  </Button>
                  <ConfirmDelete
                    name={state.name}
                    onConfirm={() => change.mutate({ method: 'DELETE', id: state.id })}
                  />
                </span>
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
          <FormRow label="New column" htmlFor="state-name" error={errors.name?.message}>
            <Input id="state-name" {...form.register('name')} />
          </FormRow>
          <FormRow label="Category" htmlFor="state-category">
            <Select id="state-category" {...form.register('category')}>
              {STATE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </Select>
          </FormRow>
          <Button type="submit" disabled={change.isPending}>
            Add column
          </Button>
        </form>
      )}
    </section>
  );
}

import { addMemberSchema, ASSIGNABLE_ROLES } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormRow, Select } from '@/components/form-controls';
import { ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMembers } from '@/features/projects/hooks';
import { useSettingsMutation } from '../hooks';
import { ConfirmDelete } from '@/components/ConfirmDelete';

const roleOptions = ASSIGNABLE_ROLES.map((role) => (
  <option key={role} value={role}>
    {role}
  </option>
));

export function MembersSection({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const members = useMembers(projectId);
  const change = useSettingsMutation(projectId, 'members');
  const form = useForm({
    resolver: zodResolver(addMemberSchema),
    defaultValues: { login: '', role: 'contributor' as const },
  });
  const { errors } = form.formState;

  return (
    <section aria-labelledby="members-title" className="space-y-2">
      <h2 id="members-title" className="text-lg font-semibold">
        Members
      </h2>
      {members.isPending ? (
        <Loading />
      ) : members.error ? (
        <ErrorState message={members.error.message} onRetry={() => void members.refetch()} />
      ) : (
        <ul className="divide-y rounded-lg border">
          {members.data.items.map((member) => (
            <li key={member.userId} className="flex flex-wrap items-center gap-2 p-2">
              <span>{member.displayName}</span>
              <span className="text-xs text-muted-foreground">@{member.login}</span>
              <span className="ml-auto flex items-center gap-2">
                {canEdit && member.role !== 'owner' ? (
                  <>
                    <Select
                      aria-label={`Role of ${member.displayName}`}
                      value={member.role}
                      disabled={change.isPending}
                      onChange={(event) =>
                        change.mutate({
                          method: 'PATCH',
                          id: member.userId,
                          body: { role: event.target.value },
                        })
                      }
                    >
                      {roleOptions}
                    </Select>
                    <ConfirmDelete
                      action="Remove"
                      name={member.displayName}
                      onConfirm={() => change.mutate({ method: 'DELETE', id: member.userId })}
                    />
                  </>
                ) : (
                  <span className="text-sm">{member.role}</span>
                )}
              </span>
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
          <FormRow label="GitHub login" htmlFor="member-login" error={errors.login?.message}>
            <Input id="member-login" {...form.register('login')} />
          </FormRow>
          <FormRow label="Role" htmlFor="member-role">
            <Select id="member-role" {...form.register('role')}>
              {roleOptions}
            </Select>
          </FormRow>
          <Button type="submit" disabled={change.isPending}>
            Add member
          </Button>
        </form>
      )}
    </section>
  );
}

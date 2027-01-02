import { createProjectSchema } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import type { z } from 'zod';
import { FormRow } from '@/components/form-controls';
import { EmptyState, ErrorState, Loading, usePageTitle } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { useCreateProject, useProjects } from '../hooks';

function CreateProjectForm() {
  const navigate = useNavigate();
  const create = useCreateProject();
  const form = useForm<
    z.input<typeof createProjectSchema>,
    unknown,
    z.output<typeof createProjectSchema>
  >({
    resolver: zodResolver(createProjectSchema),
    defaultValues: { name: '', slug: '', description: '' },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) => {
    create.mutate(values, {
      onSuccess: (project) => {
        toast.add({ title: 'Project created', type: 'success' });
        void navigate(`/app/projects/${project.id}/activity`);
      },
      onError: (error) => toast.add({ title: error.message, type: 'error' }),
    });
  });

  return (
    <form
      className="space-y-3 rounded-lg border p-4"
      onSubmit={(event) => {
        void submit(event);
      }}
      noValidate
    >
      <h2 className="font-semibold">New project</h2>
      <FormRow label="Name" htmlFor="name" error={errors.name?.message}>
        <Input id="name" aria-invalid={!!errors.name} {...form.register('name')} />
      </FormRow>
      <FormRow label="Slug" htmlFor="slug" error={errors.slug?.message}>
        <Input id="slug" aria-invalid={!!errors.slug} {...form.register('slug')} />
      </FormRow>
      <FormRow label="Description" htmlFor="description" error={errors.description?.message}>
        <Input id="description" {...form.register('description')} />
      </FormRow>
      <Button type="submit" disabled={create.isPending}>
        Create project
      </Button>
    </form>
  );
}

export function ProjectsPage() {
  usePageTitle('Projects');
  const { data, error, isPending, refetch } = useProjects();

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Projects</h1>
      {isPending ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyState>You have no projects yet. Create one below.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.items.map((project) => (
            <li key={project.id} className="p-3">
              <Link to={`/app/projects/${project.id}/activity`} className="font-medium underline">
                {project.name}
              </Link>
              <span className="ml-2 text-xs text-muted-foreground">{project.role}</span>
              <p className="text-sm text-muted-foreground">{project.description}</p>
            </li>
          ))}
        </ul>
      )}
      <CreateProjectForm />
    </section>
  );
}

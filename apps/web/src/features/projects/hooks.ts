import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import {
  createProject,
  fetchLabels,
  fetchMembers,
  fetchProject,
  fetchProjects,
  fetchStates,
} from './api';

export function useProjectId(): string {
  const { projectId } = useParams();
  if (!projectId) throw new Error('This page needs a :projectId route parameter');
  return projectId;
}

export const useProjects = () =>
  useQuery({ queryKey: ['projects'], queryFn: ({ signal }) => fetchProjects(signal) });

export const useProject = (id: string) =>
  useQuery({ queryKey: ['projects', id], queryFn: ({ signal }) => fetchProject(id, signal) });

export const useMembers = (id: string) =>
  useQuery({
    queryKey: ['projects', id, 'members'],
    queryFn: ({ signal }) => fetchMembers(id, signal),
  });

export const useLabels = (id: string) =>
  useQuery({
    queryKey: ['projects', id, 'labels'],
    queryFn: ({ signal }) => fetchLabels(id, signal),
  });

export const useStates = (id: string) =>
  useQuery({
    queryKey: ['projects', id, 'states'],
    queryFn: ({ signal }) => fetchStates(id, signal),
  });

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createProject,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'], exact: true }),
  });
}

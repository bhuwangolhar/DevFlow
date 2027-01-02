import { hasRole, type DiffLine, type DiffSide, type PullFile } from '@devflow/shared';
import { useState } from 'react';
import { useParams } from 'react-router';
import { ErrorState, Loading } from '@/components/states';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { CommentBox } from '../components/CommentBox';
import { DiffFileView } from '../components/DiffFileView';
import { ThreadView } from '../components/ThreadView';
import { useAddComment, usePullComments, usePullFiles } from '../hooks';
import { toThreads, type Thread } from '../threads';
import { usePullContext } from './PullLayout';

function CommentableFile({
  file,
  threads,
  canWrite,
}: {
  file: PullFile;
  threads: Thread[];
  canWrite: boolean;
}) {
  const projectId = useProjectId();
  const { number = '' } = useParams();
  const { headSha } = usePullContext();
  const add = useAddComment(projectId, number);
  const [draft, setDraft] = useState<{ side: DiffSide; line: number } | null>(null);

  // A context line exists on both sides, so it can hold threads from either.
  const sameLine = (line: DiffLine, side: DiffSide, at: number) =>
    at === (side === 'left' ? line.oldLine : line.newLine);

  return (
    <DiffFileView
      file={file}
      comments={{
        ...(canWrite && { onStart: (side, line) => setDraft({ side, line }) }),
        render: (line) => {
          const here = threads.filter(({ root }) => sameLine(line, root.side, root.line));
          const drafting = draft !== null && sameLine(line, draft.side, draft.line);
          if (here.length === 0 && !drafting) return null;
          return (
            <>
              {here.map((thread) => (
                <ThreadView
                  key={thread.root.id}
                  projectId={projectId}
                  number={number}
                  thread={thread}
                  canWrite={canWrite}
                />
              ))}
              {drafting && (
                <CommentBox
                  label={`Comment on line ${String(draft.line)}`}
                  busy={add.isPending}
                  onCancel={() => setDraft(null)}
                  onSubmit={(body) =>
                    add.mutate(
                      { filePath: file.path, ...draft, headSha, body },
                      { onSuccess: () => setDraft(null) },
                    )
                  }
                />
              )}
            </>
          );
        },
      }}
    />
  );
}

export function FilesTab() {
  const projectId = useProjectId();
  const { number = '' } = useParams();
  const pull = usePullContext();
  const role = useProject(projectId).data?.role ?? 'viewer';
  const { data, error, isPending, refetch } = usePullFiles(projectId, number);
  const comments = usePullComments(projectId, number);

  if (isPending) return <Loading />;
  if (!data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  const canWrite = pull.status === 'open' && hasRole(role, 'contributor');
  // Outdated threads stay on the Conversation tab: their line numbers no longer apply.
  const current = toThreads(comments.data?.items ?? []).filter(({ root }) => !root.isOutdated);

  return (
    <div className="space-y-3">
      {data.items.map((file) => (
        // A new push resets which files are open.
        <CommentableFile
          key={`${pull.headSha}:${file.path}`}
          file={file}
          threads={current.filter(({ root }) => root.filePath === file.path)}
          canWrite={canWrite}
        />
      ))}
    </div>
  );
}

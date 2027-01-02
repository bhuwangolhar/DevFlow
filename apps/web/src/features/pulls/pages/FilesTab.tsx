import { useParams } from 'react-router';
import { ErrorState, Loading } from '@/components/states';
import { useProjectId } from '@/features/projects/hooks';
import { DiffFileView } from '../components/DiffFileView';
import { usePullFiles } from '../hooks';
import { usePullContext } from './PullLayout';

export function FilesTab() {
  const { number = '' } = useParams();
  const { headSha } = usePullContext();
  const { data, error, isPending, refetch } = usePullFiles(useProjectId(), number);

  if (isPending) return <Loading />;
  if (!data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-3">
      {data.items.map((file) => (
        // A new push resets which files are open.
        <DiffFileView key={`${headSha}:${file.path}`} file={file} />
      ))}
    </div>
  );
}

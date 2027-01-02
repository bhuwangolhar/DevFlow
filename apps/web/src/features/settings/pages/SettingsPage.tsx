import { hasRole } from '@devflow/shared';
import { usePageTitle } from '@/components/states';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { ColumnsSection } from '../components/ColumnsSection';
import { LabelsSection } from '../components/LabelsSection';
import { MembersSection } from '../components/MembersSection';
import { ProtectionSection } from '../components/ProtectionSection';
import { WebhooksSection } from '../components/WebhooksSection';

export function SettingsPage() {
  usePageTitle('Settings');
  const projectId = useProjectId();
  const role = useProject(projectId).data?.role ?? 'viewer';
  const canMaintain = hasRole(role, 'maintainer');

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <ColumnsSection projectId={projectId} canEdit={canMaintain} />
      <LabelsSection projectId={projectId} canEdit={canMaintain} />
      <ProtectionSection projectId={projectId} canEdit={canMaintain} />
      {canMaintain && <WebhooksSection projectId={projectId} />}
      <MembersSection projectId={projectId} canEdit={hasRole(role, 'owner')} />
    </div>
  );
}

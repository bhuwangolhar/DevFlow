import type { BranchRule } from '@devflow/shared';
import { asc, eq } from 'drizzle-orm';
import type { DbExecutor } from '../../common/unit-of-work';
import { branchProtectionRules } from './pulls.schema';

export function createProtectionRepository(db: DbExecutor) {
  return {
    async list(projectId: string): Promise<BranchRule[]> {
      const rows = await db
        .select()
        .from(branchProtectionRules)
        .where(eq(branchProtectionRules.projectId, projectId))
        .orderBy(asc(branchProtectionRules.branchPattern));
      return rows.map(({ id: _id, projectId: _projectId, ...rule }) => rule);
    },

    /** The caller provides the transaction, so readers never see half a rule set. */
    async replace(projectId: string, rules: BranchRule[]): Promise<void> {
      await db.delete(branchProtectionRules).where(eq(branchProtectionRules.projectId, projectId));
      if (rules.length > 0) {
        await db
          .insert(branchProtectionRules)
          .values(rules.map((rule) => ({ projectId, ...rule })));
      }
    },
  };
}

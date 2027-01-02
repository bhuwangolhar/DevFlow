import { prSummarySchema } from '@devflow/shared';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import {
  AiLimitError,
  buildPrSummaryPrompt,
  CUT_MARKER,
  LlmOutputError,
  PR_SUMMARY_OUTPUT_TOKENS,
  PR_SUMMARY_PROMPT_VERSION,
  type AiService,
} from '../ai';
import { handleJob, type JobHandler } from '../jobs';
import { summarisePull } from './ai-summary.queue';
import { createAiSummaryRepository } from './ai-summary.repository';
import { createPullsRepository } from './pulls.repository';

/** Two of these, for the retry of a bad answer, fit inside the worker's 20 s job limit. */
const MODEL_TIMEOUT_MS = 8_000;

export function createPrSummaryHandler({ db, ai }: { db: Database; ai: AiService }): JobHandler {
  const unitOfWork = createUnitOfWork(db);
  const summaries = createAiSummaryRepository(db);

  /** The head and its files from one snapshot, so a push cannot mix two revisions. */
  const load = (pullRequestId: string, headSha: string) =>
    unitOfWork(
      async (tx) => {
        const row = await createAiSummaryRepository(tx).find(pullRequestId, headSha);
        // Already written, given up on, or the pull request is gone.
        if (row?.status !== 'pending') return undefined;
        const repository = createPullsRepository(tx);
        const pull = await repository.findById(pullRequestId);
        if (!pull) return undefined;
        return { pull, files: await repository.listFiles(pullRequestId) };
      },
      { isolationLevel: 'repeatable read' },
    );

  return handleJob(
    summarisePull,
    async ({ pullRequestId, headSha }, { attempt }) => {
      const snapshot = await load(pullRequestId, headSha);
      if (!snapshot) return;
      const { pull, files } = snapshot;
      const giveUp = (reason: string) => summaries.fail(pullRequestId, headSha, reason);
      // The old diff is no longer stored, and the push has queued its own job.
      if (pull.headSha !== headSha) return giveUp('The pull request changed before this ran');

      const { system, user, included, skipped } = buildPrSummaryPrompt({
        title: pull.title,
        body: pull.body,
        files,
      });
      try {
        const answer = await ai.generateJson(
          {
            projectId: pull.projectId,
            subjectId: pull.id,
            promptVersion: PR_SUMMARY_PROMPT_VERSION,
          },
          {
            system,
            user,
            schema: prSummarySchema,
            maxOutputTokens: PR_SUMMARY_OUTPUT_TOKENS,
            timeoutMs: MODEL_TIMEOUT_MS,
          },
        );
        const cut = included.filter((file) => file.patch.endsWith(CUT_MARKER)).length;
        await summaries.complete(pullRequestId, headSha, {
          result: answer.data,
          aiRunId: answer.runId,
          provider: answer.provider,
          model: answer.model,
          omittedFiles: skipped.length + cut,
        });
      } catch (error) {
        // Neither gets better by trying again soon.
        if (error instanceof AiLimitError) return giveUp(`${error.message}. Try again tomorrow.`);
        if (error instanceof LlmOutputError) return giveUp('The model gave an unusable answer');
        if (attempt >= summarisePull.maxAttempts) {
          await giveUp('The AI service could not be reached');
        }
        throw error;
      }
    },
    {
      onGiveUp: (tx, job) =>
        createAiSummaryRepository(tx).fail(
          job.pullRequestId,
          job.headSha,
          'The summary could not be written',
        ),
      onRetry: async (tx, job) => {
        await createAiSummaryRepository(tx).request(job.pullRequestId, job.headSha, false);
      },
    },
  );
}

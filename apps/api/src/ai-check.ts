/** `npm run ai:check`: one summary and one embedding with the configured provider. */
import { prSummarySchema } from '@devflow/shared';
import { z } from 'zod';
import { createLlmProvider } from './modules/ai/create-provider';
import { buildPrSummaryPrompt, PR_SUMMARY_OUTPUT_TOKENS } from './modules/ai/prompts/pr-summary';

const env = z
  .object({
    AI_PROVIDER: z.enum(['mock', 'gemini']).default('mock'),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  })
  .parse(process.env);

const provider = createLlmProvider(env);
const { system, user } = buildPrSummaryPrompt({
  title: 'Reject empty names',
  body: 'Fixes a crash when the name is blank.',
  files: [
    {
      path: 'src/greet.ts',
      changeType: 'modified',
      isBinary: false,
      patch:
        "@@ -1 +1,2 @@\n+if (!name.trim()) throw new Error('name is required');\n return name;",
    },
  ],
});
const summary = await provider.generateJson({
  system,
  user,
  schema: prSummarySchema,
  maxOutputTokens: PR_SUMMARY_OUTPUT_TOKENS,
  timeoutMs: 30_000,
});
const embedded = await provider.embed(['Login button does nothing']);
process.stdout.write(
  `${JSON.stringify(
    {
      provider: provider.name,
      model: provider.model,
      summary: summary.data,
      usage: summary.usage,
      embeddingModel: provider.embeddingModel,
      dimensions: embedded.vectors[0]?.length,
    },
    null,
    2,
  )}\n`,
);

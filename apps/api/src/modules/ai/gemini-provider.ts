import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';
import {
  EMBEDDING_DIMENSIONS,
  estimateTokens,
  parseOutput,
  type LlmProvider,
} from './llm-provider';

export const GEMINI_EMBEDDING_MODEL = 'gemini-embedding-2';
const EMBED_TIMEOUT_MS = 15_000;

/** The two SDK calls used here, so tests can stand in for the network. */
export type GeminiClient = Pick<GoogleGenAI['models'], 'generateContent' | 'embedContent'>;

const createClient = (apiKey: string): GeminiClient =>
  // One attempt: retries belong to the job queue, where they are counted.
  new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 1 } } }).models;

/**
 * A plain inline schema without keywords Gemini does not list as supported. The text
 * lengths are still enforced: parseOutput validates against the full Zod schema.
 */
function toGeminiSchema(schema: z.ZodType): unknown {
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema, {
    // An empty registry: our OpenAPI ids would turn the schema into a $ref.
    metadata: z.registry(),
    override: ({ jsonSchema }) => {
      delete jsonSchema.minLength;
      delete jsonSchema.maxLength;
    },
  });
  return json;
}

export function createGeminiProvider({
  apiKey,
  model,
  client = createClient(apiKey),
}: {
  apiKey: string;
  model: string;
  client?: GeminiClient;
}): LlmProvider {
  return {
    name: 'gemini',
    model,
    embeddingModel: GEMINI_EMBEDDING_MODEL,

    async generateJson({ system, user, schema, maxOutputTokens, timeoutMs }) {
      const response = await client.generateContent({
        model,
        contents: user,
        config: {
          systemInstruction: system,
          responseMimeType: 'application/json',
          // A request to the model, not a guarantee: parseOutput checks the answer.
          responseJsonSchema: toGeminiSchema(schema),
          maxOutputTokens,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          abortSignal: AbortSignal.timeout(timeoutMs),
        },
      });
      const usage = {
        inputTokens: response.usageMetadata?.promptTokenCount ?? estimateTokens(system + user),
        // Thinking is billed as output.
        outputTokens:
          (response.usageMetadata?.candidatesTokenCount ?? 0) +
          (response.usageMetadata?.thoughtsTokenCount ?? 0),
      };
      return { data: parseOutput(response.text ?? '', schema, usage), usage };
    },

    async embed(texts) {
      const vectors: number[][] = [];
      // One request per text: this model merges a list of inputs into a single vector.
      for (const text of texts) {
        const response = await client.embedContent({
          model: GEMINI_EMBEDDING_MODEL,
          // This model takes the task as part of the text, not as a parameter.
          contents: `task: sentence similarity | query: ${text}`,
          config: {
            outputDimensionality: EMBEDDING_DIMENSIONS,
            abortSignal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
          },
        });
        const values = response.embeddings?.[0]?.values;
        if (values?.length !== EMBEDDING_DIMENSIONS) {
          throw new Error('The embedding has the wrong size');
        }
        vectors.push(values);
      }
      // The API reports no token count for embeddings, so this is an estimate.
      return { vectors, usage: { inputTokens: estimateTokens(texts.join(' ')), outputTokens: 0 } };
    },
  };
}

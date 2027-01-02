import { createHash } from 'node:crypto';
import { redactSecrets } from '../ai';

/** About 2,000 tokens: what an issue is about shows well before that. */
const MAX_CHARS = 8_000;

/** Stored issues and drafts must be turned into text the same way, or they cannot match. */
export const embeddingText = ({ title, body }: { title: string; body: string }): string =>
  redactSecrets(`${title}\n\n${body}`).slice(0, MAX_CHARS).trim();

export const contentHash = (model: string, text: string): string =>
  createHash('sha256').update(`${model}\n${text}`).digest('hex');

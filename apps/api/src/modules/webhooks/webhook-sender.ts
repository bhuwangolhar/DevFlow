import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import {
  assertAllowedUrl,
  createGuardedLookup,
  resolveAll,
  type Resolver,
  type TargetPolicy,
} from './address-guard';

const TIMEOUT_MS = 5_000;
const RESPONSE_CAP_BYTES = 64 * 1024;
const SNIPPET_LENGTH = 1_000;

export interface OutboundRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
  signal: AbortSignal;
}

export interface OutboundResponse {
  status: number;
  snippet: string;
}

/** The port for the one side effect this module has. */
export type WebhookSender = (request: OutboundRequest) => Promise<OutboundResponse>;

/** Reads only the start: a receiver must not be able to fill our memory. */
async function readSnippet(response: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of response as AsyncIterable<Buffer>) {
      chunks.push(chunk);
      size += chunk.byteLength;
      if (size >= RESPONSE_CAP_BYTES) break; // Leaving the loop drops the connection.
    }
  } catch {
    // The status has already arrived, so a reply cut short does not change the outcome.
  }
  return (
    Buffer.concat(chunks)
      .toString('utf8')
      .slice(0, SNIPPET_LENGTH)
      // Postgres text cannot hold a NUL byte.
      .replaceAll('\u0000', '')
  );
}

/**
 * node:http rather than fetch, because it accepts a DNS lookup function. It never follows
 * redirects, which could point anywhere, so a 3xx is simply a failed delivery.
 */
export function createWebhookSender(
  policy: TargetPolicy,
  resolve: Resolver = resolveAll,
): WebhookSender {
  const lookup = createGuardedLookup(policy, resolve);

  return async ({ url, headers, body, signal }) => {
    const target = assertAllowedUrl(url, policy);
    const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
    const response = await new Promise<IncomingMessage>((done, fail) => {
      const request = send(target, {
        method: 'POST',
        headers: { ...headers, 'Content-Length': Buffer.byteLength(body) },
        lookup,
        // A new connection every time: a reused one would skip the lookup.
        agent: false,
        // One limit for DNS, connecting and the reply together.
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
      request.on('response', done);
      request.on('error', fail);
      request.end(body);
    });
    return { status: response.statusCode ?? 0, snippet: await readSnippet(response) };
  };
}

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
async function readSnippet(response: Response): Promise<string> {
  if (!response.body) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as ReadableStream<Uint8Array>) {
    chunks.push(chunk);
    size += chunk.byteLength;
    if (size >= RESPONSE_CAP_BYTES) break; // Leaving the loop cancels the download.
  }
  return (
    Buffer.concat(chunks)
      .toString('utf8')
      .slice(0, SNIPPET_LENGTH)
      // Postgres text cannot hold a NUL byte.
      .replaceAll('\u0000', '')
  );
}

/** Address checks against private networks (SSRF) are added here in Step 27. */
export const sendWebhook: WebhookSender = async ({ url, headers, body, signal }) => {
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body,
    // A redirect could point anywhere, so a 3xx is simply a failed delivery.
    redirect: 'manual',
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  return { status: response.status, snippet: await readSnippet(response) };
};

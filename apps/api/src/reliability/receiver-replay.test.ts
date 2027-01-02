/** The sample receiver, run as a real process: what we tell integrators to do must work. */
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signPayload } from '../modules/webhooks/signature';

const SECRET = 'whsec_test';
const PORT = 9471;
const script = fileURLToPath(new URL('../../../../scripts/webhook-receiver.mjs', import.meta.url));
let receiver: ChildProcess;

beforeAll(async () => {
  receiver = spawn(process.execPath, [script], {
    env: { ...process.env, WEBHOOK_SECRET: SECRET, PORT: String(PORT), FAIL_TIMES: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await once(receiver.stdout!, 'data');
  receiver.stdout!.resume();
});
afterAll(() => {
  receiver.kill();
});

const now = () => Math.floor(Date.now() / 1000);

interface Options {
  age?: number;
  body?: string;
  /** What the signature was made over, when it differs from what is sent. */
  signedBody?: string;
}

async function send(delivery: string, options: Options = {}) {
  const { age = 0, body = '{"a":1}', signedBody = body } = options;
  const timestamp = String(now() - age);
  const res = await fetch(`http://127.0.0.1:${String(PORT)}/`, {
    method: 'POST',
    body,
    headers: {
      'X-DevFlow-Delivery': delivery,
      'X-DevFlow-Timestamp': timestamp,
      'X-DevFlow-Signature-256': signPayload(SECRET, timestamp, signedBody),
    },
  });
  return `${String(res.status)} ${await res.text()}`;
}

describe('replay safety', () => {
  it('processes a delivery once, but takes it again after a failure', async () => {
    await expect(send('one')).resolves.toBe('500 failing on purpose');
    await expect(send('one')).resolves.toBe('200 ok');
    await expect(send('one')).resolves.toBe('200 already handled');
  });

  it('refuses an old request and an altered body', async () => {
    await expect(send('two', { age: 301 })).resolves.toBe('401 bad signature');
    await expect(send('two', { body: '{"a":2}', signedBody: '{"a":1}' })).resolves.toBe(
      '401 bad signature',
    );
    await expect(send('two')).resolves.toBe('200 ok');
  });
});

// A local receiver that checks DevFlow signatures the way a real one should.
//   WEBHOOK_SECRET=whsec_... node scripts/webhook-receiver.mjs
import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import process from 'node:process';

const PORT = 9000;
const MAX_AGE_SECONDS = 300;
const secret = process.env.WEBHOOK_SECRET;
if (!secret) {
  process.stderr.write('Set WEBHOOK_SECRET to the secret shown when you added the webhook\n');
  process.exit(1);
}

function isGenuine(headers, body) {
  const timestamp = String(headers['x-devflow-timestamp']);
  // An old, captured request is refused even though its signature is valid.
  if (!(Math.abs(Date.now() / 1000 - Number(timestamp)) <= MAX_AGE_SECONDS)) return false;
  const expected = Buffer.from(
    `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`,
  );
  const given = Buffer.from(String(headers['x-devflow-signature-256']));
  // Compared in constant time. timingSafeEqual needs equal lengths.
  return given.length === expected.length && timingSafeEqual(given, expected);
}

createServer((req, res) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    const genuine = isGenuine(req.headers, body);
    const event = String(req.headers['x-devflow-event']);
    process.stdout.write(`${genuine ? 'VERIFIED' : 'REJECTED'} ${event}\n${body}\n\n`);
    res.writeHead(genuine ? 200 : 401).end(genuine ? 'ok' : 'bad signature');
  });
}).listen(PORT, () => {
  process.stdout.write(`Listening on http://localhost:${PORT}\n`);
});

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { assertAllowedUrl, BlockedTargetError, isPublicAddress } from './address-guard';
import { createWebhookSender } from './webhook-sender';

const strict = { allowPrivate: false, requireHttps: false };

describe('isPublicAddress', () => {
  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '64:ff9b::a00:1',
    '2002:7f00:1::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    'not-an-address',
  ])('refuses %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['8.8.8.8', '93.184.215.14', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111'])(
    'allows %s',
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );
});

describe('assertAllowedUrl', () => {
  it.each([
    'http://127.0.0.1/',
    'http://127.1/',
    'http://2130706433/',
    'http://0x7f.0.0.1/',
    'http://[::1]/',
    'http://[::ffff:10.0.0.1]/',
    'http://localhost./',
    'http://api.localhost/',
    'http://169.254.169.254/latest/meta-data',
  ])('refuses %s', (url) => {
    expect(() => assertAllowedUrl(url, strict)).toThrow(BlockedTargetError);
  });

  it('requires https where the policy says so', () => {
    const policy = { allowPrivate: false, requireHttps: true };
    expect(() => assertAllowedUrl('http://example.com/', policy)).toThrow(/https/);
    expect(assertAllowedUrl('https://example.com/', policy).hostname).toBe('example.com');
  });
});

describe('sender', () => {
  let server: Server | undefined;
  afterEach(() => {
    server?.closeAllConnections();
    server?.close();
  });

  async function listen(status = 200, headers: Record<string, string> = {}) {
    const hosts: string[] = [];
    server = createServer((req, res) => {
      hosts.push(`${req.headers.host ?? ''}${req.url ?? ''}`);
      req.resume();
      res.writeHead(status, headers).end();
    });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    return { port: (server.address() as AddressInfo).port, hosts };
  }

  const request = (url: string) => ({
    url,
    headers: {},
    body: '{}',
    signal: new AbortController().signal,
  });
  const resolvesTo =
    (...addresses: string[]) =>
    () =>
      Promise.resolve(addresses.map((address) => ({ address, family: 4 })));

  it.each([[['10.0.0.1']], [['127.0.0.1']], [['8.8.8.8', '192.168.0.1']]])(
    'refuses a host name that resolves to %s',
    async (addresses) => {
      const { port, hosts } = await listen();
      const send = createWebhookSender(strict, resolvesTo(...addresses));

      await expect(send(request(`http://hooks.example:${String(port)}/`))).rejects.toThrow(
        BlockedTargetError,
      );
      expect(hosts).toHaveLength(0);
    },
  );

  it('connects to the address it resolved, keeping the host name', async () => {
    const { port, hosts } = await listen();
    // The name does not exist in DNS, so only the given resolver can lead anywhere.
    const send = createWebhookSender(
      { allowPrivate: true, requireHttps: false },
      resolvesTo('127.0.0.1'),
    );

    await expect(send(request(`http://hooks.invalid:${String(port)}/in`))).resolves.toMatchObject({
      status: 200,
    });
    expect(hosts).toEqual([`hooks.invalid:${String(port)}/in`]);
  });

  it('does not follow a redirect towards a private address', async () => {
    const { port, hosts } = await listen(302, { location: 'http://169.254.169.254/' });
    const send = createWebhookSender(
      { allowPrivate: true, requireHttps: false },
      resolvesTo('127.0.0.1'),
    );

    await expect(send(request(`http://hooks.invalid:${String(port)}/`))).resolves.toMatchObject({
      status: 302,
    });
    expect(hosts).toHaveLength(1);
  });
});

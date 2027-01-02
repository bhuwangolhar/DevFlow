import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/** IPv4 ranges that are not on the public internet (IANA special-purpose registry). */
const RESERVED_V4: ReadonlyArray<readonly [string, number]> = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, including cloud metadata at 169.254.169.254
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // old 6to4 relays
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
];

const blockedV4 = new BlockList();
for (const [network, prefix] of RESERVED_V4) blockedV4.addSubnet(network, prefix, 'ipv4');

/**
 * IPv6 works the other way round: only global unicast is allowed. That rejects loopback,
 * unique-local, link-local, multicast and the forms that wrap an IPv4 address.
 */
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const blockedV6 = new BlockList();
blockedV6.addSubnet('2001::', 23, 'ipv6'); // protocol assignments, including Teredo
blockedV6.addSubnet('2001:db8::', 32, 'ipv6'); // documentation
blockedV6.addSubnet('2002::', 16, 'ipv6'); // 6to4 carries an IPv4 address inside
blockedV6.addSubnet('3fff::', 20, 'ipv6'); // documentation

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, 'ipv4');
  if (family === 6) {
    return globalV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6');
  }
  return false;
}

export interface TargetPolicy {
  /** Development only: lets a receiver on this machine or network be used. */
  allowPrivate: boolean;
  requireHttps: boolean;
}

/** Thrown for a target we refuse to contact. The message is safe to show to the user. */
export class BlockedTargetError extends Error {
  override name = 'BlockedTargetError';
}

const notPublic = () => new BlockedTargetError('The address is not a public one');

/**
 * What can be judged from the URL alone. A host name passes here and is checked again
 * after DNS resolution, because only the resolved address says where it leads.
 */
export function assertAllowedUrl(url: string, policy: TargetPolicy): URL {
  // URL also normalises disguises such as http://2130706433 to 127.0.0.1.
  const target = new URL(url);
  if (policy.requireHttps && target.protocol !== 'https:') {
    throw new BlockedTargetError('The URL must use https');
  }
  if (policy.allowPrivate) return target;

  const host = target.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (host === 'localhost' || host.endsWith('.localhost')) throw notPublic();
  // A literal address never goes through DNS, so this is its only check.
  if (isIP(host) && !isPublicAddress(host)) throw notPublic();
  return target;
}

export type Resolver = (hostname: string) => Promise<LookupAddress[]>;

export const resolveAll: Resolver = (hostname) =>
  new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true }, (error, addresses) => {
      if (error) reject(error);
      else resolve(addresses);
    });
  });

/**
 * Given to the HTTP client as its DNS lookup, so the addresses that were checked are the
 * ones it connects to. Checking first and letting it resolve again would allow DNS
 * rebinding: a public answer for the check, a private one for the connection.
 */
export function createGuardedLookup(policy: TargetPolicy, resolve: Resolver): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname).then(
      (addresses) => {
        const [first] = addresses;
        // One private answer is enough to refuse: we cannot know which would be used.
        const refused =
          !policy.allowPrivate && addresses.some(({ address }) => !isPublicAddress(address));
        if (!first || refused) callback(notPublic(), '', 0);
        else if (options.all) callback(null, addresses);
        else callback(null, first.address, first.family);
      },
      (error: NodeJS.ErrnoException) => callback(error, '', 0),
    );
  };
}

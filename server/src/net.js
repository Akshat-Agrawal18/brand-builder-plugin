import dns from 'node:dns';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

// Addresses a server on the internet must never be talked into fetching.
const blocked = new BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) blocked.addSubnet(ip, bits, 'ipv4');
for (const [ip, bits] of [['::1', 128], ['::', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2002::', 16]]) blocked.addSubnet(ip, bits, 'ipv6');

export function isPrivateAddress(address) {
  const mapped = address.toLowerCase().startsWith('::ffff:') ? address.slice(7) : address;
  if (!isIP(mapped)) return true;
  return blocked.check(mapped, isIP(mapped) === 6 ? 'ipv6' : 'ipv4');
}

export async function assertPublicHost(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:') throw new Error('Only https addresses are allowed.');
  const addresses = await dns.promises.lookup(u.hostname.replace(/^\[|\]$/g, ''), { all: true });
  if (addresses.some((a) => isPrivateAddress(a.address))) throw new Error('That address points inside a private network.');
}

// The check also runs at connect time, so a name cannot change its answer in between.
const publicLookup = (hostname, options, callback) =>
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (addresses.some((a) => isPrivateAddress(a.address))) return callback(new Error('That address points inside a private network.'));
    if (options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });

export async function downloadPublic(url, maxBytes, redirects = 3) {
  await assertPublicHost(url);
  return new Promise((resolve, reject) => {
    const request = https.get(url, { lookup: publicLookup, timeout: 60_000 }, (response) => {
      const { statusCode, headers } = response;
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        response.resume();
        if (!redirects) return reject(new Error('Too many redirects.'));
        return resolve(downloadPublic(new URL(headers.location, url).href, maxBytes, redirects - 1));
      }
      if (statusCode !== 200) {
        response.resume();
        return reject(new Error(`The link answered ${statusCode}.`));
      }
      const chunks = [];
      let size = 0;
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) request.destroy(new Error('That file is too large.'));
        else chunks.push(chunk);
      });
      response.on('end', () => resolve(Buffer.concat(chunks)));
      response.on('error', reject);
    });
    request.on('timeout', () => request.destroy(new Error('The download timed out.')));
    request.on('error', reject);
  });
}

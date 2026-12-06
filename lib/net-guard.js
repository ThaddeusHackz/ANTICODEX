// Network trust boundary for outbound MCP HTTP.
//
// A hosted multi-tenant deployment must not become a relay into someone's LAN
// or its cloud metadata service: an authenticated user can point an MCP
// connection at any URL, and without a guard `probe`/`connect`/`tools/call`
// would happily dial http://169.254.169.254/ or http://10.0.0.5:9000/ on the
// server's behalf. Provider endpoints already refuse private hosts
// (lib/providers.js isPrivateGateway); this module gives the MCP engine the
// same boundary, plus two things a hostname regex cannot do:
//
//   * DNS-aware checks — a public name that RESOLVES to a private address
//     (e.g. a rebinding domain) is refused, not just literal private IPs;
//   * redirect re-checks — every hop is re-validated before it is followed.
//
// The local machine keeps its LAN: the bridge wraps each request in
// withNetworkPolicy({ allowPrivate: isLoopback(req) }), so the desktop app,
// `npm start` and the CLI can still reach Ollama/LAN MCP boxes, while a hosted
// request (never loopback) gets the full guard.
//
// Honest limit: this is check-then-fetch. A DNS answer can change between the
// lookup and fetch's own resolution (true rebinding pinning needs a custom
// dispatcher). The guard closes the direct and redirect paths; it does not
// claim to pin sockets.

import { AsyncLocalStorage } from 'node:async_hooks';
import dns from 'node:dns';
import net from 'node:net';

const policy = new AsyncLocalStorage();

/** Run `fn` with an outbound-network policy for this request. */
export function withNetworkPolicy(p, fn) {
  return policy.run({ allowPrivate: Boolean(p?.allowPrivate) }, fn);
}
export function networkAllowsPrivate() {
  return Boolean(policy.getStore()?.allowPrivate);
}

/** Is this literal IP in a range a public host must never dial? */
export function isPrivateAddress(ip) {
  const s = String(ip || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  const kind = net.isIP(s);
  if (kind === 4) {
    const [a, b] = s.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;                 // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;       // CGNAT
    if (a === 192 && b === 0) return true;                   // IETF protocol assignments
    if (a === 198 && (b === 18 || b === 19)) return true;    // benchmarking
    if (a >= 224) return true;                               // multicast + reserved
    return false;
  }
  if (kind === 6) {
    if (s === '::' || s === '::1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (mapped) return isPrivateAddress(mapped[1]);
    const head = s.split(':')[0];
    if (/^fe[89ab]/.test(head)) return true;                 // fe80::/10 link-local
    if (/^f[cd]/.test(head)) return true;                    // fc00::/7 unique-local
    return false;
  }
  return true; // not an IP literal — callers must resolve it first
}

const PRIVATE_NAME = /^(localhost$|.*\.(local|internal|localhost)$)/i;

/**
 * Validate an outbound URL under the current policy. Returns the parsed URL,
 * or throws an Error whose message the UI can print verbatim.
 * @param {string} url
 * @param {{lookup?: Function}} [opts] injectable resolver for tests
 */
export async function assertPublicUrl(url, opts = {}) {
  let u;
  try { u = new URL(String(url)); } catch { throw new Error(`Not a valid URL: ${String(url).slice(0, 120)}`); }
  if (!/^https?:$/.test(u.protocol)) throw new Error(`Only http(s) URLs can be reached (got ${u.protocol}).`);
  if (networkAllowsPrivate()) return u;

  const host = u.hostname.replace(/^\[|\]$/g, '');
  const refuse = (why) => {
    throw new Error(`Refused: ${host} ${why}. A public server will not open connections to private, loopback or link-local addresses.`);
  };
  if (PRIVATE_NAME.test(host)) refuse('is a local name');
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) refuse('is a private address');
    return u;
  }
  const lookup = opts.lookup || ((h, o) => dns.promises.lookup(h, o));
  let addrs;
  try { addrs = await lookup(host, { all: true, verbatim: true }); }
  catch { refuse('does not resolve'); }
  if (!addrs?.length) refuse('does not resolve');
  for (const a of addrs) if (isPrivateAddress(a.address)) refuse(`resolves to a private address (${a.address})`);
  return u;
}

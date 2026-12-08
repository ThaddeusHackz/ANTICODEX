// Network trust boundary - a hosted server must not be relayed into a LAN or
// its cloud metadata service through an MCP URL. Ported from the security
// hardening drafts (#7/#11): DNS-aware private-address refusal + redirect
// re-checks, while the local machine keeps its LAN.
//
// Run: node tests/test-net-guard.mjs

import fs from 'node:fs';
import path from 'node:path';
import { isPrivateAddress, assertPublicUrl, withNetworkPolicy, networkAllowsPrivate } from '../lib/net-guard.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let passed = 0; let failed = 0;
function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}
async function refuses(url, lookup) {
  try { await assertPublicUrl(url, lookup ? { lookup } : {}); return false; } catch { return true; }
}

console.log('- private address ranges are recognised -');
{
  const priv = ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.16.0.1', '172.31.255.255', '169.254.169.254', '0.0.0.0', '100.64.0.1', '::1', '::', 'fe80::1', 'fc00::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1'];
  for (const ip of priv) ok(`private: ${ip}`, isPrivateAddress(ip) === true);
  const pub = ['8.8.8.8', '1.1.1.1', '172.32.0.1', '172.15.0.1', '11.0.0.1', '2606:4700::1111', '::ffff:8.8.8.8'];
  for (const ip of pub) ok(`public: ${ip}`, isPrivateAddress(ip) === false, String(isPrivateAddress(ip)));
}

console.log('- a hosted request refuses private targets, literal or resolved -');
{
  // Default policy (no store) = hosted = allowPrivate false.
  ok('policy defaults to refusing private', networkAllowsPrivate() === false);
  ok('literal loopback refused', await refuses('http://127.0.0.1:9000/mcp'));
  ok('cloud metadata refused', await refuses('http://169.254.169.254/latest/meta-data/'));
  ok('RFC1918 refused', await refuses('http://10.0.0.5/mcp'));
  ok('localhost name refused', await refuses('http://localhost:8787/mcp'));
  ok('.internal name refused', await refuses('http://box.internal/mcp'));
  ok('non-http scheme refused', await refuses('file:///etc/passwd'));
  ok('a public literal IP is allowed', (await refuses('https://8.8.8.8/mcp')) === false);
  // DNS rebinding: a public name that resolves to a private address.
  const rebinding = async () => [{ address: '127.0.0.1', family: 4 }];
  ok('a public name resolving to loopback is refused', await refuses('https://evil.example.com/mcp', rebinding));
  const mixed = async () => [{ address: '93.184.216.34', family: 4 }, { address: '169.254.169.254', family: 4 }];
  ok('any private answer among several refuses the whole name', await refuses('https://mixed.example.com/mcp', mixed));
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];
  ok('a public name resolving publicly is allowed', (await refuses('https://good.example.com/mcp', publicDns)) === false);
  const nxdomain = async () => { throw new Error('ENOTFOUND'); };
  ok('a name that does not resolve is refused honestly', await refuses('https://nx.example.invalid/mcp', nxdomain));
}

console.log('- the local machine keeps its LAN -');
{
  await withNetworkPolicy({ allowPrivate: true }, async () => {
    ok('policy says private is allowed here', networkAllowsPrivate() === true);
    ok('loopback MCP allowed on the local machine', (await refuses('http://127.0.0.1:11434/mcp')) === false);
    ok('LAN MCP allowed on the local machine', (await refuses('http://192.168.1.50:8080/mcp')) === false);
    ok('non-http is still refused even locally', await refuses('file:///etc/passwd'));
  });
  ok('policy is request-scoped, not global', networkAllowsPrivate() === false);
}

console.log('- the MCP engine and bridge actually use the guard -');
{
  const mcp = read('lib/mcp.js');
  ok('httpJson validates every hop before dialing', /assertPublicUrl\(target\)/.test(mcp) && /redirect: 'manual'/.test(mcp));
  ok('redirects are re-validated, not followed blindly', /new URL\(location, target\)/.test(mcp) && /too many redirects/.test(mcp));
  const bridge = read('api/bridge.js');
  ok('the bridge scopes the policy to loopback trust', /withNetworkPolicy\(\{ allowPrivate: isLoopback\(req\) \}/.test(bridge));
  ok('the guard is imported, not reimplemented', /from '\.\.\/lib\/net-guard\.js'/.test(bridge) && /from '\.\/net-guard\.js'/.test(mcp));
  ok('this suite runs in CI', /test-net-guard\.mjs/.test(read('.github/workflows/release.yml')) && /test-net-guard\.mjs/.test(read('package.json')));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

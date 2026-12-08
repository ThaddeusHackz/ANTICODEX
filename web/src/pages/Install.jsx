import React, { useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api.js';
import { CopyField, Facts, StatusPill } from '../ui.jsx';
import { onInstallState, promptInstall, dismissInstall, clearDismiss } from '../lib/pwa.js';
import { downloadsForRelease } from '../../../lib/release-assets.js';

// Install - every real download, driven live from the GitHub Releases feed
// through the one bridge (`update_check`). Nothing here is hardcoded to a
// version: the feed names the assets, lib/release-assets.js decides which
// product/platform/arch each one is, and a combination that is not in the
// release is shown as absent - never as a dead link or another product's zip.

const OS_LABEL = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };
const ARCH_LABEL = { x64: 'x64', arm64: 'ARM64' };
const TARGETS = [
  ['win32', 'x64'], ['darwin', 'arm64'], ['darwin', 'x64'], ['linux', 'x64'], ['linux', 'arm64']
];
const PRODUCTS = [
  { id: 'desktop', name: 'ANTICODEX Desktop', blurb: 'The full workspace as a native app - local sandbox, OS keychain, auto-update.' },
  { id: 'ide', name: 'ANTICODEX IDE', blurb: 'The code workspace as its own app. No account needed to open it.' },
  { id: 'grokbot', name: 'GROK BOT', blurb: 'The standalone messenger over the same bridge. Bring your own keys.' }
];

function detectOS() {
  const ua = navigator.userAgent || '';
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) return { os: null, ios: true, mac: false, touch: true };
  if (/Windows/i.test(ua)) return { os: 'win32', ios: false, mac: false, touch: navigator.maxTouchPoints > 0 };
  if (/Macintosh|Mac OS X/.test(ua)) return { os: 'darwin', ios: false, mac: true, touch: false };
  if (/Linux|X11/.test(ua) && !/Android/i.test(ua)) return { os: 'linux', ios: false, mac: false, touch: false };
  return { os: null, ios: false, mac: false, touch: navigator.maxTouchPoints > 0 };
}

const mb = (size) => `${(Number(size || 0) / 1024 / 1024).toFixed(1)} MB`;

function ProductDownloads({ product, matrix, recommendedOS }) {
  const rows = TARGETS.map(([platform, arch]) => ({ platform, arch, asset: matrix[platform]?.[arch] }));
  const any = rows.some((r) => r.asset);
  return (
    <div className="card">
      <div className="card-head">
        <h3>{product.name}</h3>
        <div className="right">{any ? <StatusPill status="live" /> : <StatusPill status="partial" />}</div>
      </div>
      <p className="tiny" style={{ marginTop: 0 }}>{product.blurb}</p>
      {any ? (
        <table className="tbl">
          <caption className="sr-only">{product.name} downloads in this release</caption>
          <thead><tr><th scope="col">Platform</th><th scope="col">File</th><th scope="col">Size</th><th scope="col">Download</th></tr></thead>
          <tbody>
            {rows.map(({ platform, arch, asset }) => (
              <tr key={`${platform}-${arch}`} className={platform === recommendedOS ? 'row-recommended' : undefined}>
                <td>{OS_LABEL[platform]} · {platform === 'darwin' ? (arch === 'arm64' ? 'Apple silicon' : 'Intel') : ARCH_LABEL[arch]}</td>
                <td className="mono tiny">{asset ? asset.name : <span className="tiny">not in this release</span>}</td>
                <td className="num">{asset ? mb(asset.size) : '-'}</td>
                <td>{asset ? <a className="btn small" href={asset.url}>Download</a> : <span className="tiny">-</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="tiny">This release carries no {product.name} builds. The release page lists what shipped.</div>
      )}
    </div>
  );
}

export default function InstallPage() {
  const [release, setRelease] = useState(null);
  const [releaseErr, setReleaseErr] = useState(null);
  const [detect] = useState(detectOS);
  const [installState, setInstallState] = useState(null);
  const [promptMsg, setPromptMsg] = useState(null);
  const [pwa] = useState(() => ({
    manifest: Boolean(document.querySelector('link[rel=manifest]')),
    serviceWorker: 'serviceWorker' in navigator
  }));

  useEffect(() => {
    api.raw('update_check', {}).then(setRelease).catch((e) => setReleaseErr(e.message));
    return onInstallState(setInstallState);
  }, []);

  const matrix = useMemo(() => downloadsForRelease(release?.assets || []), [release]);
  const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;

  // The one download this machine most likely wants: Desktop for the detected
  // OS. macOS cannot be split into arm64/x64 from the UA alone, so both rows are
  // offered and labelled - never guessed.
  const recommended = detect.os
    ? (detect.os === 'darwin'
      ? (matrix.desktop.darwin.arm64 || matrix.desktop.darwin.x64)
      : matrix.desktop[detect.os]?.x64)
    : null;

  async function doInstall() {
    const r = await promptInstall();
    setPromptMsg(r.outcome === 'accepted'
      ? 'Installing - the app will open in its own window.'
      : r.outcome === 'dismissed'
        ? 'Dismissed. Nothing was installed; you can offer it again from this page.'
        : (r.reason || 'This browser did not offer an install prompt.'));
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Install</h1>
          <p className="sub">
            Five products, one release feed. Every link below is read live from the latest GitHub release -
            the desktop apps, the IDE, GROK BOT, the CLI and the SDK. The website itself installs as a PWA on any phone.
          </p>
        </div>
      </div>

      <Facts items={[
        { k: 'This device', v: detect.mac ? 'Mac' : detect.ios ? 'iPhone / iPad' : detect.os ? OS_LABEL[detect.os] : detect.touch ? 'Touch device' : 'Desktop', d: standalone ? 'running installed' : 'in a browser' },
        { k: 'Latest release', v: release?.ok ? `v${release.version}` : '-', d: release?.ok && release.published_at ? new Date(release.published_at).toLocaleDateString() : (releaseErr || 'reading the feed…') },
        { k: 'PWA manifest', v: pwa.manifest ? 'linked' : 'missing', d: 'Add to Home Screen' },
        { k: 'Service worker', v: pwa.serviceWorker ? 'supported' : 'unavailable', d: 'offline shell' }
      ]} />

      {/* The lead answer for THIS machine. */}
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="card-head">
          <h3>{detect.os ? `Download for ${OS_LABEL[detect.os]}` : 'Downloads'}</h3>
          <div className="right">{release?.ok ? <StatusPill status="live" /> : <StatusPill status="partial" />}</div>
        </div>
        {release?.ok ? (
          <>
            <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
              {recommended && <a className="btn primary" href={recommended.url}>ANTICODEX Desktop v{release.version}{detect.os === 'darwin' && recommended.name.includes('arm64') ? ' (Apple silicon)' : ''}</a>}
              {detect.os === 'darwin' && matrix.desktop.darwin.x64 && recommended?.name !== matrix.desktop.darwin.x64.name && (
                <a className="btn" href={matrix.desktop.darwin.x64.url}>Intel build</a>
              )}
              <a className="btn ghost" href={`https://github.com/ThaddeusHackz/ANTICODEX/releases/tag/v${release.version}`} target="_blank" rel="noreferrer">Release notes</a>
              <a className="btn ghost" href="https://github.com/ThaddeusHackz/ANTICODEX/releases" target="_blank" rel="noreferrer">All releases</a>
            </div>
            {!recommended && detect.os && (
              <div className="tiny" style={{ marginTop: 8 }}>This release has no Desktop build for {OS_LABEL[detect.os]} - the full matrix below shows what shipped.</div>
            )}
            {!detect.os && (
              <div className="tiny" style={{ marginTop: 8 }}>
                {detect.ios ? 'On iPhone/iPad the website installs as a home-screen app - see below.' : 'Pick your platform from the tables below.'}
              </div>
            )}
          </>
        ) : (
          <div className="tiny">
            The release feed could not be read ({releaseErr || 'not checked yet'}). Downloads live on{' '}
            <a href="https://github.com/ThaddeusHackz/ANTICODEX/releases/latest" target="_blank" rel="noreferrer">GitHub Releases</a>{' '}
            - this page never invents a link it cannot verify.
          </div>
        )}
      </div>

      {/* All three Electron products, strict product/platform/arch matching. */}
      <div className="section">
        <h2>Desktop apps</h2>
        <div className="grid">
          {PRODUCTS.map((p) => (
            <ProductDownloads key={p.id} product={p} matrix={matrix[p.id]} recommendedOS={detect.os} />
          ))}
        </div>
      </div>

      {/* CLI + SDK tarballs from the same release. */}
      <div className="section">
        <h2>CLI &amp; SDK</h2>
        <div className="grid two">
          <div className="card">
            <div className="card-head">
              <h3>ANTICODEX CLI</h3>
              <div className="right">{matrix.cli ? <StatusPill status="live" /> : <StatusPill status="partial" />}</div>
            </div>
            {matrix.cli ? (
              <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                <a className="btn small" href={matrix.cli.url}>{matrix.cli.name}</a>
                <span className="tiny">{mb(matrix.cli.size)}</span>
              </div>
            ) : <div className="tiny">No CLI tarball in this release.</div>}
            <CopyField label="Install from the tarball" value={matrix.cli ? `npm install -g ./${matrix.cli.name}` : 'npm install -g ./anticodex-<version>.tgz'} />
            <div className="tiny">The CLI runs the same bridge locally - chat, agents and MCP from your terminal.</div>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>ANTICODEX SDK</h3>
              <div className="right">{matrix.sdk ? <StatusPill status="live" /> : <StatusPill status="partial" />}</div>
            </div>
            {matrix.sdk ? (
              <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                <a className="btn small" href={matrix.sdk.url}>{matrix.sdk.name}</a>
                <span className="tiny">{mb(matrix.sdk.size)}</span>
              </div>
            ) : <div className="tiny">No SDK tarball in this release.</div>}
            <CopyField label="Add to a Node project" value={matrix.sdk ? `npm install ./${matrix.sdk.name}` : 'npm install ./anticodex-sdk-<version>.tgz'} />
            <div className="tiny">Typed client for the bridge actions - the same contract the apps use.</div>
          </div>
        </div>
      </div>

      {/* Phones install the website itself - no App Store, no certificate. */}
      <div className="section">
        <h2>iPhone, iPad &amp; Android</h2>
        <div className="card">
          <div className="card-head">
            <h3>Home-screen app</h3>
            <div className="right"><StatusPill status="live" /><span className="pill">no App Store</span></div>
          </div>
          <p className="tiny" style={{ marginTop: 0 }}>
            The website is an installable PWA, so a phone gets a full-screen app with no Apple or Google account.
            On iPhone/iPad only Safari can install it: tap <b>Share</b> → <b>Add to Home Screen</b> → <b>Add</b>.
            On Android, Chrome offers <b>Install app</b> from its menu.
          </p>
          <div className="tiny">
            A native <code className="code-inline">.ipa</code> shell is also possible with a Mac + Xcode
            (<code className="code-inline">node scripts/build-ios.mjs --team YOURTEAMID</code>) - signing is done by Xcode with your team, never invented here.
          </div>
        </div>
      </div>

      {/* PWA - what THIS browser can do, honestly. */}
      {installState && (
        <div className="section">
          <h2>Install on this browser</h2>
          <div className="card">
            <div className="card-head">
              <h3>Progressive web app</h3>
              <div className="right">
                <StatusPill status={installState.can === 'installed' ? 'live' : installState.can === 'unsupported' ? 'missing' : 'partial'} />
                <span className="pill">{installState.can}</span>
              </div>
            </div>
            {installState.can === 'installed' && <div className="tiny">Already installed - you are reading this in the installed app, not a tab.</div>}
            {installState.can === 'prompt' && (
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <button className="btn small primary" onClick={doInstall}>Install ANTICODEX</button>
                <span className="tiny">Chrome/Edge shows its own install sheet. Nothing is downloaded until you accept.</span>
              </div>
            )}
            {installState.can === 'awaiting-prompt' && (
              <div className="tiny">This browser supports installation but has not offered its prompt yet - use the install icon in the address bar, or visit once more.</div>
            )}
            {installState.can === 'ios-steps' && (
              <ol style={{ paddingLeft: 20, fontSize: 13.5, lineHeight: 1.8, margin: '4px 0 6px' }}>
                <li>Tap the <b>Share</b> button in Safari's toolbar.</li>
                <li>Tap <b>Add to Home Screen</b>.</li>
                <li>Tap <b>Add</b> - the app opens full-screen from the home screen.</li>
              </ol>
            )}
            {installState.can === 'ios-other-browser' && (
              <div className="tiny">On iOS only Safari can add an app to the home screen. Open this page in Safari to install it.</div>
            )}
            {installState.can === 'unsupported' && (
              <div className="tiny">This browser cannot install a web app. The desktop apps above and the PWA on a phone are the two paths that work.</div>
            )}
            {promptMsg && <div className="tiny" style={{ marginTop: 6 }}>{promptMsg}</div>}
            {installState.dismissed && (
              <div className="tiny" style={{ marginTop: 6 }}>
                You dismissed the offer, so the app will not ask for 14 days.{' '}
                <button className="btn tiny ghost" onClick={clearDismiss}>Ask me again</button>
              </div>
            )}
            {!installState.dismissed && installState.can !== 'installed' && installState.can !== 'unsupported' && (
              <button className="btn tiny ghost" style={{ marginTop: 6 }} onClick={dismissInstall}>Not now</button>
            )}
          </div>
        </div>
      )}

      {/* What installation buys - unchanged truth, compact. */}
      <div className="section">
        <h2>What the install adds</h2>
        <table className="tbl">
          <thead><tr><th>Capability</th><th>Browser</th><th>Home-screen (iOS)</th><th>Desktop app</th></tr></thead>
          <tbody>
            {[
              ['Chat, skills, library, connectors', 'yes', 'yes', 'yes'],
              ['Offline shell (app paints without network)', 'yes (service worker)', 'yes', 'yes'],
              ['Local sandbox execution', 'only via a local server', 'no - runs on your server', 'yes'],
              ['Provider keys in the OS keychain', 'no', 'no', 'yes (safeStorage)'],
              ['Auto-update from the release feed', 'instant (it is the site)', 'instant', 'yes (product-matched zip)']
            ].map(([cap, b, i, d]) => (
              <tr key={cap}><td>{cap}</td><td className="tiny">{b}</td><td className="tiny">{i}</td><td className="tiny">{d}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="tiny" style={{ marginTop: 8 }}>
          The browser cannot open an SSH socket or read your filesystem - that is the platform, not a missing feature.
          Unsigned builds: macOS asks once (right-click → Open); Windows SmartScreen offers "Run anyway".
        </div>
      </div>
    </div>
  );
}

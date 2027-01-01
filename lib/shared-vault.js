// ANTICODEX Shared Desktop Vault
// One encrypted OS-keychain-backed vault. It was shared by the three Electron
// apps until they were retired (archive tag `archive/electron-desktop-3.2.1`);
// the Rust apps under rust/ take it over through `acx-secrets`.
//
// Security contract:
//  - Secrets NEVER live in source code.
//  - On desktop, keys are stored under ~/.anticodex/shared-vault.json encrypted
//    with Electron safeStorage (DPAPI / Keychain / libsecret) whenever available.
//  - Also reads an optional user-local ~/.anticodex/.env file on boot without
//    ever modifying repository files.
//  - Hydrates process.env only for keys not already set in the environment.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnvBlock } from './keys.js';

const ENV_NAME = /^[A-Z][A-Z0-9_]{1,60}$/;

export function sharedVaultDir(overrideDir) {
  return overrideDir || process.env.ANTICODEX_SHARED_DIR || path.join(os.homedir(), '.anticodex');
}

export function sharedVaultPath(overrideDir) {
  return path.join(sharedVaultDir(overrideDir), 'shared-vault.json');
}

export function sharedEnvPath(overrideDir) {
  return path.join(sharedVaultDir(overrideDir), '.env');
}

function cleanMap(map) {
  const out = {};
  for (const [k, v] of Object.entries(map || {})) {
    const key = String(k || '').trim();
    const val = String(v == null ? '' : v).trim();
    if (ENV_NAME.test(key) && val) out[key] = val;
  }
  return out;
}

export function createSharedVault({ safeStorage, dir, log = () => {} } = {}) {
  const vaultFile = sharedVaultPath(dir);
  const envFile = sharedEnvPath(dir);
  const canEncrypt = Boolean(safeStorage?.isEncryptionAvailable?.());

  function readRaw() {
    try { return JSON.parse(fs.readFileSync(vaultFile, 'utf8')); } catch { return {}; }
  }

  function writeRaw(obj) {
    fs.mkdirSync(path.dirname(vaultFile), { recursive: true });
    const tmp = `${vaultFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, vaultFile);
  }

  function loadEnvFile() {
    try {
      if (!fs.existsSync(envFile)) return {};
      return parseEnvBlock(fs.readFileSync(envFile, 'utf8'));
    } catch { return {}; }
  }

  function load() {
    const envKeys = loadEnvFile();
    const raw = readRaw();
    let stored = {};
    let encrypted = canEncrypt;
    if (raw.enc && canEncrypt) {
      try {
        stored = cleanMap(JSON.parse(safeStorage.decryptString(Buffer.from(String(raw.enc), 'base64'))));
        encrypted = true;
      } catch (e) {
        log(`shared vault unreadable (${e.message || e})`);
        stored = {};
      }
    } else if (raw.plain && typeof raw.plain === 'object') {
      stored = cleanMap(raw.plain);
      encrypted = false;
      if (canEncrypt && Object.keys(stored).length) {
        save(stored);
        encrypted = true;
      }
    }
    const merged = { ...envKeys, ...stored };
    return { keys: merged, encrypted, count: Object.keys(merged).length };
  }

  function save(map) {
    const merged = cleanMap(map);
    if (canEncrypt) {
      const enc = Buffer.from(safeStorage.encryptString(JSON.stringify(merged))).toString('base64');
      writeRaw({ v: 1, encrypted: true, enc, updated_at: new Date().toISOString() });
      return { ok: true, encrypted: true, saved: Object.keys(merged), count: Object.keys(merged).length };
    }
    writeRaw({ v: 1, encrypted: false, plain: merged, updated_at: new Date().toISOString() });
    return { ok: true, encrypted: false, saved: Object.keys(merged), count: Object.keys(merged).length };
  }

  function merge(patch) {
    const cur = load().keys;
    const next = { ...cur };
    for (const [k, v] of Object.entries(patch || {})) {
      const key = String(k || '').trim();
      const val = String(v == null ? '' : v).trim();
      if (!ENV_NAME.test(key)) continue;
      if (val) next[key] = val;
      else delete next[key];
    }
    const res = save(next);
    hydrateProcessEnv(next, { overwrite: true });
    return res;
  }

  function importEnvText(rawText) {
    const parsed = parseEnvBlock(rawText);
    const keys = Object.keys(parsed);
    if (!keys.length) return { ok: false, error: 'No valid KEY=VALUE lines found.', imported: [] };
    const res = merge(parsed);
    return { ...res, imported: keys };
  }

  function hydrateProcessEnv(explicitKeys, { overwrite = false } = {}) {
    const keys = explicitKeys || load().keys;
    let applied = 0;
    for (const [k, v] of Object.entries(keys)) {
      if (!ENV_NAME.test(k) || !v) continue;
      if (overwrite || !process.env[k]) {
        process.env[k] = v;
        applied++;
      }
    }
    return { ok: true, applied, total: Object.keys(keys).length };
  }

  return {
    load,
    save,
    merge,
    importEnvText,
    hydrateProcessEnv,
    status: () => ({
      path: vaultFile,
      env_file: envFile,
      encrypted: canEncrypt,
      backend: canEncrypt ? 'safeStorage' : 'local-file',
      count: load().count
    })
  };
}

import { createSharedVault } from '../lib/shared-vault.js';

// Where the .exe keeps the provider keys it stores on this machine.
// Electron's safeStorage (DPAPI on Windows, Keychain on macOS, libsecret on
// Linux) when it is available, mirrored into the shared ANTICODEX vault so
// Harness, V3Code IDE, and GROK BOT share one encrypted key store.

const PLAIN_FIELD = 'providerKeys';
const ENC_FIELD = 'providerKeysEnc';
const ENV_NAME = /^[A-Z][A-Z0-9_]{2,60}$/;

function cleanMap(map) {
  const out = {};
  for (const [k, v] of Object.entries(map || {})) {
    const env = String(k || '').trim();
    const value = String(v == null ? '' : v).trim();
    if (ENV_NAME.test(env) && value) out[env] = value;
  }
  return out;
}

export function createKeychain({ safeStorage, readState, writeState, log = () => {}, sharedVaultDir } = {}) {
  const vault = sharedVaultDir !== null ? createSharedVault({ safeStorage, dir: sharedVaultDir, log }) : null;
  const available = Boolean(safeStorage?.isEncryptionAvailable?.());

  function decrypt(raw) {
    if (!raw || raw === 'null') return {};
    if (typeof raw === 'object') return cleanMap(raw);
    if (typeof raw === 'string' && raw.trim().startsWith('{')) {
      try { return cleanMap(JSON.parse(raw)); } catch { return {}; }
    }
    if (!available) {
      try { return cleanMap(JSON.parse(raw)); } catch { return {}; }
    }
    try {
      return cleanMap(JSON.parse(safeStorage.decryptString(Buffer.from(String(raw), 'base64'))));
    } catch (e) {
      log(`keychain unreadable (${e.message || e}) - starting with no saved keys`);
      return {};
    }
  }

  function persist(map) {
    const clean = cleanMap(map);
    if (available) {
      writeState({ [ENC_FIELD]: Buffer.from(safeStorage.encryptString(JSON.stringify(clean))).toString('base64'), [PLAIN_FIELD]: null });
      try { vault?.save(clean); } catch { /* ignore */ }
      return { ok: true, encrypted: true, saved: Object.keys(clean) };
    }
    writeState({ [PLAIN_FIELD]: clean, [ENC_FIELD]: null });
    try { vault?.save(clean); } catch { /* ignore */ }
    return { ok: true, encrypted: false, saved: Object.keys(clean) };
  }

  function load() {
    const state = readState() || {};
    if (state[ENC_FIELD]) return { keys: decrypt(state[ENC_FIELD]), encrypted: true };
    const legacy = state[PLAIN_FIELD];
    const keys = decrypt(legacy);
    if (legacy && available && Object.keys(keys).length) {
      persist(keys);
      return { keys, encrypted: true, migrated: true };
    }
    return { keys, encrypted: available };
  }

  function setOne(env, value) {
    const next = { ...load().keys, [String(env || '').trim()]: String(value == null ? '' : value).trim() };
    if (!next[String(env || '').trim()]) delete next[String(env || '').trim()];
    const out = persist(next);
    return { ...out, count: Object.keys(next).length };
  }

  function remove(env) {
    const next = { ...load().keys };
    delete next[String(env || '').trim()];
    const out = persist(next);
    return { ...out, count: Object.keys(next).length };
  }

  function importEnvText(rawText) {
    if (!vault) return { ok: false, error: 'Shared vault disabled' };
    const res = vault.importEnvText(rawText);
    if (res.ok) persist({ ...load().keys, ...vault.load().keys });
    return res;
  }

  return {
    load,
    save: (map) => persist(map),
    setOne,
    remove,
    importEnvText,
    status: () => ({ available, encrypted: available, backend: available ? 'safeStorage' : 'plaintext-file', shared: vault ? vault.status() : null })
  };
}

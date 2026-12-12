// Persistent store. Supports three backends in order:
//  1) Supabase PostgREST (when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set and healthy)
//  2) Upstash Redis REST (when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set;
//     strictly namespaced under `anticodex:v1:<collection>` for zero-dependency serverless persistence)
//  3) Local JSON file (data/db.json) with read-only memory fallback for desktop/offline/dev.

import fs from 'node:fs';
import path from 'node:path';
import { DATA_PATH, getKey } from './keys.js';
import { scopePredicate, ownMcpRow, credentialPatch, mcpOwner, ownsMcp } from './mcp-scope.js';

const DB_FILE = path.join(DATA_PATH, 'db.json');
const COLL = ['users', 'threads', 'reset_codes', 'mcp_connections', 'generations', 'sessions', 'audit', 'outbox', 'user_keys', 'api_keys', 'policy'];
const REDIS_PREFIX = 'anticodex:v1:';

let memory = null;
let fileWritable = true;
function memoryDb() {
  if (!memory) memory = Object.fromEntries(COLL.map((c) => [c, []]));
  return memory;
}

function loadFile() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { return Object.fromEntries(COLL.map((c) => [c, []])); }
}

function saveFile(db) {
  if (!fileWritable) return false;
  try {
    fs.mkdirSync(DATA_PATH, { recursive: true });
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_FILE);
    return true;
  } catch {
    fileWritable = false;
    memory = db;
    return false;
  }
}

function restConfig() {
  const url = process.env.SUPABASE_URL || getKey('SUPABASE_URL');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || getKey('SUPABASE_SERVICE_ROLE_KEY');
  return url && key ? { url: url.replace(/\/$/, ''), key } : null;
}

function upstashConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || getKey('UPSTASH_REDIS_REST_URL');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || getKey('UPSTASH_REDIS_REST_TOKEN');
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function upstashCmd(commandArgs) {
  const cfg = upstashConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commandArgs),
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return { error: `Upstash HTTP ${res.status}` };
    const data = await res.json().catch(() => null);
    if (!data || data.error) return { error: data?.error || 'Upstash parse error' };
    return { result: data.result };
  } catch (e) {
    return { error: String(e?.message || e) };
  }
}

async function upstashGetAll(collection) {
  const r = await upstashCmd(['HVALS', `${REDIS_PREFIX}${collection}`]);
  if (!r || r.error) return null;
  const arr = Array.isArray(r.result) ? r.result : [];
  const rows = [];
  for (const raw of arr) {
    try { const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw; if (parsed) rows.push(parsed); } catch {}
  }
  return rows;
}

async function upstashSetRow(collection, row) {
  if (!row?.id) return false;
  const r = await upstashCmd(['HSET', `${REDIS_PREFIX}${collection}`, String(row.id), JSON.stringify(normalizeRow(row))]);
  return Boolean(r && !r.error);
}

async function upstashGetRow(collection, id) {
  const r = await upstashCmd(['HGET', `${REDIS_PREFIX}${collection}`, String(id)]);
  if (!r || r.error || !r.result) return null;
  try { return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; } catch { return null; }
}

async function upstashDelRow(collection, id) {
  const r = await upstashCmd(['HDEL', `${REDIS_PREFIX}${collection}`, String(id)]);
  return Boolean(r && !r.error);
}

export function activeStoreBackend() {
  if (restConfig()) return 'supabase';
  if (upstashConfig()) return 'upstash';
  return fileWritable ? 'file' : 'memory';
}

const TIME_FIELDS = ['created_at', 'updated_at', 'expires_at', 'claimed_at', 'connected_at', 'last_test', 'at', 'approved_at', 'used_at'];
const NO_UPDATED_AT = new Set();

function stamped(collection, patch) {
  if (NO_UPDATED_AT.has(collection)) return patch;
  return { ...patch, updated_at: new Date().toISOString() };
}
function noteMissingColumn(collection, message) {
  if (/updated_at/i.test(String(message)) && /does not exist|column|not found|schema/i.test(String(message))) NO_UPDATED_AT.add(collection);
}
function normalizeRow(row) {
  const out = { ...row };
  for (const f of TIME_FIELDS) {
    if (typeof out[f] === 'number') out[f] = new Date(out[f]).toISOString();
  }
  return out;
}

async function rest(collection, { method = 'GET', query = '', body, prefer } = {}) {
  const cfg = restConfig();
  if (!cfg) return null;
  const headers = { apikey: cfg.key, 'Content-Type': 'application/json' };
  if (!/^sb_/i.test(String(cfg.key))) headers.Authorization = `Bearer ${cfg.key}`;
  if (prefer) headers.Prefer = prefer;
  try {
    const payload = Array.isArray(body) ? body.map(normalizeRow) : body ? normalizeRow(body) : undefined;
    const res = await fetch(`${cfg.url}/rest/v1/${collection}${query}`, {
      method, headers, body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(8000)
    });
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = null; }
    if (!res.ok) return { error: data?.message || text.slice(0, 200), status: res.status };
    return { data };
  } catch (e) {
    return { error: String(e.message || e) };
  }
}

function readLocal() {
  if (!fileWritable) return memoryDb();
  const db = loadFile();
  if (memory) {
    for (const c of COLL) {
      const mem = memory[c] || [];
      if (!mem.length) continue;
      db[c] = db[c] || [];
      for (const row of mem) {
        const i = db[c].findIndex((x) => x && x.id === row.id);
        if (i >= 0) db[c][i] = { ...db[c][i], ...row };
        else db[c].push(row);
      }
    }
  }
  return db;
}

function writeLocal(db) {
  memory = db;
  saveFile(db);
  return db;
}

export async function insert(collection, row) {
  row = ownMcpRow(collection, row);
  if (collection === 'mcp_connections') {
    const previous = await findOne(collection, (x) => x.id === row.id);
    if (previous) { await update(collection, (x) => x.id === row.id, credentialPatch(row, previous)); return { ...previous, ...credentialPatch(row, previous) }; }
  }
  const r = await rest(collection, { method: 'POST', body: row, prefer: 'return=representation' });
  if (r && !r.error) return (Array.isArray(r.data) ? r.data[0] : r.data) || row;
  if (upstashConfig()) {
    const saved = await upstashSetRow(collection, row);
    if (saved) return normalizeRow(row);
  }
  const db = readLocal();
  db[collection] = db[collection] || [];
  if (!db[collection].some((x) => x.id === row.id)) db[collection].push(row);
  writeLocal(db);
  return row;
}

export async function find(collection, pred = () => true, limit = 1000) {
  pred = scopePredicate(collection, pred);
  const r = await rest(collection, { query: `?select=*&limit=${Math.min(limit * 4, 20000)}` });
  if (r && !r.error && Array.isArray(r.data)) return r.data.filter(pred).slice(0, limit);
  if (upstashConfig()) {
    const uRows = await upstashGetAll(collection);
    if (uRows !== null) return uRows.filter(pred).slice(0, limit);
  }
  const db = readLocal();
  return (db[collection] || []).filter(pred).slice(0, limit);
}

export async function findWhere(collection, query, pred = () => true, limit = 200) {
  pred = scopePredicate(collection, pred);
  const r = await rest(collection, { query: `?${query}&limit=${Math.min(limit, 1000)}` });
  if (r && !r.error && Array.isArray(r.data)) return r.data.filter(pred).slice(0, limit);
  if (upstashConfig()) {
    const uRows = await upstashGetAll(collection);
    if (uRows !== null) return uRows.filter(pred).slice(0, limit);
  }
  const db = readLocal();
  return (db[collection] || []).filter(pred).slice(0, limit);
}

export async function findOneWhere(collection, query, pred = () => true) {
  const rows = await findWhere(collection, query, pred, 1);
  return rows[0] || null;
}

export async function findOne(collection, pred = () => true) {
  const rows = await find(collection, pred, 1);
  return rows[0] || null;
}

export async function updateById(collection, id, patch) {
  if (collection === 'mcp_connections') return update(collection, (row) => row.id === id, patch);
  if (!id) return 0;
  const run = async (body) => rest(collection, { method: 'PATCH', query: `?id=eq.${encodeURIComponent(id)}`, body, prefer: 'return=representation' });
  if (restConfig()) {
    let r = await run(stamped(collection, patch));
    if (r && r.error && !NO_UPDATED_AT.has(collection)) {
      noteMissingColumn(collection, r.error);
      r = await run(stamped(collection, patch));
    }
    if (r && !r.error) {
      if (Array.isArray(r.data) && r.data.length === 0) {
        const up = await rest(collection, { method: 'POST', body: { ...stamped(collection, patch), id }, prefer: 'return=representation,resolution=merge-duplicates' });
        if (up && !up.error) return 1;
      } else {
        return 1;
      }
    }
  }
  if (upstashConfig()) {
    const cur = (await upstashGetRow(collection, id)) || { id };
    const next = { ...cur, ...stamped(collection, patch), id };
    if (await upstashSetRow(collection, next)) return 1;
  }
  const db = readLocal();
  let hit = 0;
  db[collection] = (db[collection] || []).map((row) => {
    if (row && row.id === id) { hit++; return { ...row, ...stamped(collection, patch) }; }
    return row;
  });
  if (!hit) db[collection].push({ id, ...stamped(collection, patch) });
  writeLocal(db);
  return 1;
}

export async function update(collection, pred, patch) {
  pred = scopePredicate(collection, pred);
  const patchFor = (row) => (collection === 'mcp_connections' ? credentialPatch(patch, row) : patch);
  const rows = await find(collection, pred, 20000);
  if (!rows.length) return 0;
  if (restConfig()) {
    let count = 0;
    for (const row of rows) {
      let r = await rest(collection, { method: 'PATCH', query: `?id=eq.${encodeURIComponent(row.id)}`, body: stamped(collection, patchFor(row)), prefer: 'return=representation' });
      if (r && r.error && !NO_UPDATED_AT.has(collection)) {
        noteMissingColumn(collection, r.error);
        r = await rest(collection, { method: 'PATCH', query: `?id=eq.${encodeURIComponent(row.id)}`, body: stamped(collection, patchFor(row)), prefer: 'return=representation' });
      }
      if (r && !r.error) { count++; continue; }
      if (upstashConfig() && await upstashSetRow(collection, { ...row, ...stamped(collection, patchFor(row)) })) { count++; continue; }
      const db = readLocal();
      db[collection] = (db[collection] || []).map((x) => (x.id === row.id ? { ...x, ...patchFor(x) } : x));
      writeLocal(db);
      count++;
    }
    return count;
  }
  if (upstashConfig()) {
    let count = 0;
    for (const row of rows) {
      if (await upstashSetRow(collection, { ...row, ...stamped(collection, patchFor(row)) })) count++;
    }
    return count;
  }
  const db = readLocal();
  db[collection] = db[collection] || [];
  let count = 0;
  db[collection] = db[collection].map((row) => {
    if (pred(row)) { count++; return { ...row, ...stamped(collection, patchFor(row)) }; }
    return row;
  });
  writeLocal(db);
  return count;
}

export async function remove(collection, pred) {
  pred = scopePredicate(collection, pred);
  const rows = await find(collection, pred, 20000);
  if (!rows.length) return 0;
  if (restConfig()) {
    let count = 0;
    for (const row of rows) {
      const r = await rest(collection, { method: 'DELETE', query: `?id=eq.${encodeURIComponent(row.id)}` });
      if (r && !r.error) count++;
    }
    if (count) {
      const db = readLocal();
      db[collection] = (db[collection] || []).filter((row) => !pred(row));
      writeLocal(db);
      return count;
    }
  }
  if (upstashConfig()) {
    let count = 0;
    for (const row of rows) {
      if (await upstashDelRow(collection, row.id)) count++;
    }
    return count;
  }
  const db = readLocal();
  const before = (db[collection] || []).length;
  db[collection] = (db[collection] || []).filter((row) => !pred(row));
  writeLocal(db);
  return before - db[collection].length;
}

export async function audit(entry) {
  return insert('audit', { id: `aud_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, at: new Date().toISOString(), ...entry });
}

export async function saveUserKey(email, keyEnv, value) {
  const existing = await find('user_keys', (k) => k.email === email && k.key_env === keyEnv);
  if (existing[0]) {
    await update('user_keys', (k) => k.id === existing[0].id, { value });
    return { ...existing[0], value };
  }
  return insert('user_keys', {
    id: `uk_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    email, key_env: keyEnv, value, created_at: new Date().toISOString()
  });
}

export async function userKeyMap(email) {
  if (!email) return {};
  const rows = await find('user_keys', (k) => k.email === email, 500);
  const map = {};
  for (const r of rows) if (r.value) map[r.key_env] = r.value;
  return map;
}

export async function deleteUserKey(email, keyEnv) {
  return remove('user_keys', (k) => k.email === email && k.key_env === keyEnv);
}

export async function claimMcpOAuth(id) {
  const owner = mcpOwner(); if (!owner || !id) return null;
  const now = new Date().toISOString();
  if (restConfig()) {
    const r = await rest('sessions', { method: 'PATCH', query: `?id=eq.${encodeURIComponent(id)}&kind=eq.mcp-oauth&owner_id=eq.${encodeURIComponent(owner)}&used=eq.false&expires_at=gt.${encodeURIComponent(now)}`, body: { used: true }, prefer: 'return=representation' });
    return r && !r.error && Array.isArray(r.data) ? r.data[0] || null : null;
  }
  if (upstashConfig()) {
    const row = await upstashGetRow('sessions', id);
    if (!row || row.kind !== 'mcp-oauth' || !ownsMcp(row, owner) || row.used !== false || new Date(row.expires_at).getTime() <= Date.now()) return null;
    row.used = true;
    await upstashSetRow('sessions', row);
    return { ...row };
  }
  const db = readLocal();
  const row = (db.sessions || []).find((x) => x.id === id && x.kind === 'mcp-oauth' && ownsMcp(x, owner) && x.used === false && new Date(x.expires_at).getTime() > Date.now());
  if (!row) return null; row.used = true; writeLocal(db); return { ...row };
}

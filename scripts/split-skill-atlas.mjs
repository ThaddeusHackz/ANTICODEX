#!/usr/bin/env node
// Split the skill atlas index into part files.
//
// `index.json` used to be one ~45 MB file (45k skill rows). Single files that
// big break real package pipelines: the website deploy rejects files over
// 25 MB, and the desktop/IDE/GROK BOT zips are slower to download and extract
// for the same reason. The shipped artifact becomes a small `index.json`
// manifest (`skill_shards` array) plus `index-parts/index-skills-NN.json`
// part files, each far under the limit. `lib/skillkit.js` reassembles the
// rows on load, so every API response is byte-identical.
//
// Idempotent: reads a monolithic OR already-split index and rewrites it. Runs
// automatically at the end of `scripts/build-skill-atlas.mjs`; safe standalone.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ATLAS = path.join(ROOT, 'web', 'public', 'skills-atlas');
const INDEX = path.join(ATLAS, 'index.json');
const PARTS = path.join(ATLAS, 'index-parts');
const PART_SKILLS = 6000; // ~1 KB of metadata per row -> ~6 MB per part
const MAX_PART_BYTES = 24 * 1024 * 1024; // hard guard under the 25 MB limit

export function splitSkillAtlas({ log = () => {} } = {}) {
  const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  const skills = Array.isArray(index.skills) ? index.skills : [];

  fs.rmSync(PARTS, { recursive: true, force: true });
  fs.mkdirSync(PARTS, { recursive: true });

  const names = [];
  let maxPartBytes = 0;
  for (let i = 0; i < skills.length; i += PART_SKILLS) {
    const name = `index-skills-${String(i / PART_SKILLS).padStart(2, '0')}.json`;
    const text = JSON.stringify({ skills: skills.slice(i, i + PART_SKILLS) });
    const bytes = Buffer.byteLength(text);
    if (bytes > MAX_PART_BYTES) {
      throw new Error(`part ${name} is ${(bytes / 1024 / 1024).toFixed(1)} MB; lower PART_SKILLS`);
    }
    fs.writeFileSync(path.join(PARTS, name), text);
    names.push(name);
    maxPartBytes = Math.max(maxPartBytes, bytes);
  }

  // The manifest keeps every other field (count, tiers, sources, tags,
  // generated_at, body-shard list) so callers that never touch the rows are
  // unaffected. `skills` becomes an empty array: rows live in the parts.
  const manifest = { ...index, skills: [], skill_shards: names };
  fs.writeFileSync(INDEX, JSON.stringify(manifest));

  const indexMB = (fs.statSync(INDEX).size / 1024 / 1024).toFixed(2);
  const partMB = (maxPartBytes / 1024 / 1024).toFixed(2);
  log(`split atlas: ${skills.length} skills -> ${names.length} parts (largest ${partMB} MB), manifest ${indexMB} MB`);
  return { parts: names.length, count: skills.length, maxPartBytes, indexBytes: fs.statSync(INDEX).size };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  splitSkillAtlas({ log: (m) => console.log(m) });
}

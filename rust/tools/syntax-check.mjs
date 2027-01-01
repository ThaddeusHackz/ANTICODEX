#!/usr/bin/env node
// Parse-only Rust check.
//
// Why this exists: the tree under rust/ was authored in an environment with no
// cargo, no rustc and no crates.io access. That is not a reason to ship text
// that might not even parse, so every .rs file is parsed with the official
// tree-sitter-rust grammar (compiled to WASM) and any ERROR or MISSING node
// fails the run.
//
// What it proves: the files are syntactically valid Rust.
// What it does NOT prove: that they type-check, borrow-check or link. Only
// `cargo test` in .github/workflows/rust.yml can say that, and until that
// workflow is green nothing in this directory should be described as building.
//
// Usage:  npm install && node syntax-check.mjs [dir]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Language, Parser } from 'web-tree-sitter';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[2] || path.join(here, '..'));
const grammar = path.join(here, 'node_modules', 'tree-sitter-wasms', 'out', 'tree-sitter-rust.wasm');

if (!fs.existsSync(grammar)) {
  console.error(`missing grammar: ${grammar}\nrun: npm install --prefix ${here}`);
  process.exit(2);
}

await Parser.init();
const language = await Language.load(grammar);
const parser = new Parser();
parser.setLanguage(language);

const collect = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'target' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (entry.name.endsWith('.rs')) out.push(full);
  }
  return out;
};

let failed = 0;
const files = collect(root).sort();
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const tree = parser.parse(source);
  const relative = path.relative(root, file);
  if (!tree.rootNode.hasError) {
    console.log(`✓ ${relative}`);
    continue;
  }
  failed += 1;
  console.error(`✗ ${relative}`);
  const visit = (node) => {
    if (node.type === 'ERROR' || node.isMissing) {
      const line = source.split('\n')[node.startPosition.row] || '';
      console.error(
        `    ${node.isMissing ? 'missing' : 'error'} at ${node.startPosition.row + 1}:${node.startPosition.column + 1}  ${line.slice(node.startPosition.column, node.startPosition.column + 70)}`
      );
    }
    for (const child of node.children) visit(child);
  };
  visit(tree.rootNode);
}

console.log(`\n${files.length} Rust files parsed, ${failed} with syntax errors`);
console.log('parse-only: this is not a build. cargo test is the build.');
process.exit(failed ? 1 : 0);

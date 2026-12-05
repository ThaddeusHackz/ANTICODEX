// Vendors the Monaco AMD build into web/public/monaco so the editor loads
// locally (website, desktop and offline) without touching the JS bundle.
// Runs as web's prebuild; the output is gitignored and regenerated per build.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(web, 'node_modules', 'monaco-editor', 'min', 'vs');
const dest = path.join(web, 'public', 'monaco', 'vs');

if (!fs.existsSync(src)) {
  console.error('vendor-monaco: monaco-editor is not installed; run npm ci in web/ first.');
  process.exit(1);
}
fs.rmSync(path.join(web, 'public', 'monaco'), { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
console.log(`vendor-monaco: copied ${src} -> ${dest}`);
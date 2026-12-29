#!/usr/bin/env node
// Builds the small package you give to other people once your server is online:
// the skills plus your server's address. No keys and nothing to install on their side.
//   node scripts/make-release.mjs https://brand.example.com
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const url = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https:\/\/[^/]+$/.test(url)) {
  console.error('Give your server address, like: node scripts/make-release.mjs https://brand.example.com');
  process.exit(1);
}
const out = path.join(root, 'release', 'brand-builder');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const dir of ['.claude-plugin', 'skills', 'LICENSE']) fs.cpSync(path.join(root, dir), path.join(out, dir), { recursive: true });
fs.writeFileSync(path.join(out, '.mcp.json'), `${JSON.stringify({ mcpServers: { 'brand-builder': { type: 'http', url: `${url}/mcp` } } }, null, 2)}\n`);
fs.writeFileSync(path.join(out, 'README.md'), `# Brand Builder

1. Add this plugin to your AI app (or add \`${url}/mcp\` as a custom connector).
2. A page opens. Tap the platform you use and log in. Press Done.
3. Say "set up my brand".
`);
console.log(`Ready: ${out}`);

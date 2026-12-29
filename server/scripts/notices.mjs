// Writes THIRD-PARTY-NOTICES.md from what esbuild actually put into dist/server.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const server = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const meta = JSON.parse(fs.readFileSync(path.join(server, 'dist', 'meta.json'), 'utf8'));
const dirs = new Set();
for (const input of Object.keys(meta.inputs)) {
  const at = input.lastIndexOf('node_modules/');
  if (at < 0) continue;
  const [first, second] = input.slice(at + 13).split('/');
  dirs.add(input.slice(0, at + 13) + (first.startsWith('@') ? `${first}/${second}` : first));
}

const found = new Map();
for (const dir of dirs) {
  const pkg = JSON.parse(fs.readFileSync(path.join(server, dir, 'package.json'), 'utf8'));
  const files = fs.readdirSync(path.join(server, dir)).filter((f) => /^(licen[sc]e|copying|notice)/i.test(f)).sort();
  const text = files.map((f) => fs.readFileSync(path.join(server, dir, f), 'utf8').trim()).join('\n\n');
  const author = typeof pkg.author === 'string' ? pkg.author.replace(/\s*[<(].*/, '') : pkg.author?.name;
  const source = (pkg.repository?.url || (typeof pkg.repository === 'string' ? pkg.repository : '')).replace(/^git\+/, '').replace(/\.git$/, '');
  found.set(`${pkg.name} ${pkg.version}`, { licence: pkg.license || 'see text', author, text, source });
}

const parts = [...found].sort(([a], [b]) => a.localeCompare(b)).map(([name, p]) =>
  `## ${name} (${p.licence})\n\n${p.text ? `\`\`\`\n${p.text}\n\`\`\`` : `No licence file in the package. Author: ${p.author || 'see the package page on npm'}.${p.source ? ` Source code: ${p.source}` : ''}${p.licence === 'MPL-2.0' ? ' Licence text: https://www.mozilla.org/MPL/2.0/' : ''}`}`);

fs.writeFileSync(path.join(server, '..', 'THIRD-PARTY-NOTICES.md'), `# Third-party notices

The MIT licence in [LICENSE](LICENSE) covers this project's own code and text. The parts below belong to others and keep their own licences.

## Files shipped as they are

| Part | Licence | Notice |
|---|---|---|
| Inter (\`server/assets/fonts/Inter-*\`), trimmed to drop hinting | SIL Open Font License 1.1 | [LICENSE-Inter.txt](server/assets/fonts/LICENSE-Inter.txt) |
| Bricolage Grotesque (\`server/assets/fonts/Bricolage-*\`) | SIL Open Font License 1.1 | [LICENSE-BricolageGrotesque.txt](server/assets/fonts/LICENSE-BricolageGrotesque.txt) |
| Instrument Serif (\`server/assets/fonts/InstrumentSerif-*\`) | SIL Open Font License 1.1 | [LICENSE-InstrumentSerif.txt](server/assets/fonts/LICENSE-InstrumentSerif.txt) |
| resvg (\`server/assets/resvg.wasm\`), unchanged | Mozilla Public License 2.0 | [LICENSE-resvg.txt](server/assets/LICENSE-resvg.txt) |
| [Contributor Covenant](https://www.contributor-covenant.org) 2.1 (\`CODE_OF_CONDUCT.md\`), reporting contact changed | CC BY 4.0 | attribution inside the file |

ffmpeg and faster-whisper are not shipped. You install them yourself.

# Packages bundled into server/dist/server.mjs

${parts.join('\n\n')}
`);
console.log(`THIRD-PARTY-NOTICES.md: ${found.size} bundled packages`);

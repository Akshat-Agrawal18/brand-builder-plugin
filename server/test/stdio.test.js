import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fakeKeys, startFakePlatforms } from '../src/demo.js';
import { browser, csrfOf, tmpDir } from './helpers.js';

const entry = process.env.BB_ENTRY || fileURLToPath(new URL('../src/index.js', import.meta.url));
const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test('installed on one computer: link, one tap, approve, published', async (t) => {
  const fake = await startFakePlatforms();
  const port = await freePort();
  const transport = new StdioClientTransport({ command: process.execPath, args: [entry, '--stdio'], env: { ...fakeKeys(), BB_DATA_DIR: tmpDir(), BB_PORT: String(port), BB_TEST_API_BASE: fake.url }, stderr: 'pipe' });
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(transport);
  t.after(async () => { await client.close(); await fake.close(); });
  const call = async (name, args = {}) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);

  const base = `http://localhost:${port}`;
  const web = browser(base, base);
  assert.equal((await fetch(`${base}/connect`)).status, 401, 'no key, no access');
  const { open_this } = await call('get_connect_link');
  let page = (await web.follow(open_this)).text;
  const connected = await web.post(`${base}/connect/threads`, { csrf: csrfOf(page), token: 'pretend-token' });
  page = (await web.follow(`${base}${connected.headers.get('location')}`)).text;
  assert.match(page, /class="on">Threads/);
  await call('queue_posts', { posts: [{ platforms: ['threads'], text: 'Hello from my laptop' }] });
  const approve = (await web.follow(`${base}/approve`)).text;
  const fields = { csrf: csrfOf(approve) };
  for (const [, name, value] of approve.matchAll(/name="(p_[^"]+_seen)" value="([^"]+)"/g)) fields[name] = value;
  await web.post(`${base}/approve`, fields);
  let post;
  for (let i = 0; i < 50; i++) {
    [post] = (await call('list_posts')).posts;
    if (post.status === 'published') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(post.status, 'published');
});

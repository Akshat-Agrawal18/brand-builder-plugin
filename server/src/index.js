#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createApp, createContext } from './app.js';
import { loadConfig } from './config.js';
import { createMcpServer } from './mcp.js';
import { startScheduler } from './scheduler.js';

// Modes:
//   node index.js            a server with the web pages, the publisher and /mcp (what you deploy)
//   node index.js --stdio    the same, started by an AI app on your own computer
//   node index.js --demo     pretend platforms, to try the flow with no keys and nothing real
const args = new Set(process.argv.slice(2));
const stdio = args.has('--stdio');
const log = (message) => console.error(`[brand-builder] ${message}`);

let config;
if (args.has('--demo')) {
  const { demoConfig } = await import('./demo.js');
  config = await demoConfig();
} else {
  config = loadConfig();
}
const ctx = createContext(config);

// Whoever holds the port serves the pages and publishes. A second copy only answers tools.
function serve() {
  return new Promise((resolve) => {
    const server = createApp(ctx).listen(config.port, config.host);
    server.once('listening', () => {
      const scheduler = startScheduler(ctx);
      ctx.wake = () => setImmediate(scheduler.tick);
      log(`pages and publisher running at ${config.publicUrl}`);
      resolve(true);
    });
    server.once('error', (error) => {
      if (error.code !== 'EADDRINUSE' || !stdio) {
        log(error.message);
        process.exit(1);
      }
      setTimeout(serve, 30_000).unref();
      resolve(false);
    });
  });
}

await serve();

if (stdio) {
  ctx.store.update((db) => { ctx.store.user(db, 'local'); });
  const server = createMcpServer(ctx, 'local', { local: true });
  await server.connect(new StdioServerTransport());
  // The AI app closing its end means we are done.
  process.stdin.on('close', () => process.exit(0));
} else if (config.loopback) {
  log(`connect your accounts: ${config.publicUrl}/connect?k=${ctx.sessions.localKey()}`);
}

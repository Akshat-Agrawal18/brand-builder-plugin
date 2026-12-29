import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { accountService } from './accounts.js';
import { oauthProvider, sessionService } from './auth.js';
import { createMcpServer } from './mcp.js';
import { mediaService } from './media.js';
import { postService } from './posts.js';
import { openStore } from './store.js';
import { webRoutes } from './web/routes.js';
import { studioService } from './studio/service.js';

export function createContext(config) {
  const ctx = { config, store: openStore(config) };
  ctx.media = mediaService(config, ctx.store);
  ctx.studio = studioService(ctx);
  ctx.accounts = accountService(ctx);
  ctx.posts = postService(ctx);
  ctx.sessions = sessionService(ctx);
  ctx.provider = oauthProvider(ctx);
  return ctx;
}

export function createApp(ctx) {
  const { config, provider } = ctx;
  const app = express();
  app.disable('x-powered-by');
  if (!config.loopback) app.set('trust proxy', 1);

  // On your own computer, refuse other host names so a website cannot reach in by renaming itself.
  if (config.loopback) {
    app.use((req, res, next) => (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '') ? next() : res.status(403).send('Forbidden')));
  }

  const resource = new URL(`${config.publicUrl}/mcp`);
  app.use(mcpAuthRouter({ provider, issuerUrl: new URL(config.publicUrl), resourceServerUrl: resource, resourceName: 'Brand Builder', scopesSupported: ['posts'] }));

  const auth = requireBearerAuth({ verifier: provider, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource) });
  app.post('/mcp', auth, express.json({ limit: '1mb' }), async (req, res) => {
    const server = createMcpServer(ctx, req.auth.extra.userId, { local: false });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.all('/mcp', auth, (req, res) => res.set('Allow', 'POST').status(405).end());

  app.use(webRoutes(ctx));
  app.use((error, req, res, _next) => {
    console.error(`[web] ${req.method} ${req.path}: ${error.message}`);
    res.status(error.status || 500).send(error.status === 413 ? 'That file is too large.' : 'Something went wrong. Please try again.');
  });
  return app;
}

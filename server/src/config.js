import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Owner settings. Read from the environment, then from <dataDir>/keys.env for local use.
// End users of a deployed server never see any of this.
function readKeysFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && match[2]) out[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

export function loadConfig(env = process.env, overrides = {}) {
  const dataDir = overrides.dataDir || env.BB_DATA_DIR || path.join(os.homedir(), '.brand-builder');
  const all = { ...readKeysFile(path.join(dataDir, 'keys.env')), ...env, ...overrides.env };
  const port = Number(overrides.port ?? all.BB_PORT ?? all.PORT ?? 8787);
  const publicUrl = (overrides.publicUrl || all.BB_PUBLIC_URL || all.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  const loopback = ['localhost', '127.0.0.1'].includes(new URL(publicUrl).hostname);
  return {
    env: all,
    dataDir,
    port,
    publicUrl,
    host: all.BB_HOST || (loopback ? '127.0.0.1' : '0.0.0.0'),
    loopback,
    // Stand-in platform server for tests and --demo. Never set this on a real deployment.
    testApiBase: overrides.testApiBase || all.BB_TEST_API_BASE || '',
    allowedRedirectHosts: (all.BB_ALLOWED_REDIRECT_HOSTS || 'claude.ai,claude.com,chatgpt.com').split(',').map((h) => h.trim()).filter(Boolean),
    missedAfterHours: Number(all.BB_MISSED_AFTER_HOURS || 6),
    dailyCap: Number(all.BB_DAILY_CAP || 10),
    graphVersion: all.BB_GRAPH_VERSION || 'v26.0',
    linkedinVersion: all.LINKEDIN_VERSION || '202611',
    tiktokAudited: all.TIKTOK_AUDITED === '1',
    contactEmail: all.BB_CONTACT_EMAIL || '',
    operatorName: all.BB_OPERATOR_NAME || 'the operator of this server',
  };
}

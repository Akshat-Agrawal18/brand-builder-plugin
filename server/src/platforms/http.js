// All platform traffic goes through here: errors become short readable messages that never
// include tokens, and tests can point every platform host at a stand-in server.
export class PlatformError extends Error {
  constructor(message, { status, needsReconnect = false } = {}) {
    super(message);
    this.status = status;
    this.needsReconnect = needsReconnect;
  }
}

export function rewrite(config, url) {
  if (!config.testApiBase) return url;
  const u = new URL(url);
  return `${config.testApiBase}/${u.host}${u.pathname}${u.search}`;
}

export async function call(config, url, { method = 'GET', token, headers = {}, json, form, multipart, body, expect = 'json', timeoutMs = 120_000 } = {}) {
  const init = { method, headers: { ...headers }, signal: AbortSignal.timeout(timeoutMs) };
  if (token) init.headers.Authorization ??= `Bearer ${token}`;
  if (json !== undefined) {
    init.headers['Content-Type'] ??= 'application/json; charset=UTF-8';
    init.body = JSON.stringify(json);
  } else if (form) {
    init.body = new URLSearchParams(dropEmpty(form));
  } else if (multipart) {
    const data = new FormData();
    for (const [name, value] of Object.entries(dropEmpty(multipart))) {
      if (value?.bytes) data.set(name, new Blob([value.bytes], { type: value.type }), value.name);
      else data.set(name, String(value));
    }
    init.body = data;
  } else if (body) {
    init.body = body;
  }
  const response = await fetch(rewrite(config, url), init);
  const text = await response.text();
  let data = text;
  try {
    data = text ? JSON.parse(text) : {};
  } catch { /* not JSON */ }
  const apiError = data?.error && !(data.error.code === 'ok') ? data.error : null;
  if (!response.ok || apiError) {
    const reason = apiError?.message || data?.error_description || data?.detail || data?.message || data?.title || (typeof apiError === 'string' ? apiError : apiError?.code) || text.slice(0, 200) || response.statusText;
    throw new PlatformError(`${new URL(url).host} said ${response.status}: ${scrub(String(reason))}`, {
      status: response.status,
      needsReconnect: response.status === 401 || apiError?.code === 190 || apiError?.code === 'access_token_invalid',
    });
  }
  return expect === 'response' ? { data, headers: response.headers, status: response.status } : data;
}

export const scrub = (text) => text.replace(/(access_token|client_secret|refresh_token|accessJwt|refreshJwt|api_?key|password|Bearer)([=\s:"]+)[A-Za-z0-9._~+/-]{8,}/gi, '$1$2[hidden]');

const dropEmpty = (object) => Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const query = (params) => new URLSearchParams(dropEmpty(params)).toString();

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Wait for a platform to finish processing an upload.
export async function poll(config, check, { tries = 60, everyMs = 5000 } = {}) {
  for (let i = 0; i < tries; i++) {
    const result = await check();
    if (result) return result;
    await sleep(config.testApiBase ? 5 : everyMs);
  }
  throw new PlatformError('The platform was still processing the upload after several minutes.');
}

export const expiry = (seconds) => (seconds ? Date.now() + Number(seconds) * 1000 : null);

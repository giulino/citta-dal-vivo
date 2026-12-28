import { DurableObject } from 'cloudflare:workers';

const PORT = 3000;
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 min; kept warm by cron trigger
const SINGLETON_NAME = 'firenze-v1';

function buildContainerRequest(request) {
  const url = new URL(request.url);
  url.protocol = 'http:';
  url.host = 'container';
  const headers = new Headers(request.headers);
  headers.delete('host');
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('x-forwarded-for', clientIp);
  return new Request(url, {
    method: request.method,
    headers,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    redirect: 'manual'
  });
}

export class CityContainer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.starting = null;
    if (ctx.container?.running) {
      void ctx.blockConcurrencyWhile(() =>
        ctx.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS)
      );
    }
  }

  async ensureReady() {
    const container = this.ctx.container;
    if (!container) throw new Error('Container binding is not configured');
    if (!container.running) {
      const env = {
        PORT: String(PORT),
        TRUST_PROXY: '1',
        CONTACT: this.env.CONTACT || 'https://cittadalvivo.it'
      };
      if (this.env.COMMUNITY_SECRET) env.COMMUNITY_SECRET = this.env.COMMUNITY_SECRET;
      container.start({
        image: container.images.base,
        instance: 'standard-1',
        enableInternet: true,
        env
      });
    }
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);

    const port = container.getTcpPort(PORT);
    let lastError;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const res = await port.fetch('http://container/health', {
          signal: AbortSignal.timeout(1000)
        });
        await res.body?.cancel();
        if (res.ok) return;
        lastError = new Error(`Health check returned ${res.status}`);
      } catch (err) {
        lastError = err;
        await scheduler.wait(250);
      }
    }
    throw new Error('Container did not become ready on port 3000', { cause: lastError });
  }

  async fetch(request) {
    this.starting ??= this.ensureReady().finally(() => {
      this.starting = null;
    });
    await this.starting;
    return this.ctx.container.getTcpPort(PORT).fetch(buildContainerRequest(request));
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/health') {
      return env.CITY_CONTAINER.getByName(SINGLETON_NAME).fetch(request);
    }
    if (url.pathname === '/privacy') {
      const privacyUrl = new URL('/privacy.html', url);
      return env.ASSETS.fetch(new Request(privacyUrl, request));
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      env.CITY_CONTAINER.getByName(SINGLETON_NAME)
        .fetch('http://container/health')
        .then(r => r.body?.cancel())
        .catch(() => {})
    );
  }
};

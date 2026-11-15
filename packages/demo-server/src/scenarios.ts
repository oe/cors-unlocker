import type { Hono, Context, Next } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { readFileSync } from 'node:fs';

/** Synthetic, local-only fixtures. No incoming credentials or user values are echoed. */
export function installScenarioFixtures(app: Hono) {
  let lastTimestamp = 0;
  let sequence = 0;
  const sample = (stale = false) => {
    lastTimestamp = Math.max(Date.now(), lastTimestamp + 1);
    return {
      sampleData: true,
      source: stale ? 'synthetic-stale-fixture' : 'local-fixture',
      symbol: 'DEMO-USD',
      price: 42.25,
      updatedAt: stale ? 946684800000 : lastTimestamp,
      sequence: ++sequence,
    };
  };
  const localOnly = async (c: Context, next: Next) => {
    const host = new URL(c.req.url).hostname;
    const address = getConnInfo(c).remote.address;
    const localAddress = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
    if (!localAddress || !['localhost', '127.0.0.1', '[::1]'].includes(host)) {
      return c.json({ error: 'Local synthetic fixture only' }, 403);
    }
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    await next();
  };
  app.use('/scenarios', localOnly);
  app.use('/scenarios/*', localOnly);
  app.use('/scenario-api/*', localOnly);
  app.get('/scenarios', c => c.redirect('/scenarios/'));
  app.get('/scenarios/', c => c.html(readFileSync(new URL('../public/scenarios.html', import.meta.url), 'utf8')));
  app.get('/scenarios/app.js', c => {
    c.header('Content-Type', 'text/javascript; charset=utf-8');
    return c.body(readFileSync(new URL('../public/scenarios.js', import.meta.url), 'utf8'));
  });
  for (const route of ['data', 'http', 'network', 'slow']) {
    app.get('/scenario-api/' + route, c => c.json(sample()));
  }
  // Explicit fallback fixtures preserve the actual response semantics on Firefox.
  app.get('/scenario-api/stale', c => c.json(sample(true)));
  app.get('/scenario-api/unavailable', c => c.json({ sampleData: true, error: 'Synthetic service unavailable' }, 503));
  app.get('/scenario-api/slow-fixture', async c => {
    await new Promise(resolve => setTimeout(resolve, 1200));
    return c.json(sample());
  });
}

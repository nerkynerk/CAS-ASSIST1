import { once } from 'node:events';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { app } from '../src/app.js';

vi.mock('../src/config.js', () => ({
  config: { allowedOrigins: ['https://cas-assist.vercel.app'], REQUEST_TIMEOUT_MS: 15_000 },
}));
vi.mock('../src/supabase.js', () => ({ adminSupabase: {} }));

let server: ReturnType<typeof app.listen>;
let classifierUrl: string;

beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Local HTTP server is unavailable.');
  classifierUrl = `http://127.0.0.1:${address.port}/api/ai/classify`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

it.each(['OPTIONS', 'POST'])('rejects %s from an unlisted origin with 403 and no CORS grant', async method => {
  const response = await fetch(classifierUrl, {
    method,
    headers: { origin: 'https://unapproved.example', 'access-control-request-method': 'POST' },
  });

  expect(response.status).toBe(403);
  expect(response.headers.get('access-control-allow-origin')).toBeNull();
  expect(await response.json()).toEqual({ error: 'Origin not allowed.' });
});

it('allows an exact-origin preflight but requires authentication on the actual POST', async () => {
  const origin = 'https://cas-assist.vercel.app';
  const preflight = await fetch(classifierUrl, {
    method: 'OPTIONS',
    headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' },
  });
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get('access-control-allow-origin')).toBe(origin);
  expect(preflight.headers.get('access-control-allow-headers')).toContain('authorization');

  const response = await fetch(classifierUrl, { method: 'POST', headers: { origin } });
  expect(response.status).toBe(401);
  expect(response.headers.get('access-control-allow-origin')).toBe(origin);
});

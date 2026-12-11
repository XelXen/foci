import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OpenAiCompatClient } from './client.ts';
import { TokenBucket } from './ratelimit.ts';

// Local mock of the NIM OpenAI-compatible API: the harness is tested without a key.
let server: Server;
let base = '';
let calls = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ data: [{ id: 'meta/llama-3.1-8b-instruct' }, { id: 'nvidia/nv-embed-v1' }] }));
      return;
    }
    calls++;
    if (calls === 1) {
      res.statusCode = 429;
      res.end('slow down');
      return;
    }
    res.setHeader('content-type', 'text/event-stream');
    const send = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    setTimeout(() => {
      send({ choices: [{ delta: { content: '{"label":' } }] });
      send({ choices: [{ delta: { content: '"on_task","confidence":0.9}' } }] });
      send({ choices: [], usage: { completion_tokens: 12 } });
      res.end('data: [DONE]\n\n');
    }, 30);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => server.close());

describe('OpenAiCompatClient against a mock server', () => {
  const timer = { now: () => performance.now(), sleep: async () => {} };

  it('discovers models', async () => {
    const c = new OpenAiCompatClient({ baseUrl: base, apiKey: 'test', bucket: new TokenBucket(600, 10), timer });
    expect((await c.listModels()).map((m) => m.id)).toContain('meta/llama-3.1-8b-instruct');
  });

  it('streams, measures TTFT, retries a 429 and lowers the rate', async () => {
    const bucket = new TokenBucket(600, 10);
    const c = new OpenAiCompatClient({ baseUrl: base, apiKey: 'test', bucket, timer });
    const r = await c.chat('m', [{ role: 'user', content: 'x' }]);
    expect(r.text).toBe('{"label":"on_task","confidence":0.9}');
    expect(r.retries).toBe(1);
    expect(r.completionTokens).toBe(12);
    expect(r.ttftMs).toBeGreaterThanOrEqual(20);
    expect(r.totalMs).toBeGreaterThanOrEqual(r.ttftMs);
    expect(bucket.currentRpm).toBe(480);
  });
});

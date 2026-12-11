import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { OpenAiCompatClient } from './client.ts';
import { loadEnv, nimConfig } from './env.ts';
import { defaultBucket, smoke } from './smoke.ts';
import { bench, benchAsk } from './bench.ts';

loadEnv();
const [cmd, ...rest] = process.argv.slice(2);
const { baseUrl, apiKey } = nimConfig();

if (!apiKey) {
  console.error('NVIDIA_API_KEY missing: add it to .env (see .env.example). Harness tests run against a mock without it.');
  process.exit(2);
}
const client = new OpenAiCompatClient({ baseUrl, apiKey, bucket: defaultBucket() });
const outDir = resolve(import.meta.dirname, '../../../bench/results');

switch (cmd) {
  case 'smoke':
    await smoke(client, outDir, rest.filter((a) => !a.startsWith('-')));
    break;
  case 'judge': {
    const routing = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../config/model-routing.json'), 'utf8')) as { nim: { judge: string[] } };
    const models = rest.filter((a) => !a.startsWith('-'));
    await bench(client, resolve(import.meta.dirname, '../../..'), models.length ? models : routing.nim.judge);
    break;
  }
  case 'ask': {
    const routing = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../config/model-routing.json'), 'utf8')) as { nim: { summary: string[]; assistant?: string[] } };
    const models = rest.filter((a) => !a.startsWith('-'));
    await benchAsk(client, resolve(import.meta.dirname, '../../..'), models.length ? models : routing.nim.assistant?.length ? routing.nim.assistant : routing.nim.summary);
    break;
  }
  default:
    console.error('usage: modelbench smoke [model ...] | judge [model ...] | ask [model ...]');
    process.exit(2);
}

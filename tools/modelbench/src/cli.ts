import { resolve } from 'node:path';
import { OpenAiCompatClient } from './client.ts';
import { loadEnv, nimConfig } from './env.ts';
import { defaultBucket, smoke } from './smoke.ts';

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
  default:
    console.error('usage: modelbench smoke [model ...]');
    process.exit(2);
}

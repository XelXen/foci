import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Load the repo-root .env (if present) without overriding the real environment. */
export function loadEnv(root = resolve(import.meta.dirname, '../../..')): void {
  const file = resolve(root, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

export function nimConfig(): { baseUrl: string; apiKey: string | undefined } {
  return {
    baseUrl: process.env.NIM_BASE_URL ?? 'https://integrate.api.nvidia.com/v1',
    apiKey: process.env.NVIDIA_API_KEY || undefined,
  };
}

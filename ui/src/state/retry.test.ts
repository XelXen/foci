import { describe, expect, it } from 'vitest';
import { retry } from './retry';

describe('retry', () => {
  it('returns once the call succeeds', async () => {
    let n = 0;
    await expect(retry(async () => (++n < 3 ? Promise.reject(new Error('not ready')) : 'ok'), 5, 1)).resolves.toBe('ok');
    expect(n).toBe(3);
  });
  it('gives up after the last try', async () => {
    await expect(retry(() => Promise.reject(new Error('never')), 3, 1)).rejects.toThrow('never');
  });
});

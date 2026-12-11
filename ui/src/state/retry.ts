// Config windows load before the Rust side has registered its state, so the
// very first command can fail with "state not managed". Startup reads retry
// with a short backoff instead of leaving a window blank forever.
export async function retry<T>(fn: () => Promise<T>, tries = 12, firstDelayMs = 50): Promise<T> {
  let delay = firstDelayMs;
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 1000);
    }
  }
}

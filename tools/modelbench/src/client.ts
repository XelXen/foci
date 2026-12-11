// Minimal OpenAI-compatible client: model discovery + streaming chat with
// TTFT/latency measurement. No SDK dependency: the surface we need is tiny.
import { TokenBucket, backoffMs, realTimer, type Timer } from './ratelimit.ts';

export interface ModelInfo {
  id: string;
  owned_by?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatResult {
  text: string;
  ttftMs: number;
  totalMs: number;
  completionTokens?: number;
  retries: number;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`HTTP ${status}: ${body.slice(0, 200)}`);
  }
}

export interface ClientOptions {
  baseUrl: string;
  apiKey: string;
  bucket: TokenBucket;
  timer?: Timer;
  maxRetries?: number;
}

export class OpenAiCompatClient {
  private timer: Timer;
  constructor(private opts: ClientOptions) {
    this.timer = opts.timer ?? realTimer;
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.opts.apiKey}`, 'Content-Type': 'application/json' };
  }

  async listModels(): Promise<ModelInfo[]> {
    await this.opts.bucket.take();
    const res = await fetch(`${this.opts.baseUrl}/models`, { headers: this.headers() });
    if (!res.ok) throw new HttpError(res.status, await res.text());
    const body = (await res.json()) as { data: ModelInfo[] };
    return body.data;
  }

  /** Streamed chat completion; retries 429/5xx with jittered backoff. */
  async chat(model: string, messages: ChatMessage[], extra: Record<string, unknown> = {}): Promise<ChatResult> {
    const maxRetries = this.opts.maxRetries ?? 4;
    for (let attempt = 0; ; attempt++) {
      await this.opts.bucket.take();
      try {
        return { ...(await this.chatOnce(model, messages, extra)), retries: attempt };
      } catch (e) {
        const retryable = e instanceof HttpError && (e.status === 429 || e.status >= 500);
        if (!retryable || attempt >= maxRetries) throw e;
        if (e.status === 429) this.opts.bucket.setRpm(Math.max(4, Math.floor(this.opts.bucket.currentRpm * 0.8)));
        await this.timer.sleep(backoffMs(attempt));
      }
    }
  }

  private async chatOnce(model: string, messages: ChatMessage[], extra: Record<string, unknown>): Promise<Omit<ChatResult, 'retries'>> {
    const t0 = this.timer.now();
    const res = await fetch(`${this.opts.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ model, messages, stream: true, stream_options: { include_usage: true }, ...extra }),
    });
    if (!res.ok || !res.body) throw new HttpError(res.status, await res.text());
    let ttftMs = -1;
    let text = '';
    let completionTokens: number | undefined;
    const decoder = new TextDecoder();
    let buf = '';
    for await (const chunk of res.body) {
      buf += decoder.decode(chunk as Uint8Array, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        const json = JSON.parse(data) as {
          choices?: { delta?: { content?: string | null; reasoning_content?: string | null } }[];
          usage?: { completion_tokens?: number };
        };
        const delta = json.choices?.[0]?.delta;
        const piece = delta?.content ?? '';
        if ((piece || delta?.reasoning_content) && ttftMs < 0) ttftMs = this.timer.now() - t0;
        text += piece;
        if (json.usage?.completion_tokens != null) completionTokens = json.usage.completion_tokens;
      }
    }
    return { text, ttftMs, totalMs: this.timer.now() - t0, completionTokens };
  }
}

/** Heuristic: drop embedding, reranking, safety-guard, reward and speech models. */
export function isChatModel(id: string): boolean {
  return !/translate|gliner|starcoder|calibration|decider|embed|rerank|guard|safety|reward|parakeet|whisper|tts|asr|clip|nv-dinov|retriever|detector|ocdrnet|deplot|kosmos|paligemma|vila|neva|fuyu/i.test(id);
}

export function isVisionModel(id: string): boolean {
  return /vision|vl\b|-vl-|vlm|llava|pixtral|phi-.*-vision|multimodal|omni|gemma-3|llama-4/i.test(id);
}

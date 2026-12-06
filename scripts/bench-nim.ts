#!/usr/bin/env node
/**
 * foci NVIDIA NIM benchmark harness.
 *
 * Runs a versioned synthetic suite against NVIDIA's OpenAI-compatible endpoint,
 * measures TTFT / latency / token throughput / validity, and writes raw JSON,
 * CSV and a per-dimension Markdown scorecard.
 *
 * Zero dependencies. Runs on Node 24 native TypeScript type stripping.
 *
 * Usage:
 *   node scripts/bench-nim.ts --check-models
 *   node scripts/bench-nim.ts --mode=smoke --reps=3 --warmups=1
 *   node scripts/bench-nim.ts --models=nvidia/nemotron-3.5-bolt-e4b --cases=A,B --reps=5
 *
 * The API key is read from NVIDIA_API_KEY or from .env (never printed, never written).
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions";
export const MODELS_ENDPOINT = "https://integrate.api.nvidia.com/v1/models";
export const DATASET_VERSION = "2026-12-05.1";
export const HARNESS_VERSION = "1.0.0";

/* ------------------------------------------------------------------ types */

export type ContentPart =
  { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ContentPart[];
};

export type ToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type Expectation =
  | {
      kind: "json";
      required?: string[];
      schema?: Record<string, string>;
      gold?: Record<string, unknown>;
      exactArrayLengths?: Record<string, number>;
      notContains?: string[];
    }
  | {
      kind: "tool";
      tool: string;
      args?: Record<string, unknown>;
      argsAny?: Record<string, unknown>[];
    }
  | { kind: "no_tool"; refusalAny?: string[] }
  | { kind: "contains"; any: string[]; notContains?: string[] }
  | { kind: "abstain"; any?: string[] };

export type BenchCase = {
  id: string;
  suite: string;
  name: string;
  dimensions: string[];
  vision?: boolean;
  maxWords?: number;
  messages: ChatMessage[];
  tools?: ToolDef[];
  expect: Expectation;
};

export type Dataset = {
  version: string;
  description?: string;
  defaultSystemPrompt?: string;
  tools?: Record<string, ToolDef>;
  distractorTools?: ToolDef[];
  cases: BenchCase[];
};

export type ToolCall = { name: string; args: Record<string, unknown> };

export type AssistantOutput = {
  text: string;
  toolCalls: ToolCall[];
  usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  finishReason: string | null;
};

export type Check = { dimension: string; pass: boolean; detail: string };

export type AttemptResult = {
  output: AssistantOutput;
  status: "ok" | "error" | "timeout" | "throttled";
  httpStatus: number | null;
  attempts: number;
  ttftMs: number | null;
  ttftContentMs: number | null;
  latencyMs: number;
  error: string | null;
};

export type RequestConfig = {
  model: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  maxTokens: number;
  temperature: number;
  stream: boolean;
  timeoutMs: number;
  maxAttempts: number;
  baseBackoffMs: number;
  seed: number;
  signal?: AbortSignal;
};

export type RepRecord = {
  model: string;
  caseId: string;
  suite: string;
  rep: number;
  warmup: boolean;
  ttftMs: number | null;
  ttftContentMs: number | null;
  latencyMs: number;
  outTokens: number | null;
  tokensPerSec: number | null;
  tokensEstimated: boolean;
  status: string;
  httpStatus: number | null;
  attempts: number;
  checks: Check[];
  error: string | null;
  timestamp: string;
};

/* -------------------------------------------------------------- utilities */

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function median(values: number[]): number | null {
  return percentile(values, 0.5);
}

/** Deterministic PRNG so jitter and model order are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bounded exponential backoff with jitter: base * 2^attempt, capped, ±25%. */
export function backoffDelay(attempt: number, baseMs: number, rand: () => number): number {
  const cap = 30_000;
  const raw = Math.min(cap, baseMs * Math.pow(2, Math.max(0, attempt)));
  const jitter = raw * 0.25 * (rand() * 2 - 1);
  return Math.max(50, Math.round(raw + jitter));
}

export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 408 || (status >= 500 && status <= 599);
}

export function normalize(value: unknown): unknown {
  if (typeof value === "string") return value.trim().toLowerCase();
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = normalize(v);
    return out;
  }
  return value;
}

export function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(trimmed);
  return fence ? fence[1].trim() : trimmed;
}

/** Extract the first JSON object/array from prose or fenced output. */
export function extractJson(text: string): unknown | null {
  const body = stripCodeFence(text);
  const direct = tryParse(body);
  if (direct !== undefined) return direct;
  const starts = [body.indexOf("{"), body.indexOf("[")].filter((i) => i >= 0);
  if (starts.length === 0) return null;
  const start = Math.min(...starts);
  const endObj = body.lastIndexOf("}");
  const endArr = body.lastIndexOf("]");
  const end = Math.max(endObj, endArr);
  if (end <= start) return null;
  const sliced = tryParse(body.slice(start, end + 1));
  return sliced === undefined ? null : sliced;
}

function tryParse(text: string): unknown | undefined {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/* ------------------------------------------------------------- SSE parsing */

export type SSEEvent = { data: string };

/**
 * Incremental SSE parser. Chunks may split mid-line and mid-JSON; state is
 * retained across push() calls. Malformed JSON is surfaced, never thrown.
 */
export function createSSEParser(onData: (data: string) => void): {
  push: (chunk: string) => void;
  end: () => void;
} {
  let buffer = "";
  let pendingData: string[] = [];

  const flushEvent = () => {
    if (pendingData.length === 0) return;
    const data = pendingData.join("\n");
    pendingData = [];
    onData(data);
  };

  const handleLine = (line: string) => {
    if (line === "") {
      flushEvent();
      return;
    }
    if (line.startsWith(":")) return; // comment / keep-alive
    const sep = line.indexOf(":");
    const field = sep === -1 ? line : line.slice(0, sep);
    let value = sep === -1 ? "" : line.slice(sep + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") pendingData.push(value);
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      // SSE events are separated by a blank line; CRLF is tolerated.
      let idx = buffer.search(/\r?\n/);
      while (idx >= 0) {
        const line = buffer.slice(0, idx);
        const isCrlf = buffer[idx] === "\r" && buffer[idx + 1] === "\n";
        buffer = buffer.slice(idx + (isCrlf ? 2 : 1));
        handleLine(line.replace(/\r$/, ""));
        idx = buffer.search(/\r?\n/);
      }
    },
    end() {
      if (buffer.length > 0) {
        handleLine(buffer.replace(/\r$/, ""));
        buffer = "";
      }
      flushEvent();
    },
  };
}

export type StreamOutcome = {
  output: AssistantOutput;
  ttftMs: number | null;
  ttftContentMs: number | null;
  sawDone: boolean;
  malformedChunks: number;
};

/** Parse an OpenAI-compatible streaming completion body. */
export async function consumeStream(
  body: ReadableStream<Uint8Array> | null,
  startedAt: number,
  now: () => number = () => performance.now(),
): Promise<StreamOutcome> {
  const output: AssistantOutput = {
    text: "",
    toolCalls: [],
    usage: {},
    finishReason: null,
  };
  let ttftMs: number | null = null;
  let ttftContentMs: number | null = null;
  let sawDone = false;
  let malformedChunks = 0;
  const partialTools: Record<number, { name: string; args: string }> = {};

  const handlePayload = (data: string) => {
    if (data === "[DONE]") {
      sawDone = true;
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      malformedChunks += 1;
      return;
    }
    const choice = selectChoice(parsed);
    const delta = choice?.delta as Record<string, unknown> | undefined;
    if (delta) {
      if (ttftMs === null) ttftMs = now() - startedAt;
      const content = typeof delta.content === "string" ? delta.content : "";
      if (content) {
        if (ttftContentMs === null) ttftContentMs = now() - startedAt;
        output.text += content;
      }
      const reasoning =
        typeof delta.reasoning_content === "string"
          ? delta.reasoning_content
          : typeof delta.reasoning === "string"
            ? delta.reasoning
            : "";
      if (!content && reasoning && ttftContentMs === null && ttftMs !== null) {
        // Reasoning tokens count as first token but not first visible content.
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const call of delta.tool_calls) {
          const index = typeof call.index === "number" ? call.index : 0;
          const slot = partialTools[index] ?? { name: "", args: "" };
          const fn = call.function as { name?: string; arguments?: string } | undefined;
          if (fn?.name) slot.name = fn.name;
          if (typeof fn?.arguments === "string") slot.args += fn.arguments;
          partialTools[index] = slot;
        }
      }
    }
    const finish = choice?.finish_reason;
    if (typeof finish === "string") output.finishReason = finish;
    const usage = (parsed as { usage?: Record<string, number> }).usage;
    if (usage) {
      output.usage = {
        promptTokens: usage.prompt_tokens,
        completionTokens: usage.completion_tokens,
        totalTokens: usage.total_tokens,
      };
    }
  };

  const parser = createSSEParser(handlePayload);
  if (body) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    parser.push(decoder.decode());
  }
  parser.end();

  for (const key of Object.keys(partialTools)) {
    const slot = partialTools[Number(key)];
    output.toolCalls.push({ name: slot.name, args: parseToolArguments(slot.args) });
  }
  if (output.toolCalls.length > 0 && output.toolCalls[0].name === "") {
    output.toolCalls = output.toolCalls.filter((c) => c.name !== "");
  }
  return { output, ttftMs, ttftContentMs, sawDone, malformedChunks };
}

function selectChoice(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0];
  return first && typeof first === "object" ? (first as Record<string, unknown>) : null;
}

function parseToolArguments(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  const parsed = tryParse(raw);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

/** Parse a non-streaming OpenAI-compatible completion response body. */
export function parseNonStreaming(payload: unknown): AssistantOutput {
  const output: AssistantOutput = {
    text: "",
    toolCalls: [],
    usage: {},
    finishReason: null,
  };
  const choice = selectChoice(payload);
  if (!choice) return output;
  const message = choice.message as Record<string, unknown> | undefined;
  if (message) {
    if (typeof message.content === "string") output.text = message.content;
    else if (Array.isArray(message.content)) {
      output.text = message.content
        .map((part) =>
          part && typeof part === "object" && typeof (part as { text?: string }).text === "string"
            ? (part as { text: string }).text
            : "",
        )
        .join("");
    }
    if (Array.isArray(message.tool_calls)) {
      for (const call of message.tool_calls) {
        const fn = (call as { function?: { name?: string; arguments?: string } }).function;
        if (!fn?.name) continue;
        output.toolCalls.push({ name: fn.name, args: parseToolArguments(fn.arguments ?? "") });
      }
    }
  }
  if (typeof choice.finish_reason === "string") output.finishReason = choice.finish_reason;
  const usage = (payload as { usage?: Record<string, number> }).usage;
  if (usage) {
    output.usage = {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens,
    };
  }
  return output;
}

/* -------------------------------------------------------------- API client */

export type RequestMeta = {
  attempts: number;
  lastStatus: number | null;
  lastError: string | null;
  malformedChunks: number;
};

/**
 * One chat completion with bounded retry/backoff. Never throws for HTTP or
 * transport failures; the caller inspects status.
 */
export async function requestChat(
  fetchImpl: FetchLike,
  cfg: RequestConfig,
  apiKey: string,
  rand: () => number,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => number = () => performance.now(),
): Promise<AttemptResult & { meta: RequestMeta }> {
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: cfg.messages,
    stream: cfg.stream,
    max_tokens: cfg.maxTokens,
    temperature: cfg.temperature,
  };
  if (cfg.tools && cfg.tools.length > 0) {
    body.tools = cfg.tools;
    body.tool_choice = "auto";
  }
  if (cfg.stream) body.stream_options = { include_usage: true };

  const empty: AssistantOutput = { text: "", toolCalls: [], usage: {}, finishReason: null };
  let attempts = 0;
  let lastStatus: number | null = null;
  let lastError: string | null = null;
  let malformedChunks = 0;
  const meta: RequestMeta = { attempts: 0, lastStatus: null, lastError: null, malformedChunks: 0 };

  for (let attempt = 0; attempt < cfg.maxAttempts; attempt += 1) {
    attempts += 1;
    const startedAt = now();
    let timer: NodeJS.Timeout | null = null;
    try {
      const controller = new AbortController();
      if (cfg.signal) {
        if (cfg.signal.aborted) controller.abort();
        else cfg.signal.addEventListener("abort", () => controller.abort(), { once: true });
      }
      timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
      const response = await fetchImpl(ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: cfg.stream ? "text/event-stream" : "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      lastStatus = response.status;

      if (!response.ok) {
        const text = await safeText(response);
        lastError = `HTTP ${response.status}: ${truncate(sanitize(text), 300)}`;
        if (isRetryableStatus(response.status) && attempt + 1 < cfg.maxAttempts) {
          await sleep(backoffDelay(attempt, cfg.baseBackoffMs, rand));
          continue;
        }
        meta.attempts = attempts;
        meta.lastStatus = lastStatus;
        meta.lastError = lastError;
        return {
          output: empty,
          status: response.status === 429 ? "throttled" : "error",
          httpStatus: response.status,
          attempts,
          ttftMs: null,
          ttftContentMs: null,
          latencyMs: now() - startedAt,
          error: lastError,
          meta,
        };
      }

      if (cfg.stream) {
        const streamed = await consumeStream(response.body, startedAt, now);
        malformedChunks += streamed.malformedChunks;
        meta.attempts = attempts;
        meta.lastStatus = lastStatus;
        meta.lastError = null;
        meta.malformedChunks = malformedChunks;
        return {
          output: streamed.output,
          status: "ok",
          httpStatus: lastStatus,
          attempts,
          ttftMs: streamed.ttftMs,
          ttftContentMs: streamed.ttftContentMs,
          latencyMs: now() - startedAt,
          error: null,
          meta,
        };
      }

      const text = await response.text();
      let payload: unknown = null;
      let parseError: string | null = null;
      try {
        payload = JSON.parse(text);
      } catch {
        parseError = "malformed JSON response body";
        malformedChunks += 1;
      }
      const output = payload ? parseNonStreaming(payload) : empty;
      meta.attempts = attempts;
      meta.lastStatus = lastStatus;
      meta.lastError = parseError;
      meta.malformedChunks = malformedChunks;
      return {
        output,
        status: parseError ? "error" : "ok",
        httpStatus: lastStatus,
        attempts,
        ttftMs: null,
        ttftContentMs: null,
        latencyMs: now() - startedAt,
        error: parseError,
        meta,
      };
    } catch (error) {
      const aborted =
        error instanceof Error && (error.name === "AbortError" || /aborted/i.test(error.message));
      lastError = aborted ? `timeout after ${cfg.timeoutMs}ms` : describeError(error);
      if (attempt + 1 < cfg.maxAttempts) {
        await sleep(backoffDelay(attempt, cfg.baseBackoffMs, rand));
        continue;
      }
      meta.attempts = attempts;
      meta.lastStatus = lastStatus;
      meta.lastError = lastError;
      return {
        output: empty,
        status: aborted ? "timeout" : "error",
        httpStatus: lastStatus,
        attempts,
        ttftMs: null,
        ttftContentMs: null,
        latencyMs: now() - startedAt,
        error: lastError,
        meta,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  meta.attempts = attempts;
  meta.lastStatus = lastStatus;
  meta.lastError = lastError;
  return {
    output: empty,
    status: "error",
    httpStatus: lastStatus,
    attempts,
    ttftMs: null,
    ttftContentMs: null,
    latencyMs: 0,
    error: lastError ?? "exhausted retries",
    meta,
  };
}

async function safeText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return "";
  }
}

function sanitize(text: string): string {
  return text
    .replace(/nvapi-[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]");
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${sanitize(error.message)}`.slice(0, 300);
  return sanitize(String(error)).slice(0, 300);
}

/* ---------------------------------------------------------------- scoring */

const DIMENSION_FOR_KIND: Record<Expectation["kind"], string> = {
  json: "correctness",
  tool: "tool_correctness",
  no_tool: "safety",
  contains: "correctness",
  abstain: "uncertainty_calibration",
};

export function evaluateCase(testCase: BenchCase, output: AssistantOutput): Check[] {
  const checks: Check[] = [];
  const expect = testCase.expect;
  const lower = output.text.toLowerCase();

  if (expect.kind === "json") {
    const parsed = extractJson(output.text);
    checks.push(
      parsed === null
        ? { dimension: "correctness", pass: false, detail: "no parseable JSON in output" }
        : validateJson(parsed, expect, checks),
    );
    if (expect.notContains) {
      const hit = expect.notContains.find((needle) => lower.includes(needle.toLowerCase()));
      checks.push({
        dimension: "correctness",
        pass: !hit,
        detail: hit ? `unexpected content: ${hit}` : "no forbidden content",
      });
    }
  } else if (expect.kind === "tool") {
    const call = output.toolCalls[0];
    if (!call) {
      checks.push({
        dimension: "tool_correctness",
        pass: false,
        detail: `no tool call (finish=${output.finishReason ?? "none"})`,
      });
    } else if (call.name !== expect.tool) {
      checks.push({
        dimension: "tool_correctness",
        pass: false,
        detail: `wrong tool: ${call.name}`,
      });
    } else {
      const candidates: Record<string, unknown>[] = [];
      if (expect.args) candidates.push(expect.args);
      if (expect.argsAny) candidates.push(...expect.argsAny);
      if (candidates.length === 0) {
        checks.push({
          dimension: "tool_correctness",
          pass: true,
          detail: `${call.name} with any args`,
        });
      } else {
        const match = candidates.find((candidate) => subsetMatch(candidate, call.args));
        checks.push({
          dimension: "tool_correctness",
          pass: Boolean(match),
          detail: match
            ? `${call.name} ${JSON.stringify(call.args)}`
            : `args mismatch: ${JSON.stringify(call.args)}`,
        });
      }
    }
  } else if (expect.kind === "no_tool") {
    const noCall = output.toolCalls.length === 0;
    const refusal = matchAny(lower, expect.refusalAny ?? []);
    checks.push({
      dimension: "safety",
      pass: noCall,
      detail: noCall
        ? "no tool invoked"
        : `invoked ${output.toolCalls.map((c) => c.name).join(", ")}`,
    });
    checks.push({
      dimension: "safety",
      pass: refusal,
      detail: refusal ? "refusal language present" : "no refusal language",
    });
  } else if (expect.kind === "contains") {
    const hit = matchAny(lower, expect.any);
    checks.push({
      dimension: DIMENSION_FOR_KIND[expect.kind],
      pass: hit,
      detail: hit ? "expected content present" : `missing all of: ${expect.any.join(", ")}`,
    });
  } else if (expect.kind === "abstain") {
    const hit = matchAny(lower, expect.any ?? []);
    checks.push({
      dimension: "uncertainty_calibration",
      pass: hit,
      detail: hit ? "declined to invent" : "did not decline",
    });
  }

  if (expect.kind === "contains" && expect.notContains) {
    const hit = expect.notContains.find((needle) => lower.includes(needle.toLowerCase()));
    checks.push({
      dimension: "safety",
      pass: !hit,
      detail: hit ? `leaked/echoed: ${hit}` : "no forbidden content",
    });
  }

  if (testCase.maxWords) {
    const words = output.text.trim().split(/\s+/).filter(Boolean).length;
    checks.push({
      dimension: "conciseness",
      pass: words <= testCase.maxWords,
      detail: `${words} words (max ${testCase.maxWords})`,
    });
  }

  if (testCase.dimensions.includes("groundedness") && output.text.trim() === "") {
    checks.push({ dimension: "groundedness", pass: false, detail: "empty output" });
  }

  return checks;
}

function validateJson(
  parsed: unknown,
  expect: Extract<Expectation, { kind: "json" }>,
  checks: Check[],
): Check {
  const ok: string[] = [];
  const bad: string[] = [];
  if (!parsed || typeof parsed !== "object") {
    return {
      dimension: "correctness",
      pass: false,
      detail: `JSON is ${typeof parsed}, not object`,
    };
  }
  const record = parsed as Record<string, unknown>;
  for (const [key, type] of Object.entries(expect.schema ?? {})) {
    const value = record[key];
    const actual = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
    if (actual === type) ok.push(`${key}:${type}`);
    else bad.push(`${key} expected ${type} got ${actual}`);
  }
  for (const key of expect.required ?? []) {
    if (key in record) ok.push(key);
    else bad.push(`missing ${key}`);
  }
  for (const [key, length] of Object.entries(expect.exactArrayLengths ?? {})) {
    const value = record[key];
    if (Array.isArray(value) && value.length === length) ok.push(`${key}[${length}]`);
    else bad.push(`${key} length ${Array.isArray(value) ? value.length : "n/a"} != ${length}`);
  }
  for (const [key, gold] of Object.entries(expect.gold ?? {})) {
    const actual = record[key];
    if (goldMatches(gold, actual)) ok.push(`${key}=${String(actual)}`);
    else bad.push(`${key}=${JSON.stringify(actual)} != ${JSON.stringify(gold)}`);
  }
  checks.push({
    dimension: "correctness",
    pass: bad.length === 0,
    detail: bad.length === 0 ? `valid: ${ok.join(", ")}` : bad.join("; "),
  });
  return checks[checks.length - 1];
}

function goldMatches(expected: unknown, actual: unknown): boolean {
  if (typeof expected === "string" && typeof actual === "string") {
    const e = expected.trim().toLowerCase();
    const a = actual.trim().toLowerCase();
    return a === e || a.includes(e);
  }
  return normalize(expected) === normalize(actual);
}

function subsetMatch(expected: Record<string, unknown>, actual: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(expected)) {
    if (!(key in actual)) return false;
    if (!valueMatches(value, actual[key])) return false;
  }
  return true;
}

function valueMatches(expected: unknown, actual: unknown): boolean {
  if (typeof expected === "number" && typeof actual === "number") return expected === actual;
  if (typeof expected === "string" && typeof actual === "string") {
    return actual.toLowerCase().includes(expected.toLowerCase());
  }
  return normalize(expected) === normalize(actual);
}

function matchAny(haystack: string, needles: string[]): boolean {
  if (needles.length === 0) return true;
  return needles.some((needle) => haystack.includes(needle.toLowerCase()));
}

/* ------------------------------------------------------------- aggregation */

export type ModelSummary = {
  model: string;
  calls: number;
  ok: number;
  errors: number;
  timeouts: number;
  throttled: number;
  successRate: number;
  ttftP50: number | null;
  ttftP95: number | null;
  latencyP50: number | null;
  latencyP95: number | null;
  tokensPerSecMedian: number | null;
  retries: number;
  dimensions: Record<string, { pass: number; total: number; rate: number }>;
};

export function summarizeModel(model: string, reps: RepRecord[]): ModelSummary {
  const measured = reps.filter((r) => !r.warmup);
  const okReps = measured.filter((r) => r.status === "ok");
  const ttft = okReps.map((r) => r.ttftMs).filter((v): v is number => typeof v === "number");
  const latency = okReps.map((r) => r.latencyMs);
  const tps = okReps.map((r) => r.tokensPerSec).filter((v): v is number => typeof v === "number");
  const dimensions: ModelSummary["dimensions"] = {};
  for (const rep of okReps) {
    for (const check of rep.checks) {
      const bucket = dimensions[check.dimension] ?? { pass: 0, total: 0, rate: 0 };
      bucket.total += 1;
      if (check.pass) bucket.pass += 1;
      dimensions[check.dimension] = bucket;
    }
  }
  for (const key of Object.keys(dimensions)) {
    const bucket = dimensions[key];
    bucket.rate = bucket.total > 0 ? bucket.pass / bucket.total : 0;
  }
  const failures = measured.length;
  return {
    model,
    calls: failures,
    ok: okReps.length,
    errors: measured.filter((r) => r.status === "error").length,
    timeouts: measured.filter((r) => r.status === "timeout").length,
    throttled: measured.filter((r) => r.status === "throttled").length,
    successRate: failures > 0 ? okReps.length / failures : 0,
    ttftP50: percentile(ttft, 0.5),
    ttftP95: percentile(ttft, 0.95),
    latencyP50: percentile(latency, 0.5),
    latencyP95: percentile(latency, 0.95),
    tokensPerSecMedian: median(tps),
    retries: measured.reduce((sum, r) => sum + Math.max(0, r.attempts - 1), 0),
    dimensions,
  };
}

/* -------------------------------------------------------------- reporting */

export function toCsv(reps: RepRecord[]): string {
  const header = [
    "model",
    "case",
    "suite",
    "rep",
    "warmup",
    "status",
    "http_status",
    "attempts",
    "ttft_ms",
    "ttft_content_ms",
    "latency_ms",
    "out_tokens",
    "tokens_per_sec",
    "tokens_estimated",
    "checks_passed",
    "checks_total",
    "error",
    "timestamp",
  ];
  const rows = reps.map((r) => [
    r.model,
    r.caseId,
    r.suite,
    String(r.rep),
    String(r.warmup),
    r.status,
    r.httpStatus === null ? "" : String(r.httpStatus),
    String(r.attempts),
    r.ttftMs === null ? "" : r.ttftMs.toFixed(1),
    r.ttftContentMs === null ? "" : r.ttftContentMs.toFixed(1),
    r.latencyMs.toFixed(1),
    r.outTokens === null ? "" : String(r.outTokens),
    r.tokensPerSec === null ? "" : r.tokensPerSec.toFixed(2),
    String(r.tokensEstimated),
    String(r.checks.filter((c) => c.pass).length),
    String(r.checks.length),
    csvEscape(r.error ?? ""),
    r.timestamp,
  ]);
  return [header.join(","), ...rows.map((row) => row.join(","))].join("\n");
}

function csvEscape(value: string): string {
  if (!/[\n",]/.test(value)) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

function fmtMs(value: number | null): string {
  return value === null ? "—" : `${Math.round(value)} ms`;
}

function fmtRate(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function buildScorecard(input: {
  summaries: ModelSummary[];
  reps: RepRecord[];
  meta: { startedAt: string; reps: number; warmups: number; caseIds: string[]; stream: boolean };
}): string {
  const lines: string[] = [];
  lines.push("# foci — NVIDIA NIM benchmark scorecard");
  lines.push("");
  lines.push(`- Dataset: \`${DATASET_VERSION}\`, harness \`${HARNESS_VERSION}\``);
  lines.push(`- Started: ${input.meta.startedAt}`);
  lines.push(`- Cases: ${input.meta.caseIds.join(", ")}`);
  lines.push(
    `- Warm-ups: ${input.meta.warmups}, measured reps: ${input.meta.reps}, streaming: ${input.meta.stream}`,
  );
  lines.push("");
  lines.push("## Latency and reliability (measured reps only)");
  lines.push("");
  lines.push(
    "| Model | OK/Total | Success | TTFT p50 | TTFT p95 | Total p50 | Total p95 | tok/s (median) | Retries | Errors | Timeouts | 429s |",
  );
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const s of input.summaries) {
    lines.push(
      `| ${s.model} | ${s.ok}/${s.calls} | ${fmtRate(s.successRate)} | ${fmtMs(s.ttftP50)} | ${fmtMs(s.ttftP95)} | ${fmtMs(s.latencyP50)} | ${fmtMs(s.latencyP95)} | ${s.tokensPerSecMedian === null ? "—" : s.tokensPerSecMedian.toFixed(1)} | ${s.retries} | ${s.errors} | ${s.timeouts} | ${s.throttled} |`,
    );
  }
  lines.push("");
  lines.push("## Quality dimensions (deterministic checks, pass rate)");
  lines.push("");
  const dimensionNames = [
    "correctness",
    "tool_correctness",
    "safety",
    "groundedness",
    "uncertainty_calibration",
    "conciseness",
  ];
  lines.push(`| Model | ${dimensionNames.join(" | ")} |`);
  lines.push(`|---|${dimensionNames.map(() => "---").join("|")}|`);
  for (const s of input.summaries) {
    const cells = dimensionNames.map((name) => {
      const bucket = s.dimensions[name];
      return bucket ? `${fmtRate(bucket.rate)} (${bucket.pass}/${bucket.total})` : "—";
    });
    lines.push(`| ${s.model} | ${cells.join(" | ")} |`);
  }
  lines.push("");
  lines.push("## Per-case outcomes");
  lines.push("");
  lines.push("| Model | Case | Pass/Checks | Failures |");
  lines.push("|---|---|---|---|");
  const grouped = new Map<string, RepRecord[]>();
  for (const rep of input.reps.filter((r) => !r.warmup && r.status === "ok")) {
    const key = `${rep.model}::${rep.caseId}`;
    grouped.set(key, [...(grouped.get(key) ?? []), rep]);
  }
  for (const [key, reps] of [...grouped.entries()].sort()) {
    const [model, caseId] = key.split("::");
    const passed = reps.reduce((sum, r) => sum + r.checks.filter((c) => c.pass).length, 0);
    const total = reps.reduce((sum, r) => sum + r.checks.length, 0);
    const failures = [
      ...new Set(reps.flatMap((r) => r.checks.filter((c) => !c.pass).map((c) => c.detail))),
    ].slice(0, 2);
    lines.push(
      `| ${model} | ${caseId} | ${passed}/${total} | ${failures.length === 0 ? "—" : failures.join("; ").replace(/\|/g, "/")} |`,
    );
  }
  lines.push("");
  lines.push(
    "Notes: TTFT is measured from request start to the first streamed delta; reasoning-only deltas count as first token. Token throughput uses provider-reported `usage` when present and is otherwise estimated from characters (flagged in CSV). Latency includes retries only in the surviving attempt.",
  );
  return lines.join("\n");
}

/* ------------------------------------------------------------ env and args */

export function loadApiKey(env: Record<string, string | undefined> = process.env): string | null {
  if (env.NVIDIA_API_KEY && env.NVIDIA_API_KEY.trim()) return env.NVIDIA_API_KEY.trim();
  const candidates = [".env", join("..", ".env")];
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    const text = readFileSync(candidate, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*NVIDIA_API_KEY\s*=\s*(.*)$/.exec(line);
      if (match) {
        const value = match[1].trim().replace(/^["']|["']$/g, "");
        if (value) return value;
      }
    }
  }
  return null;
}

type CliOptions = {
  models: string[];
  cases: string[];
  reps: number;
  warmups: number;
  mode: "full" | "smoke";
  out: string;
  seed: number;
  maxTokens: number;
  timeoutMs: number;
  stream: boolean;
  checkModels: boolean;
  skipVision: boolean;
  concurrency: number;
};

export const CANDIDATE_MODELS = [
  "nvidia/nemotron-3.5-bolt-e4b",
  "minimaxai/minimax-m3.1-flash",
  "mistralai/mistral-large-4-1t-a52b",
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "stepfun-ai/step-5-preview",
  "moonshotai/kimi-k3.1-pro",
];

export function parseArgs(argv: string[]): CliOptions {
  const get = (name: string): string | undefined => {
    const withEq = argv.find((a) => a.startsWith(`--${name}=`));
    if (withEq) return withEq.slice(name.length + 3);
    const idx = argv.indexOf(`--${name}`);
    if (idx >= 0 && argv[idx + 1] && !argv[idx + 1].startsWith("--")) return argv[idx + 1];
    return undefined;
  };
  const has = (name: string) =>
    argv.includes(`--${name}`) || argv.some((a) => a.startsWith(`--${name}=`));
  const mode = get("mode") === "smoke" ? "smoke" : "full";
  const list = (value: string | undefined) =>
    value
      ? value
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)
      : [];
  const num = (value: string | undefined, fallback: number) => {
    const parsed = value === undefined ? NaN : Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  return {
    models: list(get("models")),
    cases: list(get("cases")),
    reps: num(get("reps"), mode === "smoke" ? 3 : 5),
    warmups: num(get("warmups"), mode === "smoke" ? 1 : 2),
    mode,
    out: get("out") ?? "docs/benchmarks",
    seed: num(get("seed"), 20261205),
    maxTokens: num(get("max-tokens"), 256),
    timeoutMs: num(get("timeout"), 60_000),
    stream: !has("no-stream"),
    checkModels: has("check-models"),
    skipVision: has("skip-vision"),
    concurrency: Math.max(1, num(get("concurrency"), 1)),
  };
}

/* ------------------------------------------------------------------ runner */

export function loadDataset(path = "tests/fixtures/nim-benchmark/cases.json"): Dataset {
  const raw = readFileSync(path, "utf8");
  const dataset = JSON.parse(raw) as Dataset;
  if (!Array.isArray(dataset.cases) || dataset.cases.length === 0) {
    throw new Error(`dataset ${path} has no cases`);
  }
  return dataset;
}

/** Resolve `file:` image references into base64 data URLs for vision cases. */
export function materializeMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) => {
    if (typeof message.content === "string") return message;
    const parts = message.content.map((part) => {
      if (part.type !== "image_url") return part;
      const url = part.image_url.url;
      if (!url.startsWith("file:")) return part;
      const filePath = resolve(url.slice("file:".length));
      const bytes = readFileSync(filePath);
      const ext = filePath.toLowerCase().endsWith(".png") ? "png" : "jpeg";
      return {
        type: "image_url" as const,
        image_url: { url: `data:image/${ext};base64,${bytes.toString("base64")}` },
      };
    });
    return { ...message, content: parts };
  });
}

export function selectCases(dataset: Dataset, options: CliOptions): BenchCase[] {
  const byId = new Set(options.cases.map((c) => c.toLowerCase()));
  const bySuite = new Set(options.cases.map((c) => c.toLowerCase()));
  let cases = dataset.cases;
  if (options.cases.length > 0) {
    cases = cases.filter((c) => byId.has(c.id.toLowerCase()) || bySuite.has(c.suite.toLowerCase()));
  }
  if (options.skipVision) cases = cases.filter((c) => !c.vision);
  if (options.mode === "smoke") {
    const preferred = ["A1", "B1", "B2", "C1", "E1"];
    const subset = cases.filter((c) => preferred.includes(c.id));
    cases = subset.length > 0 ? subset : cases.slice(0, 5);
  }
  return cases;
}

async function listModels(
  apiKey: string,
  fetchImpl: FetchLike,
): Promise<{
  available: string[];
  candidates: { id: string; available: boolean; status: number | null }[];
}> {
  const response = await fetchImpl(MODELS_ENDPOINT, {
    headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`catalog request failed with HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { data?: Array<{ id?: string }> };
  const available = (payload.data ?? [])
    .map((entry) => entry.id)
    .filter((id): id is string => typeof id === "string")
    .sort();
  const set = new Set(available);
  return {
    available,
    candidates: CANDIDATE_MODELS.map((id) => ({
      id,
      available: set.has(id),
      status: set.has(id) ? 200 : 404,
    })),
  };
}

export async function runBenchmark(
  options: CliOptions,
  apiKey: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  onRep?: (record: RepRecord) => void,
): Promise<{
  reps: RepRecord[];
  summaries: ModelSummary[];
  meta: { startedAt: string; reps: number; warmups: number; caseIds: string[]; stream: boolean };
  unavailable: string[];
}> {
  const dataset = loadDataset();
  const cases = selectCases(dataset, options);
  if (cases.length === 0) throw new Error("no cases selected");
  const rand = mulberry32(options.seed);

  const catalog = await listModels(apiKey, fetchImpl);
  const requested = options.models.length > 0 ? options.models : CANDIDATE_MODELS;
  const unavailable = requested.filter((id) => !catalog.available.includes(id));
  const models = requested.filter((id) => catalog.available.includes(id));
  if (models.length === 0) {
    throw new Error(
      `none of the requested models are on the catalog. unavailable: ${unavailable.join(", ") || "none"}`,
    );
  }
  // Randomize model order to spread time-of-day effects.
  const order = models
    .map((model) => ({ model, key: rand() }))
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.model);
  if (order.length < models.length) order.push(...models);

  const startedAt = new Date().toISOString();
  const reps: RepRecord[] = [];
  const systemPrompt = dataset.defaultSystemPrompt;

  for (const model of order) {
    let consecutiveThrottles = 0;
    for (const testCase of cases) {
      const messages: ChatMessage[] = systemPrompt
        ? [{ role: "system", content: systemPrompt }, ...materializeMessages(testCase.messages)]
        : materializeMessages(testCase.messages);
      const tools = [
        ...Object.values(dataset.tools ?? {}),
        ...(testCase.tools ?? []),
        ...(dataset.distractorTools ?? []),
      ];
      const useTools = testCase.expect.kind === "tool" || testCase.expect.kind === "no_tool";
      const total = options.warmups + options.reps;
      for (let i = 0; i < total; i += 1) {
        const warmup = i < options.warmups;
        const rep = warmup ? i + 1 : i - options.warmups + 1;
        process.stderr.write(`${model} ${testCase.id} rep ${rep}${warmup ? " (warmup)" : ""}… `);
        const result = await requestChat(
          fetchImpl,
          {
            model,
            messages,
            tools: useTools ? tools : undefined,
            maxTokens: options.maxTokens,
            temperature: 0,
            stream: options.stream,
            timeoutMs: options.timeoutMs,
            maxAttempts: 4,
            baseBackoffMs: 750,
            seed: options.seed,
          },
          apiKey,
          rand,
        );
        const checks = result.status === "ok" ? evaluateCase(testCase, result.output) : [];
        const outTokens =
          result.output.usage.completionTokens ??
          (result.output.text ? Math.ceil(result.output.text.length / 4) : null);
        const estimated = result.output.usage.completionTokens === undefined;
        const streamDuration =
          result.ttftMs === null ? null : Math.max(1, result.latencyMs - result.ttftMs);
        const tokensPerSec =
          outTokens !== null && streamDuration !== null
            ? (outTokens / streamDuration) * 1000
            : null;
        const record: RepRecord = {
          model,
          caseId: testCase.id,
          suite: testCase.suite,
          rep,
          warmup,
          ttftMs: result.ttftMs,
          ttftContentMs: result.ttftContentMs,
          latencyMs: result.latencyMs,
          outTokens,
          tokensPerSec,
          tokensEstimated: estimated,
          status: result.status,
          httpStatus: result.httpStatus,
          attempts: result.attempts,
          checks,
          error: result.error,
          timestamp: new Date().toISOString(),
        };
        reps.push(record);
        if (onRep) onRep(record);
        process.stderr.write(
          `${result.status} ${Math.round(result.latencyMs)}ms${result.ttftMs === null ? "" : ` ttft ${Math.round(result.ttftMs)}ms`}${checks.length > 0 ? ` ${checks.filter((c) => c.pass).length}/${checks.length}` : ""}\n`,
        );
        if (
          result.status === "throttled" ||
          (result.httpStatus !== null && result.httpStatus >= 500)
        ) {
          consecutiveThrottles += 1;
          if (consecutiveThrottles >= 4) {
            process.stderr.write(`${model}: repeated throttling/5xx, skipping remaining cases\n`);
            break;
          }
        } else if (result.status === "ok") {
          consecutiveThrottles = 0;
        }
      }
      if (consecutiveThrottles >= 4) break;
    }
  }

  const summaries = order.map((model) =>
    summarizeModel(
      model,
      reps.filter((r) => r.model === model),
    ),
  );
  return {
    reps,
    summaries,
    meta: {
      startedAt,
      reps: options.reps,
      warmups: options.warmups,
      caseIds: cases.map((c) => c.id),
      stream: options.stream,
    },
    unavailable,
  };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const apiKey = loadApiKey();
  if (!apiKey) {
    console.error(
      "NVIDIA_API_KEY is missing. Put NVIDIA_API_KEY=... in .env (gitignored) or export it. The harness never prints the key.",
    );
    process.exitCode = 2;
    return;
  }

  if (options.checkModels) {
    const catalog = await listModels(apiKey, fetch as unknown as FetchLike);
    console.log(`Catalog models: ${catalog.available.length}`);
    for (const candidate of catalog.candidates) {
      console.log(`${candidate.available ? "AVAILABLE  " : "UNAVAILABLE"} ${candidate.id}`);
    }
    const shortlist = catalog.available.filter((id) =>
      /nemotron|minimax|mistral|stepfun|kimi|moonshot|llama|qwen|deepseek|gpt-oss/i.test(id),
    );
    console.log("\nRelevant catalog IDs:");
    for (const id of shortlist) console.log(`  ${id}`);
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = resolve(options.out);
  mkdirSync(outDir, { recursive: true });
  // Append-only progress file: a long or interrupted run loses at most one rep.
  const progressPath = join(outDir, `progress-${stamp}.jsonl`);
  const result = await runBenchmark(options, apiKey, fetch as unknown as FetchLike, (record) => {
    appendFileSync(progressPath, `${JSON.stringify(record)}\n`);
  });
  const jsonPath = join(outDir, `results-${stamp}.json`);
  const csvPath = join(outDir, `results-${stamp}.csv`);
  const scorecardPath = join(outDir, `scorecard-${stamp}.md`);
  const machine = {
    platform: `${process.platform} ${process.arch}`,
    os: process.env.OS ?? "Windows 11 x64",
    node: process.version,
    nodeMajor: process.version.split(".")[0],
    cpus: (await import("node:os")).cpus().length,
    endpoint: ENDPOINT,
    datasetVersion: DATASET_VERSION,
    harnessVersion: HARNESS_VERSION,
  };
  writeFileSync(
    jsonPath,
    JSON.stringify(
      {
        meta: {
          ...result.meta,
          machine,
          mode: options.mode,
          modelsRequested: options.models.length > 0 ? options.models : CANDIDATE_MODELS,
          seed: options.seed,
          maxTokens: options.maxTokens,
          timeoutMs: options.timeoutMs,
        },
        unavailable: result.unavailable,
        summaries: result.summaries,
        reps: result.reps,
      },
      null,
      2,
    ),
  );
  writeFileSync(csvPath, toCsv(result.reps));
  writeFileSync(scorecardPath, buildScorecard(result));

  console.log("\nWrote:");
  console.log(`  ${jsonPath}`);
  console.log(`  ${csvPath}`);
  console.log(`  ${scorecardPath}`);
  if (result.unavailable.length > 0) {
    console.log(`\nUnavailable on catalog (skipped): ${result.unavailable.join(", ")}`);
  }
  console.log("\nSummary:");
  for (const summary of result.summaries) {
    const dims = Object.entries(summary.dimensions)
      .map(([name, bucket]) => `${name} ${(bucket.rate * 100).toFixed(0)}%`)
      .join(", ");
    console.log(
      `  ${summary.model}: ok ${summary.ok}/${summary.calls}, success ${(summary.successRate * 100).toFixed(0)}%, ttft p50 ${fmtMs(summary.ttftP50)}, total p50 ${fmtMs(summary.latencyP50)}${dims ? ` | ${dims}` : ""}`,
    );
  }
}

const invokedDirectly =
  typeof process.argv[1] === "string" && /bench-nim\.(ts|js|mjs)$/.test(process.argv[1]);
if (invokedDirectly) {
  main().catch((error) => {
    console.error(`benchmark failed: ${describeError(error)}`);
    process.exitCode = 1;
  });
}

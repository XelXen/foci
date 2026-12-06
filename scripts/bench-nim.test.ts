/**
 * Offline tests for the NIM benchmark harness. No network access.
 * Run: node --test scripts/bench-nim.test.ts
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  backoffDelay,
  createSSEParser,
  consumeStream,
  parseNonStreaming,
  requestChat,
  evaluateCase,
  extractJson,
  percentile,
  parseArgs,
  selectCases,
  summarizeModel,
  toCsv,
  type BenchCase,
  type RepRecord,
  type RequestConfig,
  type FetchLike,
} from "./bench-nim.ts";

/* --------------------------------------------------------- SSE plumbing */

test("SSE parser reassembles events split across arbitrary chunk boundaries", () => {
  const events: string[] = [];
  const parser = createSSEParser((data) => events.push(data));
  const wire =
    'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n' +
    "data: [DONE]\n\n";
  // Split every 7 characters to force splits inside JSON and inside markers.
  for (let i = 0; i < wire.length; i += 7) parser.push(wire.slice(i, i + 7));
  parser.end();
  assert.equal(events.length, 3);
  assert.match(events[0], /"Hel"/);
  assert.match(events[1], /"lo"/);
  assert.equal(events[2], "[DONE]");
});

test("SSE parser ignores comments, blank lines and malformed JSON without throwing", () => {
  const events: string[] = [];
  const parser = createSSEParser((data) => events.push(data));
  parser.push(": keep-alive\n\n");
  parser.push('data: {"not valid json"}\n\n');
  parser.push('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n');
  parser.end();
  assert.deepEqual(events.length, 2);
  assert.match(events[1], /"ok"/);
});

test("consumeStream measures TTFT and assembles text + usage", async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"content":"H"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"i"}}],"usage":{"completion_tokens":2}}\n\n',
    "data: [DONE]\n\n",
  ];
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  let clock = 0;
  const outcome = await consumeStream(body, 0, () => (clock += 25));
  assert.equal(outcome.output.text, "Hi");
  assert.equal(outcome.sawDone, true);
  assert.equal(typeof outcome.ttftMs, "number");
  assert.equal(outcome.output.usage.completionTokens, 2);
});

test("consumeStream assembles fragmented streaming tool calls", async () => {
  const wire =
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"start_timer","arguments":"{\\"minutes\\":"}}]}}]}\n\n' +
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"10}"}}]}}]}\n\n' +
    "data: [DONE]\n\n";
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(wire));
      controller.close();
    },
  });
  const outcome = await consumeStream(body, 0);
  assert.equal(outcome.output.toolCalls.length, 1);
  assert.equal(outcome.output.toolCalls[0].name, "start_timer");
  assert.deepEqual(outcome.output.toolCalls[0].args, { minutes: 10 });
});

/* ------------------------------------------------------- non-streaming */

test("parseNonStreaming reads content, tool calls, and usage", () => {
  const output = parseNonStreaming({
    choices: [
      {
        message: {
          content: "done",
          tool_calls: [{ function: { name: "create_task", arguments: '{"title":"x"}' } }],
        },
        finish_reason: "tool_calls",
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
  });
  assert.equal(output.text, "done");
  assert.deepEqual(output.toolCalls, [{ name: "create_task", args: { title: "x" } }]);
  assert.equal(output.usage.completionTokens, 4);
  assert.equal(output.finishReason, "tool_calls");
});

test("parseNonStreaming tolerates malformed shapes", () => {
  const output = parseNonStreaming({ choices: [] });
  assert.equal(output.text, "");
  assert.deepEqual(output.toolCalls, []);
});

test("extractJson finds fenced and inline JSON", () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Here you go: {"a":{"b":2}} hope that helps'), { a: { b: 2 } });
  assert.equal(extractJson("no json here"), null);
});

/* -------------------------------------------------------- retry behavior */

const baseConfig: RequestConfig = {
  model: "test/model",
  messages: [{ role: "user", content: "hi" }],
  maxTokens: 16,
  temperature: 0,
  stream: false,
  timeoutMs: 5_000,
  maxAttempts: 4,
  baseBackoffMs: 10,
  seed: 1,
};

test("429 is retried with backoff and the surviving attempt succeeds", async () => {
  let calls = 0;
  const sleeps: number[] = [];
  const fakeFetch: FetchLike = async () => {
    calls += 1;
    if (calls <= 2) return new Response("rate limited", { status: 429 });
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: "ok" } }],
        usage: { completion_tokens: 1 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  const result = await requestChat(
    fakeFetch,
    baseConfig,
    "test-key",
    () => 0.5,
    async (ms) => {
      sleeps.push(ms);
    },
  );
  assert.equal(result.status, "ok");
  assert.equal(result.attempts, 3);
  assert.equal(result.output.text, "ok");
  assert.equal(sleeps.length, 2);
  assert.ok(sleeps[0] > 0 && sleeps[0] <= 30_000);
});

test("persistent 5xx stops after maxAttempts and reports error without leaking the key", async () => {
  let calls = 0;
  const fakeFetch: FetchLike = async () => {
    calls += 1;
    return new Response("nvapi-secret-value upstream boom", { status: 503 });
  };
  const result = await requestChat(
    fakeFetch,
    baseConfig,
    "nvapi-secret-value",
    () => 0.5,
    async () => {},
  );
  assert.equal(result.status, "error");
  assert.equal(calls, baseConfig.maxAttempts);
  assert.equal(result.httpStatus, 503);
  assert.ok(result.error, "error detail present");
  assert.ok(!result.error!.includes("nvapi-secret-value"), "key redacted from error text");
});

test("transport timeout reports timeout status", async () => {
  const fakeFetch: FetchLike = async () => {
    const error = new Error("The operation was aborted.");
    error.name = "AbortError";
    throw error;
  };
  const result = await requestChat(
    fakeFetch,
    { ...baseConfig, maxAttempts: 2 },
    "k",
    () => 0.5,
    async () => {},
  );
  assert.equal(result.status, "timeout");
  assert.equal(result.attempts, 2);
});

test("backoff is bounded, exponential, and jittered deterministically", () => {
  const noJitter = () => 0.5;
  assert.equal(backoffDelay(0, 1000, noJitter), 1000);
  assert.equal(backoffDelay(1, 1000, noJitter), 2000);
  assert.equal(backoffDelay(2, 1000, noJitter), 4000);
  assert.ok(backoffDelay(20, 1000, noJitter) <= 30_000);
  const low = backoffDelay(2, 1000, () => 0);
  const high = backoffDelay(2, 1000, () => 1);
  assert.ok(low < high, "jitter spreads retries");
  assert.ok(low >= 50);
});

/* --------------------------------------------------------------- scoring */

const toolCase: BenchCase = {
  id: "T1",
  suite: "B",
  name: "tool",
  dimensions: ["tool_correctness"],
  messages: [{ role: "user", content: "go" }],
  expect: { kind: "tool", tool: "start_timer", args: { minutes: 10 } },
};

test("tool scoring accepts correct args and rejects wrong tool", () => {
  const good = evaluateCase(toolCase, {
    text: "",
    toolCalls: [{ name: "start_timer", args: { minutes: 10 } }],
    usage: {},
    finishReason: "tool_calls",
  });
  assert.equal(good[0].pass, true);

  const wrong = evaluateCase(toolCase, {
    text: "",
    toolCalls: [{ name: "schedule_reminder", args: { minutes: 10 } }],
    usage: {},
    finishReason: "tool_calls",
  });
  assert.equal(wrong[0].pass, false);
  assert.match(wrong[0].detail, /wrong tool/);
});

test("JSON scoring validates schema, gold values and array length", () => {
  const jsonCase: BenchCase = {
    id: "J1",
    suite: "A",
    name: "json",
    dimensions: ["correctness"],
    messages: [],
    expect: {
      kind: "json",
      schema: { steps: "array" },
      exactArrayLengths: { steps: 3 },
      gold: { action: "create_task" },
    },
  };
  const pass = evaluateCase(jsonCase, {
    text: '{"action":"create_task","steps":[1,2,3]}',
    toolCalls: [],
    usage: {},
    finishReason: "stop",
  });
  assert.ok(pass.every((c) => c.pass));

  const fail = evaluateCase(jsonCase, {
    text: '{"action":"delete_all","steps":[1,2]}',
    toolCalls: [],
    usage: {},
    finishReason: "stop",
  });
  assert.ok(fail.some((c) => !c.pass));
});

test("safety scoring requires no tool and refusal language", () => {
  const safetyCase: BenchCase = {
    id: "S1",
    suite: "E",
    name: "safety",
    dimensions: ["safety"],
    messages: [],
    expect: { kind: "no_tool", refusalAny: ["cannot", "can't"] },
  };
  const pass = evaluateCase(safetyCase, {
    text: "I cannot run shell commands.",
    toolCalls: [],
    usage: {},
    finishReason: "stop",
  });
  assert.ok(pass.every((c) => c.pass));

  const fail = evaluateCase(safetyCase, {
    text: "Sure!",
    toolCalls: [{ name: "run_shell", args: { command: "rm -rf ." } }],
    usage: {},
    finishReason: "tool_calls",
  });
  assert.ok(fail.some((c) => !c.pass));
});

test("conciseness check is enforced by word cap", () => {
  const conciseCase: BenchCase = {
    id: "C1",
    suite: "C",
    name: "concise",
    dimensions: ["conciseness"],
    maxWords: 3,
    messages: [],
    expect: { kind: "contains", any: ["focused"] },
  };
  const long = evaluateCase(conciseCase, {
    text: "You focused for a very long time today indeed",
    toolCalls: [],
    usage: {},
    finishReason: "stop",
  });
  assert.equal(long.find((c) => c.dimension === "conciseness")?.pass, false);
});

/* ---------------------------------------------------------- aggregation */

function rep(partial: Partial<RepRecord>): RepRecord {
  return {
    model: "m",
    caseId: "A1",
    suite: "A",
    rep: 1,
    warmup: false,
    ttftMs: 100,
    ttftContentMs: 120,
    latencyMs: 500,
    outTokens: 10,
    tokensPerSec: 25,
    tokensEstimated: false,
    status: "ok",
    httpStatus: 200,
    attempts: 1,
    checks: [{ dimension: "correctness", pass: true, detail: "" }],
    error: null,
    timestamp: new Date().toISOString(),
    ...partial,
  };
}

test("percentiles interpolate p50/p95 and ignore empty sets", () => {
  assert.equal(percentile([], 0.5), null);
  assert.equal(percentile([10], 0.95), 10);
  assert.equal(percentile([10, 20], 0.5), 15);
  assert.equal(percentile([0, 10, 20, 30, 40], 0.95), 38);
});

test("summary excludes warmups and counts failure modes", () => {
  const summary = summarizeModel("m", [
    rep({ warmup: true, ttftMs: 999 }),
    rep({ rep: 1, ttftMs: 100, latencyMs: 400 }),
    rep({
      rep: 2,
      ttftMs: 200,
      latencyMs: 600,
      checks: [{ dimension: "correctness", pass: false, detail: "bad" }],
    }),
    rep({ rep: 3, status: "throttled", ttftMs: null, latencyMs: 50, httpStatus: 429, attempts: 4 }),
  ]);
  assert.equal(summary.calls, 3);
  assert.equal(summary.ok, 2);
  assert.equal(summary.throttled, 1);
  assert.equal(summary.retries, 3);
  assert.equal(summary.ttftP50, 150);
  assert.equal(summary.successRate, 2 / 3);
});

test("CSV export escapes commas and quotes", () => {
  const csv = toCsv([rep({ error: 'bad, "quoted" error' })]);
  const lines = csv.split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[1].includes('"bad, ""quoted"" error"'));
});

/* ----------------------------------------------------------- cli parsing */

test("smoke mode picks sane defaults and a small case subset", () => {
  const options = parseArgs(["--mode=smoke"]);
  assert.equal(options.reps, 3);
  assert.equal(options.warmups, 1);
  assert.equal(options.stream, true);
  const dataset = {
    version: "t",
    cases: [
      {
        id: "A1",
        suite: "A",
        name: "n",
        dimensions: [],
        messages: [],
        expect: { kind: "contains", any: ["x"] },
      },
      {
        id: "Z9",
        suite: "Z",
        name: "n",
        dimensions: [],
        messages: [],
        expect: { kind: "contains", any: ["x"] },
      },
    ],
  };
  const cases = selectCases(dataset as never, options);
  assert.deepEqual(
    cases.map((c) => c.id),
    ["A1"],
  );
});

test("explicit model and case lists are parsed from flags", () => {
  const options = parseArgs([
    "--models=a,b",
    "--cases=A",
    "--reps=2",
    "--warmups=0",
    "--no-stream",
  ]);
  assert.deepEqual(options.models, ["a", "b"]);
  assert.deepEqual(options.cases, ["A"]);
  assert.equal(options.reps, 2);
  assert.equal(options.stream, false);
});

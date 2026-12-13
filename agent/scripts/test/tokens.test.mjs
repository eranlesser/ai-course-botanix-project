import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { appendFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { tokenReporter } from "../../agents/botanix/evals/token-reporter.ts";
import { agentRoot } from "../runtime.mjs";

async function tokenFile(t) {
  const dir = await mkdtemp(join(tmpdir(), "botanix-tokens-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "tokens.jsonl");
}

async function capture(t, file) {
  const { default: logger } = await import("../../agents/botanix/instrumentation/tokens.ts");
  const old = process.env.BOTANIX_TOKEN_LOG;
  process.env.BOTANIX_TOKEN_LOG = file;
  t.after(() => {
    if (old === undefined) delete process.env.BOTANIX_TOKEN_LOG;
    else process.env.BOTANIX_TOKEN_LOG = old;
  });
  return logger.events;
}

function report(file, ...args) {
  const result = spawnSync(process.execPath, ["scripts/tokens.mjs", ...args], {
    cwd: agentRoot,
    env: { ...process.env, BOTANIX_TOKEN_LOG: file },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

const call = {
  type: "model.call.settled",
  sessionId: "one",
  turnId: "first",
  id: "a",
  outcome: "completed",
  phase: "browser_snapshot",
  inputTokens: 120,
  outputTokens: 10,
  cacheReadTokens: 100,
};

async function save(file, rows) {
  await writeFile(file, rows.map((row) => JSON.stringify(row) + "\n").join(""));
}

test("token report preserves Fast pricing when the response only names the base model", async (t) => {
  const file = await tokenFile(t);
  await save(file, [
    { ...call, type: "model.call.started", model: "gpt-6-luna-fast" },
    { ...call, model: "gpt-6-luna" },
    { ...call, id: "b", model: "gpt-6-luna-fast", cacheReadTokens: 0 },
  ]);
  const text = report(file);
  assert.match(text, /Input USD\s+Output USD\s+Total USD/);
  assert.match(text, /1\. browser_snapshot.*0\.00000600\s+0\.00001000\s+0\.00001600/);
  assert.match(text, /Total\s+2\s+240\s+20\s+260\s+0\.00003000\s+0\.00002000\s+0\.00005000/);
});

test("an unpriced or incomplete call keeps the request cost unknown", async (t) => {
  const file = await tokenFile(t);
  for (const extra of [{ model: "unknown" }, { inputTokens: null }]) {
    const priced = { ...call, model: "gpt-6-luna-fast" };
    await save(file, [priced, { ...priced, id: "b", ...extra }]);
    assert.match(report(file), /^Total\s+2\s+\S+\s+20\s+\S+\s+\?.*\?$/m);
  }
});

test("a turn without recorded calls has no price", async (t) => {
  const file = await tokenFile(t);
  await save(file, [
    { type: "turn.settled", sessionId: "one", turnId: "empty", outcome: "cancelled" },
  ]);
  assert.match(report(file), /^Total\s+0\s+\S+\s+\S+\s+\?\s+\?\s+\?\s+\?$/m);
});

test("eval prices cache reads and writes once and applies long rates per call", (t) => {
  const short = { inputTokens: 200000, cacheReadTokens: 100000, cacheWriteTokens: 20000, outputTokens: 1000 };
  const long = { ...short, inputTokens: 300000 };
  const attempt = (usage, calls) => ({
    id: "fixture",
    verdict: "passed",
    result: {
      derived: { models: ["codex/gpt-6-luna-fast"], usage },
      events: calls.map((usage) => ({ type: "usage.recorded", data: { kind: "model", usage } })),
    },
  });
  const pair = { inputTokens: 400000, cacheReadTokens: 200000, cacheWriteTokens: 40000, outputTokens: 2000 };
  const table = t.mock.method(console, "table", () => {});
  tokenReporter().onRunComplete({
    results: [attempt(pair, [short, short]), attempt(long, [long]), attempt(undefined, [])],
  });
  const [regular, premium, missing] = table.mock.calls[0].arguments[0];
  assert.equal(regular["Input USD"], "0.04600000");
  assert.equal(regular["Output USD"], "0.00200000");
  assert.equal(regular["Total USD"], "0.04800000");
  assert.equal(premium["Input USD"], "0.08600000");
  assert.equal(premium["Output USD"], "0.00150000");
  assert.equal(premium["Total USD"], "0.08750000");
  assert.equal(missing["Total USD"], "?");
});

test("report counts each provider call once and separates turns, phases and cache reads", async (t) => {
  const file = await tokenFile(t);
  await save(file, [
    { ...call, sessionId: "previous", id: "old", inputTokens: 900 },
    call,
    call,
    { ...call, id: "b", inputTokens: 140 },
    { ...call, id: "c", phase: "answer", inputTokens: 170, outputTokens: 20 },
    { type: "turn.settled", sessionId: "one", turnId: "first", outcome: "completed" },
  ]);
  const text = report(file);
  assert.doesNotMatch(text, /previous/);
  assert.match(text, /browser_snapshot\s+120\s+10\s+130\s+130/);
  assert.match(text, /browser_snapshot\s+140\s+10\s+150\s+280/);
  assert.match(text, /answer\s+170\s+20\s+190\s+470/);
  assert.match(text, /browser_snapshot\s+2\s+260\s+20\s+280/);
  assert.match(text, /Total\s+3\s+430\s+40\s+470/);
  assert.match(report(file, "--all"), /previous/);
});

test("failed calls, missing counts and cancelled turns cannot produce a complete total", async (t) => {
  const file = await tokenFile(t);
  await save(file, [
    { ...call, id: "failed", phase: "failed", outcome: "failed", inputTokens: null, outputTokens: null },
    { ...call, outputTokens: null },
    { ...call, id: "retry", outputTokens: 0 },
    { type: "turn.settled", sessionId: "one", turnId: "first", outcome: "cancelled" },
  ]);
  const text = report(file);
  assert.match(text, /cancelled/);
  assert.match(text, /failed\s+\?\s+\?\s+\?/);
  assert.match(text, /browser_snapshot\s+120\s+0\s+120\s+\?/);
  assert.match(text, /incomplete/i);
});

test("watch survives a partial write and refreshes when the call completes", { timeout: 6000 }, async (t) => {
  const file = await tokenFile(t);
  const line = JSON.stringify(call);
  await writeFile(file, line.slice(0, 20));
  const child = spawn(process.execPath, ["scripts/tokens.mjs", "--watch"], {
    cwd: agentRoot,
    env: { ...process.env, BOTANIX_TOKEN_LOG: file },
  });
  t.after(() => child.kill());
  let output = "";
  for await (const chunk of child.stdout) {
    output += chunk;
    if (output.includes("No token records") && !output.includes("browser_snapshot")) {
      await appendFile(file, line.slice(20) + "\n");
    }
    if (output.includes("browser_snapshot")) break;
  }
  assert.match(output, /browser_snapshot\s+120\s+10\s+130/);
});

test("a provider stream without a terminal event stays visible as incomplete", async (t) => {
  const file = await tokenFile(t);
  const events = await capture(t, file);
  const scope = { sessionId: "one", turnId: "first", runId: "r", attempt: 0 };
  await events["model.call.started"]({
    type: "model.call.started", idempotencyKey: "pending", scope,
    model: { modelId: "fixture", provider: "test" }, input: { messages: ["private"] },
  });
  await events["turn.settled"]({
    type: "turn.settled", sessionId: "one", turnId: "first", outcome: "cancelled",
  });
  assert.doesNotMatch(await readFile(file, "utf8"), /private/);
  const text = report(file);
  assert.match(text, /unfinished/);
  assert.match(text, /incomplete/i);
});

test("Eve records a multi-tool call once, excludes content and closes the turn", async (t) => {
  const file = await tokenFile(t);
  const events = await capture(t, file);
  const scope = { sessionId: "one", turnId: "first", runId: "r", attempt: 0 };
  const event = {
    type: "model.call.settled",
    scope,
    outcome: "completed",
    idempotencyKey: "first-call",
    responseModelId: "fixture",
    finishReason: "tool-calls",
    content: [
      { type: "tool-call", toolName: "snapshot", input: "secret arguments" },
      { type: "tool-call", toolName: "click", input: "secret arguments" },
      { type: "tool-call", toolName: "click", input: "secret arguments" },
    ],
    providerMetadata: { internal: "secret provider metadata" },
    usage: { inputTokens: 120, outputTokens: 10, inputTokenDetails: { cacheReadTokens: 100 } },
  };
  const settle = events["model.call.settled"];
  await settle(event);
  assert.match(report(file), /click \+ snapshot\s+120\s+10\s+130\s+130\s+100/);
  await settle({
    ...event, idempotencyKey: "second-call", finishReason: "stop",
    content: [{ type: "text", text: "secret response" }],
  });
  await events["turn.settled"]({
    type: "turn.settled", sessionId: "one", turnId: "first", outcome: "completed",
  });
  const text = report(file);
  assert.match(text, /first.*completed/);
  assert.match(text, /answer\s+120\s+10\s+130\s+260/);
  const raw = await readFile(file, "utf8");
  assert.doesNotMatch(raw, /secret/);
  assert.equal(raw.trim().split("\n").length, 3);
  await settle({
    type: "model.call.settled", idempotencyKey: "third-call",
    scope: { ...scope, turnId: "second" }, outcome: "failed", error: "secret error",
  });
  assert.match(report(file), /failed\s+\?\s+\?\s+\?/);
  assert.doesNotMatch(await readFile(file, "utf8"), /secret/);
});

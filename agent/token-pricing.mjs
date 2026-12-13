// API-equivalent USD per million tokens, including 30-minute cache writes.
// https://developers.openai.com/api/docs/models/gpt-6-luna
const luna = { input: 0.10, read: 0.01, write: 0.125, output: 0.50 };
const longPrompt = 272_000;
/** @type {{ inputUsd: number | null, outputUsd: number | null }} */
const unknown = { inputUsd: null, outputUsd: null };

/** Price a call, or an eval's usage with the individual calls for tiering. */
export function estimateCost(model, usage, calls = [usage]) {
  const match = /^(?:(?:codex|chatgpt|openai)\/)?gpt-6-luna(-fast)?$/.exec(model);
  if (!match || usage?.inputTokens == null || usage.outputTokens == null) return unknown;
  const multiplier = match[1] ? 2 : 1;

  // The long-prompt threshold applies to a single request, never a session sum.
  const requests = usage.inputTokens > longPrompt ? calls : [usage];
  let inputUsd = 0;
  let outputUsd = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  for (const request of requests) {
    const read = request.cacheReadTokens ?? 0;
    const write = request.cacheWriteTokens ?? 0;
    const uncached = request.inputTokens - read - write;
    if (uncached < 0 || read < 0 || write < 0 || request.outputTokens < 0) return unknown;
    const long = request.inputTokens > longPrompt;
    const input = uncached * luna.input + read * luna.read + write * luna.write;
    inputUsd += input * (long ? 2 : 1);
    outputUsd += request.outputTokens * luna.output * (long ? 1.5 : 1);
    inputTokens += request.inputTokens;
    outputTokens += request.outputTokens;
  }
  if (inputTokens !== usage.inputTokens || outputTokens !== usage.outputTokens) return unknown;
  return {
    inputUsd: inputUsd * multiplier / 1_000_000,
    outputUsd: outputUsd * multiplier / 1_000_000,
  };
}

export function costColumns({ inputUsd, outputUsd } = unknown) {
  const total = inputUsd == null || outputUsd == null ? null : inputUsd + outputUsd;
  return {
    "Input USD": inputUsd?.toFixed(8) ?? "?",
    "Output USD": outputUsd?.toFixed(8) ?? "?",
    "Total USD": total?.toFixed(8) ?? "?",
  };
}

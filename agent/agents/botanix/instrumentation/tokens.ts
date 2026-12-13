import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { defineInstrumentation } from "eve/instrumentation";

async function record(row: object) {
  const file = process.env.BOTANIX_TOKEN_LOG;
  if (!file) return;
  await mkdir(dirname(file), { recursive: true });
  const line = JSON.stringify({ at: new Date().toISOString(), ...row });
  await appendFile(file, line + "\n", { mode: 0o600 });
}

export default defineInstrumentation({
  // Only inspect output parts to identify requested tools. Never persist content.
  tracePolicy: () => process.env.BOTANIX_TOKEN_LOG
    ? { emit: true, recordInputs: false, recordOutputs: true }
    : { emit: false },
  events: {
    // A cancelled stream can end without a model.call.settled event.
    "model.call.started"({ type, scope, model, idempotencyKey }) {
      const { sessionId, turnId, runId, attempt } = scope;
      return record({
        type, id: idempotencyKey, sessionId, turnId, runId, attempt,
        model: model.modelId, provider: model.provider,
      });
    },
    "model.call.settled"(event) {
      const { sessionId, turnId, runId, attempt } = event.scope;
      const completed = event.outcome === "completed" ? event : undefined;
      const usage = completed?.usage;
      const tools = completed?.content
        ?.filter((part) => part.type === "tool-call")
        .map((part) => part.toolName);
      const reason = completed?.finishReason;
      const phase = tools?.length
        ? [...new Set(tools)].sort().join(" + ")
        : reason === "stop" ? "answer" : reason ?? event.outcome;

      return record({
        type: event.type,
        id: event.idempotencyKey,
        sessionId, turnId, runId, attempt,
        model: completed?.responseModelId,
        outcome: event.outcome,
        phase,
        inputTokens: usage?.inputTokens ?? null,
        outputTokens: usage?.outputTokens ?? null,
        cacheReadTokens: usage?.inputTokenDetails?.cacheReadTokens ?? null,
        cacheWriteTokens: usage?.inputTokenDetails?.cacheWriteTokens ?? null,
      });
    },
    "turn.settled"({ type, sessionId, turnId, outcome }) {
      return record({ type, sessionId, turnId, outcome });
    },
  },
});

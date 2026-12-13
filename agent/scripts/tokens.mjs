import { readFileSync, watchFile } from "node:fs";
import { parseArgs } from "node:util";
import { loadLocalEnvironment } from "../local-settings.mjs";
import { costColumns, estimateCost } from "../token-pricing.mjs";
import { tokenLogPath } from "./runtime.mjs";

const { values } = parseArgs({
  options: { watch: { type: "boolean" }, all: { type: "boolean" } },
});
await loadLocalEnvironment();
const file = tokenLogPath();

function readTurns() {
  let data;
  try {
    data = readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const turns = new Map();
  // The writer may still be appending the last record.
  if (values.watch) data = data.slice(0, data.lastIndexOf("\n") + 1);
  for (const line of data.split("\n")) {
    if (!line) continue;
    const row = JSON.parse(line);
    const key = JSON.stringify([row.sessionId, row.turnId ?? row.runId]);
    const turn = turns.get(key) ?? {
      sessionId: row.sessionId,
      turnId: row.turnId ?? "outside turn " + row.runId,
      calls: new Map(),
      status: row.turnId ? "in progress" : "unassigned",
    };
    if (row.type === "turn.settled") {
      turn.status = row.outcome;
    } else if (row.type === "model.call.settled") {
      // Fast mode appears on the requested model but can be absent from the reply.
      const model = turn.calls.get(row.id)?.model ?? row.model;
      turn.calls.set(row.id, { ...row, model });
    } else if (row.type === "model.call.started" && !turn.calls.has(row.id)) {
      turn.calls.set(row.id, row);
    } else continue;
    // Keep the most recently updated turn last, even with interleaved sessions.
    turns.delete(key);
    turns.set(key, turn);
  }
  return [...turns.values()];
}

function add(a, b) {
  return a == null || b == null ? null : a + b;
}

function emptyStats() {
  return { count: 0, input: 0, output: 0, inputUsd: 0, outputUsd: 0 };
}

function accumulate(stats, call, cost) {
  stats.count++;
  stats.input = add(stats.input, call.inputTokens);
  stats.output = add(stats.output, call.outputTokens);
  stats.total = add(stats.input, stats.output);
  stats.inputUsd = add(stats.inputUsd, cost.inputUsd);
  stats.outputUsd = add(stats.outputUsd, cost.outputUsd);
}

function table(rows) {
  const cells = rows.map((row) => row.map((value) => String(value ?? "?")));
  const widths = cells[0].map((_, i) => Math.max(...cells.map((row) => row[i].length)));
  return cells.map((row) => row.map((cell, i) =>
    i === 0 ? cell.padEnd(widths[i]) : cell.padStart(widths[i]),
  ).join("  ")).join("\n");
}

function render(turn) {
  const prices = Object.keys(costColumns());
  const calls = [["Call / phase", "Input", "Output", "Total", "Running", "Cache read", ...prices]];
  const phases = new Map();
  const total = emptyStats();
  for (const call of turn.calls.values()) {
    const cost = estimateCost(call.model, call);
    accumulate(total, call, cost);
    const name = call.phase ?? (turn.status === "in progress" ? "pending" : "unfinished");
    const phase = phases.get(name) ?? emptyStats();
    accumulate(phase, call, cost);
    phases.set(name, phase);
    calls.push([
      `${total.count}. ${name}`, call.inputTokens, call.outputTokens,
      add(call.inputTokens, call.outputTokens), total.total, call.cacheReadTokens,
      ...Object.values(costColumns(cost)),
    ]);
  }
  const summary = [["Phase", "Calls", "Input", "Output", "Total", ...prices]];
  const answer = phases.get("answer");
  if (answer) {
    phases.delete("answer");
    phases.set("answer", answer);
  }
  for (const [name, stats] of [...phases, ["Total", total]]) {
    const cost = costColumns(stats.count ? stats : undefined);
    summary.push([
      name, stats.count, stats.input, stats.output, stats.total, ...Object.values(cost),
    ]);
  }
  const heading = `Session ${turn.sessionId} · Turn ${turn.turnId} · ${turn.status} · Estimated API cost`;
  const lines = [heading, table(calls), table(summary)];
  if (total.total == null) lines.push("Incomplete usage. Missing counts are marked ?.");
  return lines.join("\n\n");
}

function show() {
  const turns = readTurns();
  if (values.watch && process.stdout.isTTY) console.clear();
  if (!turns.length) {
    console.log("No token records yet. Start npm run dev and send a request.");
    return;
  }
  console.log((values.all ? turns : turns.slice(-1)).map(render).join("\n\n"));
}

if (values.watch) watchFile(file, { interval: 500 }, show);
show();

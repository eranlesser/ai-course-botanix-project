import type { EvalReporter } from "eve/evals/reporters";
import { costColumns, estimateCost } from "../../../token-pricing.mjs";

/** Prints each attempt's verdict and whole-session token use after the run. */
export function tokenReporter(): EvalReporter {
  return {
    onRunStart() {},
    onEvalComplete() {},
    onRunComplete(summary) {
      console.log("\nToken use and estimated API cost per attempt (agent only)");
      console.table(
        summary.results.map((result) => {
          const { usage, models } = result.result.derived;
          const calls = result.result.events.flatMap((event) =>
            event.type === "usage.recorded" && event.data.kind === "model"
              ? [event.data.usage] : [],
          );
          const cost = estimateCost(models.length === 1 ? models[0] : undefined, usage, calls);
          return {
            eval: result.attempt ? `${result.id}#${result.attempt}` : result.id,
            verdict: result.verdict,
            input: usage?.inputTokens ?? "not reported",
            cached: usage?.cacheReadTokens ?? "not reported",
            output: usage?.outputTokens ?? "not reported",
            total: usage
              ? usage.inputTokens + usage.outputTokens
              : "not reported",
            ...costColumns(cost),
          };
        }),
      );
    },
  };
}

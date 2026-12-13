import { google } from "@ai-sdk/google";
import { defineEvalConfig } from "eve/evals";
import { tokenReporter } from "./token-reporter.js";

export default defineEvalConfig({
  // Grades replies only; the agent under test keeps its own model.
  judge: { model: google.decisionModel("gemini-decision-1") },
  // Every attempt drives the same local browser.
  maxConcurrency: 1,
  timeoutMs: 600_000,
  reporters: [tokenReporter()],
});

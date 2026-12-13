import { generateText, jsonSchema, ToolChoiceViolationError } from "ai";
import { createModelSelection } from "../model.mjs";

export async function checkModelAccess(config) {
  if (config.provider === "chatgpt" || config.provider === "anthropic") {
    throw new Error(
      "--check-model checks Azure OpenAI or Gemini. For ChatGPT or Anthropic, sign in with /login in Eve and send a message.",
    );
  }
  const name = config.provider === "gemini" ? "Gemini" : "Azure";
  let result;
  try {
    result = await generateText({
      model: createModelSelection(config).model,
      prompt: "Call project_check once. Do not write any text.",
      tools: {
        project_check: {
          description:
            "Confirm that tool calling works. This check has no side effects.",
          inputSchema: jsonSchema({
            type: "object",
            properties: {},
            required: [],
            additionalProperties: false,
          }),
        },
      },
      toolChoice: "required",
      maxOutputTokens: 2048,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    if (ToolChoiceViolationError.isInstance(error)) {
      throw new Error(
        `${name} responded without the requested tool call. Use a ${config.provider === "gemini" ? "model" : "deployment"} that supports tool calling.`,
      );
    }
    // Provider responses may contain credentials or endpoint details. Print only status.
    const status = Number.isInteger(error.statusCode)
      ? ` (HTTP ${error.statusCode})`
      : "";
    const failure = new Error(
      config.provider === "gemini"
        ? `Gemini model check failed${status}. Check the Google AI Studio key, GEMINI_MODEL, network access, and quota.`
        : `Azure model check failed${status}. Check the key, endpoint, deployment, network access, and quota. The deployment must support tool calling with the selected AZURE_OPENAI_API (responses or chat).`,
    );
    failure.statusCode = Number.isInteger(error.statusCode) ? error.statusCode : undefined;
    throw failure;
  }
  if (!result.toolCalls.some((call) => call.toolName === "project_check")) {
    throw new Error(
      `${name} responded without the requested tool call. Use a ${config.provider === "gemini" ? "model" : "deployment"} that supports tool calling.`,
    );
  }
}

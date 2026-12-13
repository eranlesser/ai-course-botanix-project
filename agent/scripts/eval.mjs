import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import {
  agentRoot,
  eveCli,
  checkDependencies,
  checkLoginPrerequisites,
  checkRuntime,
  reportFailure,
  tokenLogPath,
} from "./runtime.mjs";
import { checkBrowser } from "./browser-check.mjs";
import { loadLocalEnvironment } from "../local-settings.mjs";
import { readModelConfig } from "../model-config.mjs";

const siteUrl = "http://127.0.0.1:4173";

await reportFailure(async () => {
  await checkRuntime();
  await checkDependencies();
  await loadLocalEnvironment();
  const modelConfig = readModelConfig();
  process.env.PROJECT_PROVIDER = modelConfig.provider;
  await checkLoginPrerequisites(modelConfig.provider);
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
    throw new Error(
      "The eval judge needs GOOGLE_GENERATIVE_AI_API_KEY in .env.local or your shell.",
    );
  }
  const browserEnvironment = await checkBrowser();
  browserEnvironment.BOTANIX_TOKEN_LOG = tokenLogPath();

  let siteProcess;
  try {
    if (!(await siteIsReady())) {
      siteProcess = spawn(
        process.execPath,
        [resolve(agentRoot, "supplier-site/server.mjs")],
        { cwd: agentRoot, stdio: ["ignore", "ignore", "inherit"] },
      );
      await waitForSite(siteProcess);
    }

    const eveProcess = spawn(
      process.execPath,
      [eveCli, "eval", "--agent", "botanix", ...process.argv.slice(2)],
      { cwd: agentRoot, stdio: "inherit", env: browserEnvironment },
    );
    const [exitCode] = await once(eveProcess, "exit");
    process.exitCode = exitCode ?? 1;
  } finally {
    siteProcess?.kill();
  }
});

async function siteIsReady() {
  try {
    const response = await fetch(siteUrl, { signal: AbortSignal.timeout(500) });
    return (
      response.ok &&
      (await response.text()).includes(
        'name="application-name" content="Botanical Supplier Hub"',
      )
    );
  } catch {
    return false;
  }
}

async function waitForSite(child) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    if (await siteIsReady()) return;
    if (child.exitCode !== null || child.signalCode !== null) break;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 50));
  }
  child.kill();
  throw new Error(
    `Supplier site did not start at ${siteUrl}; check that port 4173 is free.`,
  );
}

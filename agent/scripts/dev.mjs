import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { promisify } from "node:util";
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
import { readModelConfig, printModelGuidance } from "../model-config.mjs";

const siteUrl = "http://127.0.0.1:4173";
let siteProcess;
let eveProcess;

process.on("exit", () => {
  eveProcess?.kill();
  siteProcess?.kill();
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (eveProcess) eveProcess.kill(signal);
    else process.exit(signal === "SIGINT" ? 130 : 143);
  });
}

await reportFailure(async () => {
  await checkRuntime();
  await checkDependencies();
  await loadLocalEnvironment();
  const modelConfig = readModelConfig();
  // Keep Eve's selected provider consistent with this launcher's checks.
  process.env.PROJECT_PROVIDER = modelConfig.provider;
  await checkLoginPrerequisites(modelConfig.provider);
  const browserEnvironment = await checkBrowser();
  browserEnvironment.BOTANIX_TOKEN_LOG = tokenLogPath();
  printModelGuidance(modelConfig);

  try {
    if (!(await siteIsReady())) {
      siteProcess = spawn(
        process.execPath,
        [resolve(agentRoot, "supplier-site/server.mjs")],
        {
          cwd: agentRoot,
          stdio: ["ignore", "ignore", "inherit"],
        },
      );
      await waitForSite(siteProcess);
    }

    console.log(`Supplier site ready at ${siteUrl}`);
    console.log("Run npm run tokens -- --watch in another terminal for live token usage.");
    await openSite();

    eveProcess = spawn(
      process.execPath,
      [
        eveCli,
        "dev",
        "--agent",
        "botanix",
        "--assistant-response-stats",
        "tokens",
        ...process.argv.slice(2),
      ],
      { cwd: agentRoot, stdio: "inherit", env: browserEnvironment },
    );

    const [exitCode, signal] = await once(eveProcess, "exit");
    process.exitCode = exitCode ?? (signal === "SIGINT" ? 130 : 1);
  } finally {
    siteProcess?.kill();
  }
});

async function openSite() {
  const command =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "cmd.exe"
        : "xdg-open";
  const args =
    process.platform === "win32" ? ["/c", "start", "", siteUrl] : [siteUrl];
  try {
    await promisify(execFile)(command, args, { timeout: 5_000 });
  } catch {
    console.warn(`Open ${siteUrl} in your browser.`);
  }
}

async function siteIsReady() {
  try {
    const response = await fetch(siteUrl, {
      signal: AbortSignal.timeout(500),
    });
    return (
      response.ok && (await response.text()).includes('name="application-name" content="Botanical Supplier Hub"')
    );
  } catch {
    return false;
  }
}

async function waitForSite(child) {
  const deadline = Date.now() + 5_000;

  while (Date.now() < deadline) {
    if (await siteIsReady()) return;
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `Supplier site could not start at ${siteUrl}; check that port 4173 is free.`,
      );
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 50));
  }

  child.kill();
  throw new Error(`Supplier site did not start at ${siteUrl}.`);
}

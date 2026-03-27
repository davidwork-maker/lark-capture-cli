#!/usr/bin/env node

import { parseArgs, usage } from "./config.js";
import { CaptureError } from "./errors.js";
import { runCaptureJob } from "./job.js";

async function main() {
  const config = parseArgs(process.argv.slice(2));
  if (config.help) {
    console.log(usage());
    process.exitCode = 0;
    return;
  }

  const result = await runCaptureJob(config);
  console.log(
    JSON.stringify(
      {
        status: result.finalStatus,
        pagesCaptured: result.pages.length,
        artifacts: result.artifacts,
        debugDir: config.debugDir,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  if (error instanceof CaptureError) {
    console.error(`[${error.code}] ${error.message}`);
    if (error.details && Object.keys(error.details).length) {
      console.error(JSON.stringify(error.details, null, 2));
    }
    process.exitCode = 1;
    return;
  }

  console.error(error);
  process.exitCode = 1;
});

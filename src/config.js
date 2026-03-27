import path from "node:path";
import process from "node:process";

import { captureError } from "./errors.js";

const DEFAULTS = {
  mode: "auto",
  dpr: 2,
  timeoutMs: 12_000,
  tailInteractivePages: 3,
  viewportWidth: 1600,
  viewportHeight: 900,
};

function takeValue(args, index, flag) {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw captureError("CLI_USAGE", `Missing value for ${flag}`);
  }

  return value;
}

export function parseArgs(argv) {
  const args = [...argv];
  const positional = [];
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }

    switch (token) {
      case "--mode":
        options.mode = takeValue(args, index, token);
        index += 1;
        break;
      case "--out":
        options.outDir = takeValue(args, index, token);
        index += 1;
        break;
      case "--profile":
        options.profileDir = takeValue(args, index, token);
        index += 1;
        break;
      case "--debug-dir":
        options.debugDir = takeValue(args, index, token);
        index += 1;
        break;
      case "--browser-path":
        options.browserPath = takeValue(args, index, token);
        index += 1;
        break;
      case "--dpr":
        options.dpr = Number(takeValue(args, index, token));
        index += 1;
        break;
      case "--timeout-ms":
        options.timeoutMs = Number(takeValue(args, index, token));
        index += 1;
        break;
      case "--tail-interactive-pages":
        options.tailInteractivePages = Number(takeValue(args, index, token));
        index += 1;
        break;
      case "--help":
        options.help = true;
        break;
      default:
        throw captureError("CLI_USAGE", `Unknown flag: ${token}`);
    }
  }

  if (options.help) {
    return { help: true };
  }

  if (positional.length !== 1) {
    throw captureError("CLI_USAGE", "Exactly one Lark URL is required.");
  }

  const url = positional[0];
  const mode = options.mode ?? DEFAULTS.mode;
  if (!["auto", "pdf", "images"].includes(mode)) {
    throw captureError("CLI_USAGE", `Unsupported mode: ${mode}`);
  }

  const outDir = path.resolve(options.outDir ?? "./artifacts");
  const debugDir = path.resolve(options.debugDir ?? path.join(outDir, "debug"));
  const profileDir = path.resolve(options.profileDir ?? "./profile");
  const dpr = options.dpr ?? DEFAULTS.dpr;
  const timeoutMs = options.timeoutMs ?? DEFAULTS.timeoutMs;
  const tailInteractivePages = options.tailInteractivePages ?? DEFAULTS.tailInteractivePages;

  if (!Number.isFinite(dpr) || dpr < 1) {
    throw captureError("CLI_USAGE", "DPR must be a number >= 1.");
  }

  if (!Number.isFinite(timeoutMs) || timeoutMs < 1_000) {
    throw captureError("CLI_USAGE", "timeout-ms must be >= 1000.");
  }

  if (!Number.isInteger(tailInteractivePages) || tailInteractivePages < 1) {
    throw captureError("CLI_USAGE", "tail-interactive-pages must be an integer >= 1.");
  }

  return {
    url,
    mode,
    outDir,
    debugDir,
    profileDir,
    dpr,
    timeoutMs,
    tailInteractivePages,
    browserPath: options.browserPath,
    viewport: {
      width: DEFAULTS.viewportWidth,
      height: DEFAULTS.viewportHeight,
    },
    cwd: process.cwd(),
  };
}

export function usage() {
  return [
    "Usage:",
    "  capture-lark <url> [options]",
    "",
    "Options:",
    "  --mode auto|pdf|images",
    "  --out <dir>",
    "  --profile <dir>",
    "  --debug-dir <dir>",
    "  --browser-path <path>",
    "  --dpr <number>",
    "  --timeout-ms <number>",
    "  --tail-interactive-pages <number>",
    "  --help",
  ].join("\n");
}

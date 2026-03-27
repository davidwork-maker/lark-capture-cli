import fs from "node:fs";

import { chromium } from "playwright";

import { captureError } from "./errors.js";

function buildLaunchOptions(config, extra = {}) {
  return {
    headless: false,
    viewport: config.viewport,
    deviceScaleFactor: config.dpr,
    screen: {
      width: config.viewport.width,
      height: config.viewport.height,
    },
    ignoreHTTPSErrors: true,
    ...extra,
  };
}

function browserCandidates(config) {
  if (config.browserPath) {
    return [
      {
        label: "custom",
        options: buildLaunchOptions(config, {
          executablePath: config.browserPath,
        }),
      },
    ];
  }

  const candidates = [
    {
      label: "chrome",
      options: buildLaunchOptions(config, { channel: "chrome" }),
    },
    {
      label: "chrome-beta",
      path: "/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta",
      options: buildLaunchOptions(config, {
        executablePath: "/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta",
      }),
    },
    {
      label: "bundled-chromium",
      options: buildLaunchOptions(config),
    },
  ];

  return candidates.filter((candidate) => !candidate.path || fs.existsSync(candidate.path));
}

export async function launchBrowserContext(config) {
  const errors = [];

  for (const candidate of browserCandidates(config)) {
    try {
      const context = await chromium.launchPersistentContext(config.profileDir, candidate.options);
      const page = context.pages()[0] ?? (await context.newPage());
      page.setDefaultTimeout(config.timeoutMs);
      return {
        context,
        page,
        browserLabel: candidate.label,
      };
    } catch (error) {
      errors.push({
        browser: candidate.label,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  throw captureError("BROWSER_UNAVAILABLE", "No usable Chromium-based browser was available.", {
    attempts: errors,
  });
}

import fs from "node:fs/promises";
import path from "node:path";

import { launchBrowserContext } from "./browser.js";
import { waitForRenderablePage } from "./capture/stability.js";
import { averageHashFromBuffer, hashDistance } from "./capture/hash.js";
import { captureError, CaptureError } from "./errors.js";
import { Logger } from "./logger.js";
import { writeManifest } from "./manifest.js";
import { composePdf } from "./pdf.js";
import { askTailAction, waitForEnter } from "./prompt.js";
import {
  clickMarkedElement,
  detectLoginPrompt,
  ensureProbe,
  extractTotalPagesHint,
  getPageMetrics,
  hideGlobalWatermarks,
  hideWatermarks,
  isolateTargetPage,
  locatorForId,
  probeStageViewer,
  probeViewer,
  restoreIsolation,
  scrollElementIntoCenter,
  scrollForward,
} from "./lark/viewer.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function zeroPad(number, width = 4) {
  return String(number).padStart(width, "0");
}

async function captureWithFallbacks(page, surface, locator, outputPath, scrollId, targetId) {
  try {
    await locator.screenshot({
      path: outputPath,
      type: "png",
      animations: "disabled",
    });
    return "element";
  } catch {
    const box = await locator.boundingBox();
    if (box) {
      try {
        await page.screenshot({
          path: outputPath,
          type: "png",
          clip: {
            x: Math.max(0, box.x),
            y: Math.max(0, box.y),
            width: Math.max(1, box.width),
            height: Math.max(1, box.height),
          },
          animations: "disabled",
        });
        return "clip";
      } catch {
        // Fall through to viewport capture.
      }
    }

    if (scrollId) {
      await isolateTargetPage(surface, scrollId, targetId);
    }
    try {
      await page.screenshot({
        path: outputPath,
        type: "png",
        animations: "disabled",
      });
    } finally {
      if (scrollId) {
        await restoreIsolation(surface, scrollId);
      }
    }
    return "viewport";
  }
}

function isLikelyDuplicate(previousEntry, currentHash, currentLabel, currentId) {
  if (!previousEntry?.hash || !currentHash) {
    return false;
  }

  const closeHash = hashDistance(previousEntry.hash, currentHash) <= 2;
  if (!closeHash) {
    return false;
  }

  if (previousEntry.pageId === currentId) {
    return true;
  }

  return Boolean(previousEntry.label && currentLabel && previousEntry.label === currentLabel);
}

function candidateKey(candidate) {
  if (candidate.label) {
    return `label:${candidate.label}`;
  }

  return `pos:${Math.round(candidate.top)}:${Math.round(candidate.left)}`;
}

async function chooseBestProbe(surface) {
  const scrollProbe = await probeViewer(surface).catch(() => null);
  const stageProbe = await probeStageViewer(surface).catch(() => null);

  if (scrollProbe?.pages?.length && stageProbe?.pages?.length) {
    return stageProbe.pages.length > scrollProbe.pages.length ? stageProbe : scrollProbe;
  }

  return scrollProbe ?? stageProbe ?? null;
}

function isSettledProbe(probe) {
  if (!probe?.pages?.length) {
    return false;
  }

  if (probe.strategy === "stage") {
    return probe.pages.length >= 2 || (probe.totalPagesHint ?? 0) > 1;
  }

  return probe.pages.length >= 2 || (probe.totalPagesHint ?? 0) > 1;
}

async function awaitViewer(page, logger, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let promptedForLogin = false;

  while (Date.now() < deadline) {
    const candidates = [
      {
        surface: page,
        kind: "page",
        url: page.url(),
      },
      ...page
        .frames()
        .filter((frame) => frame !== page.mainFrame())
        .map((frame, index) => ({
          surface: frame,
          kind: "frame",
          url: frame.url(),
          frameIndex: index,
        })),
    ];

    for (const candidate of candidates) {
      try {
        const probe = await chooseBestProbe(candidate.surface);
        if (probe?.pages?.length && isSettledProbe(probe)) {
          return {
            ...ensureProbe(probe),
            surface: candidate.surface,
            surfaceKind: candidate.kind,
            surfaceUrl: candidate.url,
            frameIndex: candidate.frameIndex ?? null,
          };
        }
      } catch {
        continue;
      }
    }

    if (await detectLoginPrompt(page)) {
      if (!process.stdin.isTTY) {
        throw captureError(
          "LOGIN_REQUIRED",
          "Lark login is required before capture. Re-run from an interactive terminal or reuse a populated profile directory.",
        );
      }

      if (!promptedForLogin) {
        logger.warn("Login prompt detected, waiting for manual login.");
        await waitForEnter("Please complete the Lark login flow in the opened browser.");
        promptedForLogin = true;
      }
    }

    await sleep(1_000);
  }

  throw captureError("VIEWER_NOT_FOUND", "Timed out waiting for the Lark viewer.");
}

async function maybeHandleTailRecovery({ logger, acceptedPages, expectedTotal, config }) {
  const nearTail =
    expectedTotal === null ||
    acceptedPages.length >= Math.max(1, expectedTotal - config.tailInteractivePages);

  if (!nearTail) {
    return "retry";
  }

  logger.warn("Tail-page recovery required.", {
    capturedPages: acceptedPages.length,
    expectedTotal,
  });
  return askTailAction(
    `Tail-page render is unstable. Captured ${acceptedPages.length} page(s). Expected total: ${expectedTotal ?? "unknown"}.`,
  );
}

export async function runCaptureJob(config) {
  await fs.mkdir(config.outDir, { recursive: true });
  await fs.mkdir(config.debugDir, { recursive: true });
  const pagesDir = path.join(config.outDir, "pages");
  await fs.mkdir(pagesDir, { recursive: true });

  const logger = new Logger(config.debugDir);
  await logger.init();

  const manifest = {
    sourceUrl: config.url,
    mode: config.mode,
    dpr: config.dpr,
    profileDir: config.profileDir,
    pages: [],
    artifacts: {},
    finalStatus: "running",
  };

  const { context, page, browserLabel } = await launchBrowserContext(config);
  try {
    manifest.browser = browserLabel;
    await logger.event("browser_launch", {
      browser: browserLabel,
    });
    logger.info("Opening URL.", { url: config.url });
    await page.goto(config.url, {
      waitUntil: "domcontentloaded",
      timeout: Math.max(config.timeoutMs, 30_000),
    });

    await hideGlobalWatermarks(page);
    let probe = await awaitViewer(page, logger, Math.max(config.timeoutMs, 30_000));
    const surface = probe.surface;
    const outerCounterHint = await extractTotalPagesHint(page);
    manifest.resolvedUrl = probe.locationHref;
    manifest.viewerSurface = {
      kind: probe.surfaceKind,
      url: probe.surfaceUrl,
      frameIndex: probe.frameIndex,
    };
    await logger.event("viewer_probe", {
      url: probe.locationHref,
      surfaceKind: probe.surfaceKind,
      surfaceUrl: probe.surfaceUrl,
      totalPagesHint: probe.totalPagesHint ?? outerCounterHint?.total ?? null,
    });

    const acceptedIds = new Set();
    const acceptedPages = [];
    let expectedTotal = probe.totalPagesHint ?? outerCounterHint?.total ?? null;
    let plateauCount = 0;

    while (true) {
      await hideGlobalWatermarks(page);
      const reprobed =
        probe.strategy === "stage"
          ? (await probeStageViewer(surface)) ?? probe
          : (await chooseBestProbe(surface)) ?? probe;
      probe = {
        ...probe,
        ...ensureProbe(reprobed),
      };
      if (Number.isFinite(probe.totalPagesHint) && probe.totalPagesHint > 0) {
        expectedTotal = Math.max(expectedTotal ?? 0, probe.totalPagesHint);
      }

      const nextCandidate = probe.pages.find((candidate) => !acceptedIds.has(candidateKey(candidate)));
      if (!nextCandidate) {
        if (probe.strategy === "stage") {
          break;
        }

        const scrollResult = await scrollForward(surface, probe.scrollId);
        await sleep(500);

        if (!scrollResult || scrollResult.after <= scrollResult.before + 4) {
          plateauCount += 1;
        } else {
          plateauCount = 0;
        }

        if (plateauCount >= 3) {
          const action = await maybeHandleTailRecovery({
            logger,
            acceptedPages,
            expectedTotal,
            config,
          });

          if (action === "done") {
            break;
          }

          if (action === "fail") {
            throw captureError("END_UNCERTAIN", "Reached scroll plateau before the operator confirmed completion.", {
              capturedPages: acceptedPages.length,
              expectedTotal,
            });
          }

          plateauCount = 0;
        }

        continue;
      }

      let captureTargetId = nextCandidate.id;
      if (probe.strategy === "stage") {
        await clickMarkedElement(surface, nextCandidate.id);
        await sleep(600);
        const refreshedStageProbe = (await probeStageViewer(surface)) ?? probe;
        probe = {
          ...probe,
          ...refreshedStageProbe,
        };
        captureTargetId = probe.stageId;
      } else {
        await scrollElementIntoCenter(surface, probe.scrollId, nextCandidate.id);
        await sleep(400);
      }

      const locator = locatorForId(surface, captureTargetId);
      const renderState = await waitForRenderablePage({
        locator,
        timeoutMs: config.timeoutMs,
        getMetrics: () => getPageMetrics(surface, captureTargetId, probe.scrollId),
      });

      if (renderState.timedOut) {
        const action = await maybeHandleTailRecovery({
          logger,
          acceptedPages,
          expectedTotal,
          config,
        });
        if (action === "retry") {
          continue;
        }
        if (action === "done") {
          break;
        }
        throw captureError("RENDER_TIMEOUT", `Timed out waiting for page ${acceptedPages.length + 1} to render.`, {
          pageOrdinal: acceptedPages.length + 1,
        });
      }

      const watermarkResult = await hideWatermarks(surface, probe.rootId);
      const globalWatermarkResult = await hideGlobalWatermarks(page);
      await logger.event("watermark_hide", {
        pageOrdinal: acceptedPages.length + 1,
        candidates: watermarkResult.candidates,
        hidden: watermarkResult.hidden,
        globalHidden: globalWatermarkResult.hidden,
      });

      const imagePath = path.join(pagesDir, `page-${zeroPad(acceptedPages.length + 1)}.png`);
      const captureMethod = await captureWithFallbacks(
        page,
        surface,
        locator,
        imagePath,
        probe.scrollId,
        captureTargetId,
      );
      const fileBuffer = await fs.readFile(imagePath);
      const imageHash = averageHashFromBuffer(fileBuffer);

      const previous = acceptedPages[acceptedPages.length - 1];
      if (isLikelyDuplicate(previous, imageHash, nextCandidate.label, nextCandidate.id)) {
        await logger.event("duplicate_page", {
          pageOrdinal: acceptedPages.length + 1,
          candidateId: nextCandidate.id,
          captureMethod,
        });
        const action = await maybeHandleTailRecovery({
          logger,
          acceptedPages,
          expectedTotal,
          config,
        });

        if (action === "retry") {
          continue;
        }
        if (action === "done") {
          break;
        }
        throw captureError("DUPLICATE_LOOP", "Repeatedly captured a duplicate page near the tail.", {
          pageOrdinal: acceptedPages.length + 1,
        });
      }

      acceptedIds.add(candidateKey(nextCandidate));
      const entry = {
        ordinal: acceptedPages.length + 1,
        pageId: candidateKey(nextCandidate),
        label: nextCandidate.label,
        text: nextCandidate.text,
        captureMethod,
        hash: imageHash,
        outputPath: imagePath,
      };
      acceptedPages.push(entry);
      manifest.pages.push({
        ordinal: entry.ordinal,
        label: entry.label,
        captureMethod: entry.captureMethod,
        outputPath: path.relative(config.outDir, entry.outputPath),
      });
      await logger.event("page_captured", {
        ordinal: entry.ordinal,
        captureMethod,
        hash: imageHash,
        label: nextCandidate.label,
      });
      logger.info("Captured page.", {
        ordinal: entry.ordinal,
        captureMethod,
      });

      if (expectedTotal && acceptedPages.length >= expectedTotal) {
        break;
      }
    }

    if (!acceptedPages.length) {
      throw captureError("VIEWER_NOT_FOUND", "No pages were captured.");
    }

    manifest.artifacts.pagesDir = path.relative(config.outDir, pagesDir);

    if (config.mode !== "images") {
      const pdfPath = path.join(config.outDir, "capture.pdf");
      try {
        await composePdf(
          acceptedPages.map((entry) => entry.outputPath),
          pdfPath,
        );
        manifest.artifacts.pdf = path.relative(config.outDir, pdfPath);
      } catch (error) {
        await logger.event("pdf_compose_failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        if (config.mode === "pdf") {
          throw captureError("PDF_COMPOSE_FAILED", "Failed to compose PDF from captured page images.", {
            cause: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    manifest.finalStatus = "success";
    await writeManifest(config.debugDir, manifest);
    await logger.event("job_completed", {
      pagesCaptured: acceptedPages.length,
      artifacts: manifest.artifacts,
    });

    return manifest;
  } catch (error) {
    const normalized =
      error instanceof CaptureError
        ? error
        : captureError("UNEXPECTED", error instanceof Error ? error.message : String(error));
    try {
      await page.screenshot({
        path: path.join(config.debugDir, "failure-page.png"),
        type: "png",
      });
    } catch {
      // Best effort only.
    }
    manifest.finalStatus = "failed";
    manifest.failure = {
      code: normalized.code,
      message: normalized.message,
      details: normalized.details,
    };
    await writeManifest(config.debugDir, manifest);
    await logger.event("job_failed", manifest.failure);
    throw normalized;
  } finally {
    await context.close();
  }
}

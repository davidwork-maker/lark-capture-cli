import { averageHashFromBuffer, blanknessFromBuffer } from "./hash.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function bboxStable(previous, current) {
  if (!previous || !current) {
    return false;
  }

  return (
    Math.abs(previous.x - current.x) <= 2 &&
    Math.abs(previous.y - current.y) <= 2 &&
    Math.abs(previous.width - current.width) <= 2 &&
    Math.abs(previous.height - current.height) <= 2
  );
}

export async function waitForRenderablePage({ locator, getMetrics, timeoutMs }) {
  const deadline = Date.now() + timeoutMs;
  let previousMetrics = null;
  let previousHash = null;
  let lastBlankness = null;

  while (Date.now() < deadline) {
    const metrics = await getMetrics();
    if (!metrics?.bbox) {
      await sleep(400);
      continue;
    }

    if (metrics.visibleRatio < 0.7 || metrics.loading || !metrics.hasRenderableContent) {
      previousMetrics = metrics.bbox;
      await sleep(500);
      continue;
    }

    let buffer;
    try {
      buffer = await locator.screenshot({
        type: "png",
        animations: "disabled",
      });
    } catch {
      await sleep(400);
      continue;
    }
    const hash = averageHashFromBuffer(buffer);
    lastBlankness = blanknessFromBuffer(buffer);

    const stable =
      bboxStable(previousMetrics, metrics.bbox) &&
      previousHash === hash &&
      lastBlankness.variance > 2;

    previousMetrics = metrics.bbox;
    previousHash = hash;

    if (stable) {
      return {
        hash,
        blankness: lastBlankness,
        buffer,
        bbox: metrics.bbox,
      };
    }

    await sleep(500);
  }

  return {
    hash: previousHash,
    blankness: lastBlankness,
    buffer: null,
    bbox: previousMetrics,
    timedOut: true,
  };
}

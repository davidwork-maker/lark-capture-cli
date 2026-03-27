import { captureError } from "../errors.js";
import { LOGIN_SELECTORS, PAGE_NODE_SELECTORS, WATERMARK_HINTS } from "./selectors.js";

const MARK_ATTR = "data-lark-capture-id";

function escapeAttribute(value) {
  return value.replace(/"/g, '\\"');
}

export function locatorForId(page, id) {
  return page.locator(`[${MARK_ATTR}="${escapeAttribute(id)}"]`).first();
}

export async function detectLoginPrompt(page) {
  for (const selector of LOGIN_SELECTORS) {
    try {
      if (await page.locator(selector).first().isVisible({ timeout: 500 })) {
        return true;
      }
    } catch {
      continue;
    }
  }

  return false;
}

export async function extractTotalPagesHint(page) {
  return page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let best = null;
    while (walker.nextNode()) {
      const value = walker.currentNode.textContent?.trim();
      if (!value || value.length > 24) {
        continue;
      }

      let total = null;
      let current = null;

      const pair = value.match(/\b(\d+)\s*\/\s*(\d+)\b/);
      if (pair) {
        current = Number(pair[1]);
        total = Number(pair[2]);
      } else {
        const totalOnly = value.match(/^\/\s*(\d+)$/);
        if (totalOnly) {
          total = Number(totalOnly[1]);
        }
      }

      if (!Number.isFinite(total) || total < 1) {
        continue;
      }

      if (!best || total > best.total) {
        best = { total, current, text: value };
      }
    }

    if (!best) {
      const bodyText = document.body.innerText || "";
      const pair = bodyText.match(/(\d+)\s*\/\s*(\d+)/);
      if (pair) {
        best = {
          current: Number(pair[1]),
          total: Number(pair[2]),
          text: pair[0],
        };
      } else {
        const totalOnly = bodyText.match(/\/\s*(\d+)/);
        if (totalOnly) {
          best = {
            current: null,
            total: Number(totalOnly[1]),
            text: totalOnly[0],
          };
        }
      }
    }

    return best;
  });
}

export async function probeViewer(page) {
  return page.evaluate(
    ({ pageNodeSelectors, watermarkHints, markAttr }) => {
      const minPageWidth = Math.max(320, Math.floor(window.innerWidth * 0.35));
      const minPageHeight = 180;

      const visibleRect = (element) => {
        const style = window.getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
          return null;
        }

        const rect = element.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) {
          return null;
        }

        return rect;
      };

      const mark = (element, prefix) => {
        if (!element) {
          return null;
        }

        const existing = element.getAttribute(markAttr);
        if (existing) {
          return existing;
        }

        const id = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        element.setAttribute(markAttr, id);
        return id;
      };

      const getPageLikeAncestor = (node, container) => {
        const isPageShell = (element) => {
          const className = element.className ? String(element.className) : "";
          const id = element.id ? String(element.id) : "";
          if (/pdfViewer|removePageBorders|textLayer|canvasWrapper|commentLayer|loadingIcon|viewerContainer|outerContainer/i.test(className)) {
            return false;
          }
          if (/^(viewer|viewerContainer|outerContainer)$/i.test(id)) {
            return false;
          }

          return Boolean(
            element.getAttribute("data-page-number") ||
              element.getAttribute("data-page-index") ||
              /^page\d+$/i.test(id) ||
              /(^|\s)page(\s|$)/i.test(className),
          );
        };

        let fallback = null;
        let current = node;
        while (current && current !== container) {
          const rect = visibleRect(current);
          if (rect && rect.width >= minPageWidth && rect.height >= minPageHeight) {
            if (isPageShell(current)) {
              return current;
            }

            if (!fallback && /^(CANVAS|IMG|SVG)$/i.test(current.tagName)) {
              fallback = current;
            }

            if (
              !fallback &&
              rect.height <= Math.max(container.clientHeight * 1.8, window.innerHeight * 2)
            ) {
              fallback = current;
            }
          }
          current = current.parentElement;
        }

        return fallback;
      };

      const collectPageCandidates = (container) => {
        const selectors = pageNodeSelectors.join(",");
        const raw = Array.from(container.querySelectorAll(selectors));
        const unique = new Set();
        const pages = [];

        for (const node of raw) {
          const candidate = getPageLikeAncestor(node, container);
          if (!candidate || unique.has(candidate)) {
            continue;
          }

          const rect = visibleRect(candidate);
          if (!rect) {
            continue;
          }

          if (rect.height > Math.max(container.clientHeight * 2.5, window.innerHeight * 2.5)) {
            continue;
          }

          const className = candidate.className ? String(candidate.className) : "";
          if (/thumb|thumbnail|sidebar|nav/i.test(className)) {
            continue;
          }

          unique.add(candidate);
          const id = mark(candidate, "page");
          pages.push({
            id,
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            text: (candidate.innerText || "").trim().slice(0, 120),
            label:
              candidate.getAttribute("aria-label") ||
              candidate.getAttribute("data-page-number") ||
              candidate.getAttribute("data-page-index") ||
              "",
          });
        }

        return pages
          .sort((left, right) => left.top - right.top || left.left - right.left)
          .reduce((result, entry) => {
            const score =
              (entry.label ? 100 : 0) +
              (entry.text ? 50 : 0) +
              (entry.height > minPageHeight ? 10 : 0);
            const existingIndex = result.findIndex(
              (candidate) =>
                Math.abs(candidate.top - entry.top) <= 4 ||
                (entry.label && candidate.label && entry.label === candidate.label),
            );

            if (existingIndex === -1) {
              result.push({
                ...entry,
                _score: score,
              });
              return result;
            }

            if (score > result[existingIndex]._score) {
              result[existingIndex] = {
                ...entry,
                _score: score,
              };
            }

            return result;
          }, [])
          .map((entry, index) => ({
            id: entry.id,
            top: entry.top,
            left: entry.left,
            width: entry.width,
            height: entry.height,
            text: entry.text,
            label: entry.label,
            ordinal: index + 1,
          }));
      };

      const findCounterHint = (root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let best = null;
        while (walker.nextNode()) {
          const value = walker.currentNode.textContent?.trim();
          if (!value || value.length > 24) {
            continue;
          }

          const match = value.match(/\b(\d+)\s*\/\s*(\d+)\b/);
          if (!match) {
            continue;
          }

          const current = Number(match[1]);
          const total = Number(match[2]);
          if (!Number.isFinite(current) || !Number.isFinite(total) || total < current || total < 1) {
            continue;
          }

          if (!best || total > best.total) {
            best = { current, total, text: value };
          }
        }

        return best;
      };

      const findTotalOnlyHint = (root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let best = null;
        while (walker.nextNode()) {
          const value = walker.currentNode.textContent?.trim();
          if (!value || value.length > 12) {
            continue;
          }

          const match = value.match(/^\/\s*(\d+)$/);
          if (!match) {
            continue;
          }

          const total = Number(match[1]);
          if (!Number.isFinite(total) || total < 1) {
            continue;
          }

          if (!best || total > best.total) {
            best = { total, text: value };
          }
        }

        return best;
      };

      const allElements = Array.from(document.querySelectorAll("body *"));
      const scrollCandidates = [];
      for (const element of allElements) {
        const rect = visibleRect(element);
        if (!rect) {
          continue;
        }

        if (rect.width < 480 || rect.height < 280) {
          continue;
        }

        if (element.scrollHeight <= element.clientHeight + 80) {
          continue;
        }

        const className = element.className ? String(element.className) : "";
        let scorePenalty = 0;
        if (/thumb|thumbnail|sidebar|outline|catalog|nav/i.test(className)) {
          scorePenalty -= 1_000;
        }
        if (rect.width < window.innerWidth * 0.45) {
          scorePenalty -= 600;
        }

        const pages = collectPageCandidates(element);
        if (!pages.length) {
          continue;
        }

        const score = pages.length * 100 + rect.width * rect.height * 0.01 + scorePenalty;
        scrollCandidates.push({
          element,
          rect,
          pages,
          score,
        });
      }

      scrollCandidates.sort((left, right) => right.score - left.score);
      const best = scrollCandidates[0];
      if (!best) {
        return null;
      }

      const root = best.element.closest("[class*='viewer'], [class*='preview'], [data-testid*='viewer']") || best.element;
      const rootId = mark(root, "root");
      const scrollId = mark(best.element, "scroll");
      const counterHint = findCounterHint(root);
      const totalOnlyHint =
        findTotalOnlyHint(document.body) ||
        (() => {
          const bodyText = document.body.innerText || "";
          const match = bodyText.match(/\/\s*(\d+)/);
          return match ? { total: Number(match[1]), text: match[0] } : null;
        })();

      const watermarkSelectors = watermarkHints.join(",");
      const watermarkCount = watermarkSelectors
        ? root.querySelectorAll(watermarkSelectors).length
        : 0;

      return {
        strategy: "scroll",
        rootId,
        scrollId,
        rootBox: {
          x: best.rect.x,
          y: best.rect.y,
          width: best.rect.width,
          height: best.rect.height,
        },
        scrollTop: best.element.scrollTop,
        scrollHeight: best.element.scrollHeight,
        clientHeight: best.element.clientHeight,
        pages: best.pages,
        observedPageCount: best.pages.length,
        totalPagesHint: counterHint?.total ?? totalOnlyHint?.total ?? null,
        currentPageHint: counterHint?.current ?? null,
        counterText: counterHint?.text ?? totalOnlyHint?.text ?? null,
        watermarkCount,
        locationHref: window.location.href,
      };
    },
    {
      pageNodeSelectors: PAGE_NODE_SELECTORS,
      watermarkHints: WATERMARK_HINTS,
      markAttr: MARK_ATTR,
    },
  );
}

export async function probeStageViewer(page) {
  return page.evaluate((markAttr) => {
    const visibleRect = (element) => {
      const style = window.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
        return null;
      }

      const rect = element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) {
        return null;
      }

      return rect;
    };

    const mark = (element, prefix) => {
      if (!element) {
        return null;
      }

      const existing = element.getAttribute(markAttr);
      if (existing) {
        return existing;
      }

      const id = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      element.setAttribute(markAttr, id);
      return id;
    };

    const stageSelectors = [
      "[class*='slide-page-block'] svg",
      "[class*='slide-canvas'] svg",
      "[class*='slide-page-block'] img",
      "[class*='slide-canvas'] img",
      "[class*='slide-page-block'] canvas",
      "[class*='slide-canvas'] canvas",
      "[class*='slide-page-block']",
      "[class*='slide-canvas-content']",
    ];

    const stageCandidates = Array.from(document.querySelectorAll(stageSelectors.join(",")))
      .map((element) => {
        const rect = visibleRect(element);
        if (!rect) {
          return null;
        }

        if (rect.x < 220 || rect.width < 700 || rect.height < 350) {
          return null;
        }

        const className = element.className ? String(element.className) : "";
        const score =
          rect.width * rect.height +
          (/^(SVG|IMG|CANVAS)$/i.test(element.tagName) ? 100_000 : 0) +
          (/slide-page-block|slide-canvas/i.test(className) ? 50_000 : 0);

        return { element, rect, score };
      })
      .filter(Boolean)
      .sort((left, right) => right.score - left.score);

    const bestStage = stageCandidates[0];
    if (!bestStage) {
      return null;
    }

    const thumbGraphics = Array.from(document.querySelectorAll("svg, img, canvas"));
    const thumbs = [];
    const seen = new Set();

    for (const node of thumbGraphics) {
      const rect = visibleRect(node);
      if (!rect) {
        continue;
      }

      if (rect.x > 220 || rect.x < 0 || rect.y < 60 || rect.width < 60 || rect.width > 220 || rect.height < 30 || rect.height > 160) {
        continue;
      }

      let current = node;
      let thumb = node;
      while (current && current !== document.body) {
        const currentRect = visibleRect(current);
        if (!currentRect) {
          current = current.parentElement;
          continue;
        }

        if (currentRect.x < 0 || currentRect.x > 220 || currentRect.width > 220 || currentRect.height > 180) {
          break;
        }

        thumb = current;
        current = current.parentElement;
      }

      const thumbRect = visibleRect(thumb);
      if (!thumbRect) {
        continue;
      }

      const bucket = `${Math.round(thumbRect.top / 8)}:${Math.round(thumbRect.height / 8)}`;
      if (seen.has(bucket)) {
        continue;
      }
      seen.add(bucket);

      const id = mark(thumb, "thumb");
      const labelMatch = (thumb.innerText || "").match(/\d+/);
      thumbs.push({
        id,
        label: labelMatch ? labelMatch[0] : "",
        top: thumbRect.top,
        left: thumbRect.left,
        width: thumbRect.width,
        height: thumbRect.height,
      });
    }

    const orderedThumbs = thumbs
      .sort((left, right) => left.top - right.top || left.left - right.left)
      .map((thumb, index) => ({
        ...thumb,
        label: thumb.label || String(index + 1),
        ordinal: index + 1,
      }));

    if (!orderedThumbs.length) {
      return null;
    }

    const stageId = mark(bestStage.element, "stage");
    const root =
      bestStage.element.closest("[class*='slide-container'], [class*='slide-canvas-boundary'], [class*='slide-scroll']") ||
      bestStage.element;
    const rootId = mark(root, "root");

    return {
      strategy: "stage",
      rootId,
      stageId,
      scrollId: null,
      pages: orderedThumbs,
      totalPagesHint: orderedThumbs.length,
      currentPageHint: null,
      counterText: null,
      watermarkCount: 0,
      locationHref: window.location.href,
    };
  }, MARK_ATTR);
}

export async function hideWatermarks(page, rootId) {
  return page.evaluate(
    ({ rootId, markAttr, hints }) => {
      const root = document.querySelector(`[${markAttr}="${rootId}"]`);
      if (!root) {
        return { candidates: 0, hidden: 0 };
      }

      const selectors = hints.join(",");
      const nodes = selectors ? Array.from(root.querySelectorAll(selectors)) : [];
      for (const node of nodes) {
        node.setAttribute("data-lark-capture-hidden", "1");
        node.style.setProperty("display", "none", "important");
        node.style.setProperty("visibility", "hidden", "important");
        node.style.setProperty("opacity", "0", "important");
      }

      return {
        candidates: nodes.length,
        hidden: nodes.length,
      };
    },
    { rootId, markAttr: MARK_ATTR, hints: WATERMARK_HINTS },
  );
}

export async function hideGlobalWatermarks(page) {
  return page.evaluate(() => {
    const STYLE_ID = "lark-capture-watermark-style";
    const MARK_ATTR = "data-lark-capture-global-hidden";
    const selectors = [
      ".ssrWaterMark",
      ".suite-clear",
      "[class*='suite-clear']",
      "[class$='_clear']",
      "[class*='watermark']",
      "[class*='WaterMark']",
      "[id*='watermark']",
    ];

    const ensureStyle = () => {
      if (document.getElementById(STYLE_ID)) {
        return;
      }

      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = [
        `[${MARK_ATTR}="1"] {`,
        "display: none !important;",
        "visibility: hidden !important;",
        "opacity: 0 !important;",
        "pointer-events: none !important;",
        "}",
        ".ssrWaterMark,",
        ".suite-clear,",
        "[class*='watermark'],",
        "[class*='WaterMark'],",
        "[class*='suite-clear'],",
        "[class$='_clear'] {",
        "display: none !important;",
        "visibility: hidden !important;",
        "opacity: 0 !important;",
        "pointer-events: none !important;",
        "}",
      ].join("\n");
      document.head.appendChild(style);
    };

    ensureStyle();
    const hidden = [];
    for (const node of Array.from(document.querySelectorAll(selectors.join(",")))) {
      const className =
        typeof node.className === "string" ? node.className : String(node.className?.baseVal || "");
      node.setAttribute(MARK_ATTR, "1");
      node.style.setProperty("display", "none", "important");
      node.style.setProperty("visibility", "hidden", "important");
      node.style.setProperty("opacity", "0", "important");
      node.style.setProperty("pointer-events", "none", "important");
      hidden.push(className || node.id || node.tagName);
    }

    return {
      hidden: hidden.length,
      nodes: hidden,
    };
  });
}

export async function scrollElementIntoCenter(page, scrollId, targetId) {
  return page.evaluate(
    ({ scrollId, targetId, markAttr }) => {
      const scrollContainer = document.querySelector(`[${markAttr}="${scrollId}"]`);
      const target = document.querySelector(`[${markAttr}="${targetId}"]`);
      if (!scrollContainer || !target) {
        return false;
      }

      const scrollRect = scrollContainer.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const delta =
        targetRect.top -
        scrollRect.top +
        scrollContainer.scrollTop -
        Math.max(0, (scrollContainer.clientHeight - targetRect.height) / 2);

      scrollContainer.scrollTo({
        top: Math.max(0, delta),
        behavior: "auto",
      });

      return true;
    },
    { scrollId, targetId, markAttr: MARK_ATTR },
  );
}

export async function scrollForward(page, scrollId, ratio = 0.82) {
  return page.evaluate(
    ({ scrollId, ratio, markAttr }) => {
      const scrollContainer = document.querySelector(`[${markAttr}="${scrollId}"]`);
      if (!scrollContainer) {
        return null;
      }

      const before = scrollContainer.scrollTop;
      scrollContainer.scrollBy({
        top: Math.max(200, scrollContainer.clientHeight * ratio),
        behavior: "auto",
      });

      return {
        before,
        after: scrollContainer.scrollTop,
        clientHeight: scrollContainer.clientHeight,
        scrollHeight: scrollContainer.scrollHeight,
      };
    },
    { scrollId, ratio, markAttr: MARK_ATTR },
  );
}

export async function getPageMetrics(page, targetId, scrollId) {
  return page.evaluate(
    ({ targetId, scrollId, markAttr }) => {
      const target = document.querySelector(`[${markAttr}="${targetId}"]`);
      const scrollContainer = scrollId
        ? document.querySelector(`[${markAttr}="${scrollId}"]`)
        : null;
      if (!target) {
        return null;
      }

      const rect = target.getBoundingClientRect();
      const scrollRect = scrollContainer
        ? scrollContainer.getBoundingClientRect()
        : {
            top: 0,
            bottom: window.innerHeight,
          };
      const overlapTop = Math.max(rect.top, scrollRect.top);
      const overlapBottom = Math.min(rect.bottom, scrollRect.bottom);
      const visibleHeight = Math.max(0, overlapBottom - overlapTop);
      const visibleRatio = rect.height > 0 ? visibleHeight / rect.height : 0;
      const text = (target.innerText || "").trim();
      const loading =
        /loading|加载中|rendering|预览中/i.test(text) ||
        target.querySelector("[class*='loading'], [class*='skeleton'], [aria-busy='true']") !== null;
      const hasRenderableContent =
        /^(CANVAS|SVG|IMG)$/i.test(target.tagName) ||
        target.querySelector("canvas, svg, img") !== null || text.length > 0;

      return {
        bbox: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        },
        visibleRatio,
        loading,
        hasRenderableContent,
      };
    },
    { targetId, scrollId, markAttr: MARK_ATTR },
  );
}

export async function clickMarkedElement(page, targetId) {
  return locatorForId(page, targetId).click();
}

export async function isolateTargetPage(page, scrollId, targetId) {
  return page.evaluate(
    ({ scrollId, targetId, markAttr }) => {
      const scrollContainer = document.querySelector(`[${markAttr}="${scrollId}"]`);
      if (!scrollContainer) {
        return 0;
      }

      const pages = Array.from(scrollContainer.querySelectorAll(`[${markAttr}^="page-"]`));
      let hidden = 0;
      for (const node of pages) {
        if (node.getAttribute(markAttr) === targetId) {
          continue;
        }

        node.setAttribute("data-lark-capture-prev-visibility", node.style.visibility || "");
        node.style.setProperty("visibility", "hidden", "important");
        hidden += 1;
      }

      return hidden;
    },
    { scrollId, targetId, markAttr: MARK_ATTR },
  );
}

export async function restoreIsolation(page, scrollId) {
  return page.evaluate(
    ({ scrollId, markAttr }) => {
      const scrollContainer = document.querySelector(`[${markAttr}="${scrollId}"]`);
      if (!scrollContainer) {
        return 0;
      }

      const nodes = Array.from(scrollContainer.querySelectorAll("[data-lark-capture-prev-visibility]"));
      for (const node of nodes) {
        const value = node.getAttribute("data-lark-capture-prev-visibility") ?? "";
        if (value) {
          node.style.setProperty("visibility", value);
        } else {
          node.style.removeProperty("visibility");
        }
        node.removeAttribute("data-lark-capture-prev-visibility");
      }

      return nodes.length;
    },
    { scrollId, markAttr: MARK_ATTR },
  );
}

export function ensureProbe(probe) {
  const validScrollProbe = probe?.strategy !== "stage" && probe?.scrollId && probe?.pages?.length;
  const validStageProbe = probe?.strategy === "stage" && probe?.stageId && probe?.pages?.length;
  if (!validScrollProbe && !validStageProbe) {
    throw captureError("VIEWER_NOT_FOUND", "Could not identify the main Lark viewer scroll container.");
  }

  return probe;
}

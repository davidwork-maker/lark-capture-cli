export const LOGIN_SELECTORS = [
  'input[type="password"]',
  '[data-testid*="login"]',
  '[class*="login"] button',
  'button:has-text("Log in")',
];

export const WATERMARK_HINTS = [
  "[class*='watermark']",
  "[id*='watermark']",
  "[data-testid*='watermark']",
  "[style*='watermark']",
];

export const PAGE_NODE_SELECTORS = [
  "[data-page-number]",
  "[data-page-index]",
  "[class*='page']",
  "[class*='slide']",
  "canvas",
  "svg",
  "img",
];

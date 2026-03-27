# Lark Capture CLI

Lark-first browser automation for exporting high-resolution slide images and PDFs from logged-in Lark viewers.

This public repository contains only the main program. Local browser profiles, captured files, debug artifacts, and private test links must stay out of version control.

Chinese version: [README.zh-CN.md](./README.zh-CN.md)

## Highlights

- Lark only
- Browser automation only
- High-DPR page capture for PPT and PDF viewers
- Strict mode handling:
  - `auto` may fall back to images
  - `pdf` must fail if PDF output cannot be produced
- Operator-friendly headed browser flow for login recovery and tail-page rendering issues

## Scope

- Supported surfaces:
  - Direct Lark file viewer links
  - Lark wiki wrapper pages that open a slide or document viewer
- Current export path:
  - Per-page image capture
  - Optional PDF composition from captured pages

## Install

```bash
npm install
```

## Usage

```bash
npx capture-lark "<LARK_URL>" \
  --mode auto \
  --out ./artifacts \
  --profile ./profile \
  --debug-dir ./artifacts/debug
```

## Modes

- `auto`: capture page images and try to build a PDF. If PDF composition fails, keep the images.
- `pdf`: capture page images and require PDF composition to succeed.
- `images`: capture page images only.

## Development

```bash
npm test
node ./src/cli.js --help
```

## Repository Layout

- `src/`: main program
- `test/`: lightweight unit tests
- `AGENTS.md`: AI-friendly repository guide for coding agents and copilots
- `README.zh-CN.md`: Chinese documentation

## Privacy Notes

- Do not commit real Lark URLs, browser profiles, screenshots, PDFs, or debug manifests.
- Keep local verification artifacts under ignored directories such as `profile/` and `run-*-artifacts/`.
- Replace examples with placeholders like `<LARK_URL>`.

## Direction

The codebase is intentionally Lark-first today, with public-facing docs and structure prepared for a future plugin-oriented capture architecture.

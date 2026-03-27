# Copilot Instructions

This repository is a Lark-first capture CLI.

Follow these rules when suggesting code:

- Keep scope limited to Lark unless the user explicitly expands it.
- Do not add real Lark URLs, login data, browser profiles, screenshots, PDFs, or debug artifacts to the repository.
- Prefer stability-first fixes, then improve speed.
- Keep the CLI mode contract unchanged:
  - `auto` may end with images
  - `pdf` must fail if PDF output cannot be produced
- Prefer focused root-cause fixes over broad rewrites.
- Use placeholder examples such as `<LARK_URL>` in docs and tests.

See `AGENTS.md` for the fuller bilingual working guide.

import test from "node:test";
import assert from "node:assert/strict";

import { parseArgs } from "../src/config.js";

test("parseArgs builds default config", () => {
  const config = parseArgs(["https://example.com/doc"]);
  assert.equal(config.url, "https://example.com/doc");
  assert.equal(config.mode, "auto");
  assert.equal(config.dpr, 2);
  assert.equal(config.viewport.width, 1600);
});

test("parseArgs rejects invalid mode", () => {
  assert.throws(() => parseArgs(["https://example.com/doc", "--mode", "zip"]));
});

import test from "node:test";
import assert from "node:assert/strict";

import { PNG } from "pngjs";

import { averageHashFromBuffer, blanknessFromBuffer, hashDistance } from "../src/capture/hash.js";

function createSolidPng(color) {
  const png = new PNG({ width: 4, height: 4 });
  for (let index = 0; index < png.data.length; index += 4) {
    png.data[index] = color;
    png.data[index + 1] = color;
    png.data[index + 2] = color;
    png.data[index + 3] = 255;
  }
  return PNG.sync.write(png);
}

test("hashDistance is zero for equal hashes", () => {
  const buffer = createSolidPng(200);
  const hash = averageHashFromBuffer(buffer, 4);
  assert.equal(hashDistance(hash, hash), 0);
});

test("blanknessFromBuffer reports low variance for a solid image", () => {
  const buffer = createSolidPng(255);
  const blankness = blanknessFromBuffer(buffer);
  assert.equal(blankness.variance, 0);
});

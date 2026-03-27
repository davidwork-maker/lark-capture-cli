import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import { PNG } from "pngjs";

import { composePdf } from "../src/pdf.js";

function makeImage(width, height, color) {
  const png = new PNG({ width, height });
  for (let index = 0; index < png.data.length; index += 4) {
    png.data[index] = color;
    png.data[index + 1] = color;
    png.data[index + 2] = color;
    png.data[index + 3] = 255;
  }
  return PNG.sync.write(png);
}

test("composePdf writes a PDF from PNG inputs", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lark-download-test-"));
  const firstImagePath = path.join(root, "a.png");
  const secondImagePath = path.join(root, "b.png");
  const pdfPath = path.join(root, "out.pdf");

  await fs.writeFile(firstImagePath, makeImage(10, 10, 30));
  await fs.writeFile(secondImagePath, makeImage(20, 10, 200));
  await composePdf([firstImagePath, secondImagePath], pdfPath);

  const pdf = await fs.readFile(pdfPath);
  assert.equal(pdf.slice(0, 4).toString(), "%PDF");
});

import fs from "node:fs/promises";

import { PDFDocument } from "pdf-lib";
import { PNG } from "pngjs";

async function getPngSize(filePath) {
  const buffer = await fs.readFile(filePath);
  const png = PNG.sync.read(buffer);
  return {
    buffer,
    width: png.width,
    height: png.height,
  };
}

export async function composePdf(imagePaths, outputPath) {
  const pdf = await PDFDocument.create();

  for (const imagePath of imagePaths) {
    const { buffer, width, height } = await getPngSize(imagePath);
    const page = pdf.addPage([width, height]);
    const image = await pdf.embedPng(buffer);
    page.drawImage(image, {
      x: 0,
      y: 0,
      width,
      height,
    });
  }

  const bytes = await pdf.save();
  await fs.writeFile(outputPath, bytes);
}

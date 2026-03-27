import { PNG } from "pngjs";

export function decodePng(buffer) {
  return PNG.sync.read(buffer);
}

export function averageHashFromBuffer(buffer, size = 16) {
  const png = decodePng(buffer);
  const resized = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sourceX = Math.floor((x / size) * png.width);
      const sourceY = Math.floor((y / size) * png.height);
      const index = (sourceY * png.width + sourceX) * 4;
      const r = png.data[index];
      const g = png.data[index + 1];
      const b = png.data[index + 2];
      const luminance = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      resized.push(luminance);
    }
  }

  const average = resized.reduce((sum, value) => sum + value, 0) / resized.length;
  return resized.map((value) => (value >= average ? "1" : "0")).join("");
}

export function blanknessFromBuffer(buffer) {
  const png = decodePng(buffer);
  let sum = 0;
  let variance = 0;
  const values = [];
  for (let index = 0; index < png.data.length; index += 4) {
    const r = png.data[index];
    const g = png.data[index + 1];
    const b = png.data[index + 2];
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    values.push(luminance);
    sum += luminance;
  }

  const average = sum / values.length;
  for (const value of values) {
    const delta = value - average;
    variance += delta * delta;
  }

  return {
    average,
    variance: variance / values.length,
  };
}

export function hashDistance(left, right) {
  const length = Math.min(left.length, right.length);
  let distance = 0;
  for (let index = 0; index < length; index += 1) {
    if (left[index] !== right[index]) {
      distance += 1;
    }
  }
  distance += Math.abs(left.length - right.length);
  return distance;
}

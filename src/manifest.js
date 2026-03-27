import fs from "node:fs/promises";
import path from "node:path";

export async function writeManifest(debugDir, manifest) {
  const filePath = path.join(debugDir, "manifest.json");
  await fs.writeFile(filePath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

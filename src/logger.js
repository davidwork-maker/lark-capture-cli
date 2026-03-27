import fs from "node:fs/promises";
import path from "node:path";

export class Logger {
  constructor(debugDir) {
    this.debugDir = debugDir;
    this.eventsPath = path.join(debugDir, "events.jsonl");
  }

  async init() {
    await fs.mkdir(this.debugDir, { recursive: true });
    await fs.writeFile(this.eventsPath, "", "utf8");
  }

  async event(type, payload = {}) {
    const record = {
      timestamp: new Date().toISOString(),
      type,
      ...payload,
    };
    await fs.appendFile(this.eventsPath, `${JSON.stringify(record)}\n`, "utf8");
  }

  info(message, payload = {}) {
    const suffix = Object.keys(payload).length ? ` ${JSON.stringify(payload)}` : "";
    console.log(`[info] ${message}${suffix}`);
  }

  warn(message, payload = {}) {
    const suffix = Object.keys(payload).length ? ` ${JSON.stringify(payload)}` : "";
    console.warn(`[warn] ${message}${suffix}`);
  }

  error(message, payload = {}) {
    const suffix = Object.keys(payload).length ? ` ${JSON.stringify(payload)}` : "";
    console.error(`[error] ${message}${suffix}`);
  }
}

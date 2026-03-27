import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

function createPrompt() {
  return readline.createInterface({ input, output });
}

export async function waitForEnter(message) {
  if (!process.stdin.isTTY) {
    return;
  }

  const rl = createPrompt();
  try {
    await rl.question(`${message}\nPress Enter to continue... `);
  } finally {
    rl.close();
  }
}

export async function askTailAction(message) {
  if (!process.stdin.isTTY) {
    return "fail";
  }

  const rl = createPrompt();
  try {
    const answer = await rl.question(`${message}\nChoose [retry/done/fail]: `);
    const normalized = answer.trim().toLowerCase();
    if (normalized === "retry" || normalized === "done" || normalized === "fail") {
      return normalized;
    }
    return "retry";
  } finally {
    rl.close();
  }
}

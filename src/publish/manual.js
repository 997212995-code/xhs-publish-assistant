import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

export async function waitForEnter(message) {
  const rl = readline.createInterface({ input, output });
  try {
    await rl.question(`${message}\n按 Enter 继续...`);
  } finally {
    rl.close();
  }
}

export async function askForConfirmation(message) {
  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question(`${message}\n输入 yes 后继续发布：`);
    return answer.trim().toLowerCase() === "yes";
  } finally {
    rl.close();
  }
}

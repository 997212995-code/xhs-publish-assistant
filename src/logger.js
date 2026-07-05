import fs from "node:fs";
import path from "node:path";

export function createRunLogger(debugDir, noteId) {
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-note-${noteId}`;
  const runDir = path.join(debugDir, runId);
  fs.mkdirSync(runDir, { recursive: true });
  const logPath = path.join(runDir, "publish.log");

  function write(level, message, data) {
    const line = JSON.stringify({
      time: new Date().toISOString(),
      level,
      message,
      ...(data ? { data } : {})
    });
    fs.appendFileSync(logPath, `${line}\n`);
    console.log(`[${level}] ${message}`);
    if (data) console.log(JSON.stringify(data, null, 2));
  }

  return {
    runDir,
    logPath,
    info: (message, data) => write("info", message, data),
    warn: (message, data) => write("warn", message, data),
    error: (message, data) => write("error", message, data)
  };
}

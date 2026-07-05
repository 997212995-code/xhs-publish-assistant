import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const rootDir = process.cwd();
loadDotEnv(path.resolve(rootDir, ".env"));

export function resolveFromRoot(value) {
  if (!value) return value;
  return path.isAbsolute(value) ? value : path.resolve(rootDir, value);
}

export function getConfig() {
  return {
    databasePath: resolveFromRoot(process.env.DATABASE_PATH || "./data/app.sqlite"),
    port: Number(process.env.PUBLISH_SERVICE_PORT || 3030),
    xhs: {
      slowMoMs: Number(process.env.XHS_SLOW_MO_MS || 150),
      creatorUrl: process.env.XHS_CREATOR_URL || "https://creator.xiaohongshu.com/",
      publishUrl: process.env.XHS_PUBLISH_URL || "https://creator.xiaohongshu.com/publish/publish",
      browserProfileDir: resolveFromRoot(process.env.XHS_BROWSER_PROFILE_DIR || "./work/xhs-browser-profile"),
      debugDir: resolveFromRoot(process.env.XHS_DEBUG_DIR || "./work/xhs-publish-debug"),
      selectorsPath: resolveFromRoot(process.env.XHS_SELECTORS_PATH || "./selectors.local.json")
    }
  };
}

export function loadSelectors(selectorsPath) {
  if (!fs.existsSync(selectorsPath)) {
    throw new Error(
      `Selectors file not found: ${selectorsPath}. Copy selectors.example.json to selectors.local.json and fill selectors after inspecting debug screenshots.`
    );
  }

  return JSON.parse(fs.readFileSync(selectorsPath, "utf8"));
}

function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex < 0) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/g, "");

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

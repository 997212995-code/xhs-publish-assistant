import path from "node:path";
import { getConfig, loadSelectors } from "../config.js";
import { NotesRepository } from "../db.js";
import { createRunLogger } from "../logger.js";
import { XhsPublisher } from "./xhsPublisher.js";

export async function publishNote(noteId) {
  const config = getConfig();
  const logger = createRunLogger(config.xhs.debugDir, noteId);
  const repository = new NotesRepository(config.databasePath);
  let failureScreenshotPath = null;

  try {
    logger.info("Publish job started", { noteId, databasePath: config.databasePath });
    const selectors = loadSelectors(config.xhs.selectorsPath);
    const note = repository.getNoteById(noteId);
    logger.info("Note loaded", {
      id: note.id,
      noteType: note.noteType,
      materialCount: note.materialPaths.length,
      topicTags: note.topicTags
    });

    const publisher = new XhsPublisher({
      xhsConfig: config.xhs,
      selectors,
      logger
    });

    await publisher.publish(note);
    repository.markPublished(noteId);
    logger.info("Publish job completed");

    return {
      ok: true,
      noteId,
      status: "published",
      debugDir: logger.runDir,
      logPath: logger.logPath
    };
  } catch (error) {
    failureScreenshotPath = await findLatestScreenshot(logger.runDir);
    try {
      repository.markFailed(noteId, error.stack || error.message, failureScreenshotPath);
    } catch (updateError) {
      logger.warn("Could not update failed publish status", { message: updateError.message });
    }
    logger.error("Publish job failed", {
      message: error.message,
      failureScreenshotPath
    });

    return {
      ok: false,
      noteId,
      status: "failed",
      error: error.message,
      debugDir: logger.runDir,
      logPath: logger.logPath,
      failureScreenshotPath
    };
  } finally {
    repository.close();
  }
}

async function findLatestScreenshot(runDir) {
  try {
    const fs = await import("node:fs/promises");
    const files = await fs.readdir(runDir);
    const screenshots = await Promise.all(
      files
        .filter((file) => file.endsWith(".png"))
        .map(async (file) => {
          const filePath = path.join(runDir, file);
          const stat = await fs.stat(filePath);
          return { filePath, mtimeMs: stat.mtimeMs };
        })
    );
    screenshots.sort((left, right) => right.mtimeMs - left.mtimeMs);
    return screenshots[0]?.filePath || null;
  } catch {
    return null;
  }
}

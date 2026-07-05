import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export class NotesRepository {
  constructor(databasePath) {
    this.databasePath = databasePath;
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    this.db = new Database(databasePath);
  }

  getNoteById(noteId) {
    const note = this.db
      .prepare(
        `
        SELECT
          id,
          note_type,
          title,
          body,
          topic_tags,
          material_paths
        FROM notes
        WHERE id = ?
        `
      )
      .get(noteId);

    if (!note) {
      throw new Error(`Note not found: ${noteId}`);
    }

    return normalizeNote(note);
  }

  markPublished(noteId) {
    this.db
      .prepare(
        `
        UPDATE notes
        SET publish_status = 'published',
            publish_error = NULL,
            publish_screenshot_path = NULL,
            published_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        `
      )
      .run(noteId);
  }

  markFailed(noteId, errorMessage, screenshotPath) {
    this.db
      .prepare(
        `
        UPDATE notes
        SET publish_status = 'failed',
            publish_error = ?,
            publish_screenshot_path = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        `
      )
      .run(errorMessage, screenshotPath, noteId);
  }

  close() {
    this.db.close();
  }
}

function normalizeNote(note) {
  const materialPaths = parseJsonOrDelimited(note.material_paths).map((item) =>
    path.resolve(String(item))
  );
  const topicTags = parseJsonOrDelimited(note.topic_tags).map((tag) =>
    String(tag).replace(/^#/, "").trim()
  );

  return {
    id: note.id,
    noteType: normalizeNoteType(note.note_type),
    title: note.title || "",
    body: note.body || "",
    topicTags: topicTags.filter(Boolean),
    materialPaths
  };
}

function normalizeNoteType(value) {
  const text = String(value || "").trim().toLowerCase();
  if (["image", "images", "photo", "picture", "图文"].includes(text)) return "image";
  if (["video", "视频"].includes(text)) return "video";
  return text;
}

function parseJsonOrDelimited(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;

  const text = String(value).trim();
  if (!text) return [];

  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return text
      .split(/[\n,，]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
}

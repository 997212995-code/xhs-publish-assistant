import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { getConfig } from "./config.js";

const imagePath = process.argv[2];
const title = process.argv[3];
const body = process.argv[4].replaceAll("\\n", "\n");
const tags = process.argv.slice(5);

if (!imagePath || !title || !body) {
  console.error("用法：node src/createNote.js 图片路径 标题 正文 话题1 话题2 ...");
  process.exit(1);
}

if (!fs.existsSync(imagePath)) {
  console.error(`图片不存在：${imagePath}`);
  process.exit(1);
}

const config = getConfig();
fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });

const db = new Database(config.databasePath);

db.exec(`
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    topic_tags TEXT NOT NULL,
    material_paths TEXT NOT NULL,
    publish_status TEXT NOT NULL DEFAULT 'draft',
    publish_error TEXT,
    publish_screenshot_path TEXT,
    published_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`);

const result = db
  .prepare(
    `
    INSERT INTO notes (
      note_type,
      title,
      body,
      topic_tags,
      material_paths,
      publish_status
    )
    VALUES (?, ?, ?, ?, ?, 'draft')
    `
  )
  .run(
    "image",
    title,
    body,
    JSON.stringify(tags),
    JSON.stringify([imagePath])
  );

db.close();

console.log(`已创建笔记，note_id=${result.lastInsertRowid}`);

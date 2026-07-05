import { publishNote } from "./publish/service.js";

const noteId = readArg("--note-id") || readArg("--note_id") || process.argv[2];

if (!noteId) {
  console.error("Usage: npm run publish -- --note-id <note_id>");
  process.exit(1);
}

const result = await publishNote(noteId);
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);

function readArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

import http from "node:http";
import { getConfig } from "./config.js";
import { publishNote } from "./publish/service.js";

const config = getConfig();

const server = http.createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    return sendJson(response, 200, { ok: true });
  }

  if (request.method === "POST" && request.url === "/publish") {
    try {
      const body = await readJson(request);
      const noteId = body.note_id || body.noteId;
      if (!noteId) return sendJson(response, 400, { ok: false, error: "note_id is required" });

      const result = await publishNote(noteId);
      return sendJson(response, result.ok ? 200 : 500, result);
    } catch (error) {
      return sendJson(response, 500, { ok: false, error: error.message });
    }
  }

  return sendJson(response, 404, { ok: false, error: "Not found" });
});

server.listen(config.port, () => {
  console.log(`Publish service listening on http://127.0.0.1:${config.port}`);
  console.log(`POST /publish with JSON: {"note_id":"..."}`);
});

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload, null, 2));
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

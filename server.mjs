import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";

import { LobbyService } from "./src/lobby-service.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const portArg = process.argv.find((arg) => /^\d+$/.test(arg));
const port = Number(portArg ?? process.env.PORT ?? 8123);
const shouldOpenBrowser = process.argv.includes("--open");
const tableCount = Number(process.env.TABLE_COUNT ?? 8);
const host = process.env.HOST ?? "0.0.0.0";

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

const lobby = new LobbyService({ tableCount });

function getFilePath(requestUrl) {
  const safeUrl = decodeURIComponent((requestUrl ?? "/").split("?")[0]);
  const relativePath = safeUrl === "/" ? "index.html" : safeUrl.replace(/^\/+/, "");
  const resolvedPath = path.resolve(__dirname, relativePath);

  if (!resolvedPath.startsWith(__dirname)) {
    return null;
  }

  return resolvedPath;
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let buffer = "";

    request.on("data", (chunk) => {
      buffer += chunk;

      if (buffer.length > 50_000) {
        reject(new Error("请求体过大。"));
        request.destroy();
      }
    });

    request.on("end", () => {
      if (!buffer) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(buffer));
      } catch {
        reject(new Error("请求体不是合法 JSON。"));
      }
    });

    request.on("error", reject);
  });
}

function handleBootstrap(response, url) {
  const requestedSessionId = url.searchParams.get("sessionId");
  const nickname = url.searchParams.get("nickname") ?? "";
  const session = lobby.ensureSession(requestedSessionId, nickname);

  sendJson(response, 200, {
    ok: true,
    sessionId: session.id,
    snapshot: lobby.getSnapshot(session.id),
  });
}

function handleEvents(request, response, url) {
  const sessionId = lobby.createSessionId(url.searchParams.get("sessionId"));
  const session = lobby.ensureSession(sessionId);

  response.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
  });

  response.write(`event: hello\ndata: ${JSON.stringify({ ok: true, sessionId: session.id })}\n\n`);

  const listener = (snapshot) => {
    response.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
  };

  lobby.subscribe(session.id, listener);

  const keepAliveTimer = setInterval(() => {
    response.write(": keep-alive\n\n");
  }, 20_000);

  request.on("close", () => {
    clearInterval(keepAliveTimer);
    lobby.unsubscribe(session.id, listener);
  });
}

async function handleAction(request, response) {
  try {
    const body = await readJsonBody(request);
    const session = lobby.ensureSession(body.sessionId, body.nickname ?? "");

    switch (body.action) {
      case "heartbeat":
        lobby.touchSession(session.id);
        break;
      case "set-nickname":
        lobby.setNickname(session.id, body.nickname);
        break;
      case "join-table":
        lobby.joinTable(session.id, Number(body.tableId), body.seat);
        break;
      case "leave-table":
        lobby.leaveTable(session.id);
        break;
      case "toggle-ready":
        lobby.toggleReady(session.id);
        break;
      case "move":
        lobby.move(session.id, {
          pieceId: body.pieceId,
          targetRow: Number(body.targetRow),
          targetCol: Number(body.targetCol),
        });
        break;
      default:
        throw new Error("未知操作。");
    }

    sendJson(response, 200, {
      ok: true,
      sessionId: session.id,
      snapshot: lobby.getSnapshot(session.id),
    });
  } catch (error) {
    sendJson(response, 400, {
      ok: false,
      error: error.message,
    });
  }
}

function handleStatic(request, response) {
  const filePath = getFilePath(request.url);

  if (!filePath) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      "Content-Type": mimeTypes[extension] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(data);
  });
}

const server = http.createServer(async (request, response) => {
  const baseUrl = `http://${request.headers.host ?? `127.0.0.1:${port}`}`;
  const url = new URL(request.url ?? "/", baseUrl);

  if (request.method === "GET" && url.pathname === "/api/bootstrap") {
    handleBootstrap(response, url);
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/events") {
    handleEvents(request, response, url);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/action") {
    await handleAction(request, response);
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, { ok: true });
    return;
  }

  handleStatic(request, response);
});

server.listen(port, host, () => {
  const localUrl = `http://127.0.0.1:${port}/`;

  console.log(`在线大厅已启动：${localUrl}`);
  console.log(`桌子数量：${tableCount}`);
  console.log("关闭方式：在这个窗口里按 Ctrl + C");

  if (shouldOpenBrowser && process.platform === "win32") {
    exec(`start "" "${localUrl}"`);
  }
});

setInterval(() => {
  lobby.pruneStaleSessions();
}, 30_000).unref();

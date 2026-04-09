import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const portArg = process.argv.find((arg) => /^\d+$/.test(arg));
const port = Number(portArg ?? 8123);
const shouldOpenBrowser = process.argv.includes("--open");

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function getFilePath(requestUrl) {
  const safeUrl = decodeURIComponent((requestUrl ?? "/").split("?")[0]);
  const relativePath = safeUrl === "/" ? "index.html" : safeUrl.replace(/^\/+/, "");
  const resolvedPath = path.resolve(__dirname, relativePath);

  if (!resolvedPath.startsWith(__dirname)) {
    return null;
  }

  return resolvedPath;
}

const server = http.createServer((request, response) => {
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
});

server.listen(port, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${port}/index.html`;

  console.log(`本地服务器已启动：${url}`);
  console.log("关闭方式：在这个窗口里按 Ctrl + C");

  if (shouldOpenBrowser && process.platform === "win32") {
    exec(`start "" "${url}"`);
  }
});

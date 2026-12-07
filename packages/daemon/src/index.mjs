import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGroupSchema, registerSchema, stopSchema, updateGroupSchema } from "@devin/contracts";
import { createRegistry, RequestError } from "./registry.mjs";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".json": "application/json",
};
const defaultDist =
  process.env.DEVIN_DIST_DIR ??
  fileURLToPath(new URL("../../../apps/dashboard/dist/", import.meta.url));

function json(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readJson(request, schema) {
  if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json")
    throw new RequestError("JSON 요청이 필요해.", 415);
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 64 * 1024) throw new RequestError("요청 크기가 너무 커.", 413);
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError("JSON 형식을 확인해 줘.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new RequestError("요청 형식을 확인해 줘.");
  const parsed = schema.safeParse(data);
  if (!parsed.success)
    throw new RequestError(
      `요청 값을 확인해 줘. ${parsed.error.issues
        .map((issue) => issue.path.join("."))
        .filter(Boolean)
        .join(", ")}`,
    );
  return parsed.data;
}

async function staticFile(request, response, distDir, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD")
    throw new RequestError("지원하지 않는 요청이야.", 405);
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new RequestError("잘못된 주소야.");
  }
  const dist = resolve(distDir);
  const target = resolve(dist, `.${decoded === "/" ? "/index.html" : decoded}`);
  if (!target.startsWith(dist + sep)) throw new RequestError("파일을 찾을 수 없어.", 404);
  const file = await stat(target).catch(() => null);
  if (!file?.isFile()) throw new RequestError("파일을 찾을 수 없어.", 404);
  response.writeHead(200, {
    "Content-Type": types[extname(target)] ?? "application/octet-stream",
    "Content-Length": file.size,
  });
  if (request.method === "HEAD") return response.end();
  const stream = createReadStream(target);
  stream.on("error", () => response.destroy());
  stream.pipe(response);
}

export function createDevinServer(registry, distDir = defaultDist) {
  return createServer(async (request, response) => {
    try {
      const port = request.socket.localPort;
      const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);
      if (!hosts.has(request.headers.host)) throw new RequestError("로컬 주소에서 열어 줘.", 403);
      const origin = request.headers.origin;
      if (origin !== undefined && origin !== `http://${request.headers.host}`)
        throw new RequestError("요청 출처가 일치하지 않아.", 403);
      const { pathname } = new URL(request.url, `http://${request.headers.host}`);
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Referrer-Policy", "no-referrer");
      response.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
      response.setHeader("X-Frame-Options", "DENY");
      if (!pathname.startsWith("/api/"))
        return await staticFile(request, response, distDir, pathname);
      if (request.method === "GET" && pathname === "/api/health")
        return json(response, 200, { app: "devin", version: 1 });
      if (request.method === "GET" && pathname === "/api/state")
        return json(response, 200, await registry.state());
      const open = /^\/api\/open\/([a-zA-Z0-9-]+)$/.exec(pathname);
      if (request.method === "GET" && open) {
        response.setHeader("Cache-Control", "no-store");
        try {
          const url = await registry.openTarget(open[1]);
          response.writeHead(302, { Location: url });
          response.end();
        } catch (error) {
          if (!(error instanceof RequestError)) throw error;
          response.writeHead(error.status, { "Content-Type": "text/plain; charset=utf-8" });
          response.end(error.message);
        }
        return;
      }
      if (request.method === "POST" && pathname === "/api/register")
        return json(
          response,
          200,
          await registry.register(await readJson(request, registerSchema)),
        );
      if (request.method === "POST" && pathname === "/api/groups")
        return json(
          response,
          201,
          await registry.group(null, await readJson(request, createGroupSchema)),
        );
      const group = /^\/api\/groups\/([A-Za-z0-9-]+)$/.exec(pathname);
      if (request.method === "PATCH" && group)
        return json(
          response,
          200,
          await registry.group(group[1], await readJson(request, updateGroupSchema)),
        );
      if (request.method === "POST" && pathname === "/api/stop")
        return json(response, 200, await registry.stop(await readJson(request, stopSchema)));
      throw new RequestError("요청을 찾을 수 없어.", 404);
    } catch (error) {
      if (!error.status) console.error("[Devin]", error);
      if (!response.headersSent)
        json(response, error.status ?? 500, {
          error: error.status ? error.message : "로컬 서버 정보를 처리하지 못했어.",
        });
    }
  });
}

async function main() {
  const port = Number(process.env.DEVIN_PORT ?? 4780);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("DEVIN_PORT는 1~65535 사이 숫자여야 해.");
  const base = join(homedir(), "Library", "Application Support", "Devin");
  const directory = process.env.DEVIN_DATA_DIR ?? (port === 4780 ? base : join(base, String(port)));
  const registry = await createRegistry(directory);
  const server = createDevinServer(registry);
  server.on("error", (error) => {
    console.error(
      error.code === "EADDRINUSE" ? `Devin 포트 ${port}가 이미 사용 중이야.` : error.message,
    );
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => console.log(`Devin http://127.0.0.1:${port}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
const runtimes =
  /^(?:node(?:js)?|bun|deno|python(?:w|\d+(?:\.\d+)*)?|ruby|php(?:-fpm)?|java|dotnet|go|cargo|uvicorn|uv|flask|gunicorn|puma|vite|next-server|redis-server|valkey-server|postgres|mongod)$/i;
const infrastructure = /^(?:redis-server|valkey-server|postgres|mongod)$/i;

async function output(binary, args, emptyOnNoMatches = false) {
  try {
    const result = await execute(binary, args, {
      encoding: "utf8",
      timeout: 5000,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, LC_ALL: "C" },
    });
    return result.stdout;
  } catch (error) {
    if (emptyOnNoMatches && error.code === 1 && !error.stderr?.trim()) return error.stdout ?? "";
    throw new Error("로컬 프로세스를 조회하지 못했어. Devin의 프로세스 조회 권한을 확인해 줘.", {
      cause: error,
    });
  }
}

// lsof reports an IPv4 and IPv6 row for dual-stack listeners.
export function parseSockets(raw) {
  const sockets = new Map();
  let pid = 0;
  for (const line of raw.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    if (!pid || !line.startsWith("n")) continue;
    const match = /^(\*|localhost|127\.[\d.]+|\[::1\]|\[::\]|0\.0\.0\.0):(\d+)$/.exec(
      line.slice(1),
    );
    if (!match) continue;
    const port = Number(match[2]);
    const key = `${pid}:${port}`;
    const ipv6 = match[1].startsWith("[");
    // A wildcard/IPv4 endpoint is reachable at localhost. Preserve IPv6-only bindings.
    const host = ipv6 ? "[::1]" : match[1].startsWith("127.") ? match[1] : "localhost";
    if (!sockets.has(key) || !ipv6) sockets.set(key, { pid, port, host });
  }
  return [...sockets.values()];
}

export function parseProcesses(raw) {
  const processes = new Map();
  for (const line of raw.split("\n")) {
    const match =
      /^\s*(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+\d\d:\d\d:\d\d\s+\d{4})\s+(.+?)\s*$/.exec(line);
    if (match)
      processes.set(Number(match[1]), {
        uid: Number(match[2]),
        started: match[3].replace(/\s+/g, " "),
        executable: match[4],
      });
  }
  return processes;
}

function parseDirectories(raw) {
  const directories = new Map();
  let pid = 0;
  for (const line of raw.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    if (pid && line.startsWith("n")) directories.set(pid, line.slice(1));
  }
  return directories;
}

export function isDevProcess(executable, cwd, registered = false) {
  if (
    !cwd ||
    !isAbsolute(cwd) ||
    cwd === "/" ||
    /^\/(System|Applications|Library)(\/|$)/.test(cwd) ||
    /\/Library\/(Application Support|Containers|Group Containers)\//.test(cwd)
  )
    return false;
  if (/\.app\/Contents\//.test(executable) && !runtimes.test(basename(executable))) return false;
  if (
    registered &&
    !executable.includes(".app/Contents/") &&
    !/^\/(System|usr\/sbin|sbin)\//.test(executable)
  )
    return true;
  return (
    runtimes.test(basename(executable)) ||
    (cwd !== homedir() && executable.startsWith(`${cwd}/`)) ||
    /\/go-build[^/]*\//.test(executable)
  );
}

function projectName(cwd) {
  let dir = cwd;
  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return basename(dir);
    dir = dirname(dir);
  }
  return basename(cwd);
}

export async function discover({ registeredStarts = new Set(), registeringPid } = {}) {
  const uid = process.getuid();
  const raw = await output(
    "/usr/sbin/lsof",
    ["-nP", "-a", "-u", String(uid), "-iTCP", "-sTCP:LISTEN", "-Fpn"],
    true,
  );
  const sockets = parseSockets(raw).filter((socket) => socket.pid !== process.pid);
  if (!sockets.length) return [];
  const ids = [...new Set(sockets.map((socket) => socket.pid))].join(",");
  const [processRaw, cwdRaw] = await Promise.all([
    output("/bin/ps", ["-p", ids, "-o", "pid=,uid=,lstart=,comm="], true),
    output("/usr/sbin/lsof", ["-nP", "-a", "-p", ids, "-d", "cwd", "-Fpn"], true),
  ]);
  const processes = parseProcesses(processRaw);
  const directories = parseDirectories(cwdRaw);
  const rows = [];
  for (const { pid, port, host } of sockets) {
    const proc = processes.get(pid);
    const cwd = directories.get(pid);
    if (!proc || proc.uid !== uid) continue;
    const registered = pid === registeringPid || registeredStarts.has(`${pid}:${proc.started}`);
    if (!isDevProcess(proc.executable, cwd, registered)) continue;
    const name = basename(proc.executable);
    const id = createHash("sha256")
      .update(JSON.stringify([pid, proc.started, port, proc.executable]))
      .digest("hex")
      .slice(0, 24);
    rows.push({
      id,
      pid,
      port,
      cwd,
      name,
      project: projectName(cwd),
      startedAt: proc.started,
      url: `http://${host}:${port}`,
      web: !infrastructure.test(name),
    });
  }
  return rows;
}

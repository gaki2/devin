#!/usr/bin/env node
import { execFile, spawn } from "node:child_process";
import { readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { registerSchema, registrationResultSchema, stateSchema } from "@devin/contracts";

const exec = promisify(execFile);
const help = `Devin · 로컬 서버 관리

devin list [--json]                         서버와 작업 그룹을 JSON으로 조회
devin run [옵션] -- <서버 명령>               서버를 실행하고 현재 Codex 채팅에 연결
devin register --pid PID --port PORT [옵션]  이미 실행 중인 서버에 이름과 그룹 등록

  --project 이름   프로젝트 이름 (기본값은 Git 저장소 또는 폴더 이름)
  --name 이름      서버 역할 (예: 웹, API)
  --group 이름     작업 그룹에 추가
  --port 번호      명령이 여러 포트를 열 때 사용할 리스너 선택
  --url 주소       브라우저에서 열 실제 주소 (HTTPS, 도메인, 경로 포함)
  --service        웹 화면 없는 서비스로 표시
  --chat 이름      연결한 Codex 채팅의 표시 이름
  --chat-url 링크  register에 사용할 원래 채팅 링크 (codex://threads/<채팅 ID>)

예: devin run --project "샘플 편집기" --name "웹" --group "문서 저장" -- npm run dev
예: devin register --pid 1234 --port 3001 --name "웹" --group "문서 저장" --chat-url "codex://threads/<채팅 ID>"

run은 CODEX_THREAD_ID에서 실행한 채팅을 읽어. register는 원래 채팅 링크를 알고 있을 때만 연결해.`;

function chatIdFromUrl(url) {
  const prefix = "codex://threads/";
  const id = url.slice(prefix.length);
  if (!url.startsWith(prefix) || !registerSchema.shape.threadId.safeParse(id).success)
    throw new Error("--chat-url에는 codex://threads/<채팅 ID> 형식의 원래 채팅 링크를 입력해줘.");
  return id;
}

export function parseCommand(argv) {
  const [action, ...rest] = argv;
  if (!action || action === "--help" || action === "-h") return { action: "help" };
  if (
    ["run", "register", "list"].includes(action) &&
    rest.length === 1 &&
    ["--help", "-h"].includes(rest[0])
  )
    return { action: "help" };
  if (action === "list") {
    parseArgs({ args: rest, options: { json: { type: "boolean" } } });
    return { action };
  }
  if (!["run", "register"].includes(action)) throw new Error("list, run 또는 register를 사용해줘.");
  const sep = rest.indexOf("--");
  const command = sep === -1 ? [] : rest.slice(sep + 1);
  const { values } = parseArgs({
    args: sep === -1 ? rest : rest.slice(0, sep),
    options: {
      project: { type: "string" },
      name: { type: "string" },
      group: { type: "string" },
      port: { type: "string" },
      pid: { type: "string" },
      url: { type: "string" },
      chat: { type: "string" },
      "chat-url": { type: "string" },
      service: { type: "boolean", default: false },
    },
  });
  if (action === "run" && !command.length) throw new Error("-- 뒤에 실행할 서버 명령을 입력해줘.");
  if (action === "register" && (!values.port || !values.pid || command.length)) {
    throw new Error("register에는 실제 리스너 --pid와 --port가 필요해.");
  }
  if (action === "run" && values.pid) throw new Error("--pid는 register에서만 사용해.");
  if (
    values.port &&
    (!/^\d+$/.test(values.port) || Number(values.port) < 1 || Number(values.port) > 65535)
  )
    throw new Error("올바른 포트 번호가 필요해.");
  if (
    values.pid &&
    (!/^\d+$/.test(values.pid) ||
      !Number.isSafeInteger(Number(values.pid)) ||
      Number(values.pid) < 2)
  )
    throw new Error("올바른 PID가 필요해.");
  if (values.url && !["http:", "https:"].includes(new URL(values.url).protocol))
    throw new Error("--url은 HTTP 또는 HTTPS 주소여야 해.");
  let threadId;
  if (values["chat-url"] !== undefined) {
    if (action !== "register") throw new Error("--chat-url은 register에서만 사용해.");
    threadId = chatIdFromUrl(values["chat-url"]);
  }
  return { action, values, command, threadId };
}

export function descendants(table, rootPid) {
  const byParent = new Map();
  for (const row of table.trim().split("\n")) {
    const [pid, parent] = row.trim().split(/\s+/).map(Number);
    if (!pid || !parent) continue;
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent).push(pid);
  }
  const found = new Set([rootPid]);
  for (const pid of found) for (const child of byParent.get(pid) ?? []) found.add(child);
  return [...found];
}

export function parseListeners(output) {
  let pid;
  const listeners = new Map();
  for (const line of output.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    if (!pid || !line.startsWith("n")) continue;
    const match = line.match(/:(\d+)$/);
    if (match) listeners.set(pid + ":" + match[1], { pid, port: Number(match[1]) });
  }
  return [...listeners.values()];
}

async function findListeners(rootPid) {
  const { stdout: table } = await exec("/bin/ps", ["-ax", "-o", "pid=,ppid="], {
    maxBuffer: 4 * 1024 * 1024,
  });
  const pids = descendants(table, rootPid).join(",");
  try {
    const { stdout } = await exec("/usr/sbin/lsof", [
      "-nP",
      "-a",
      "-p",
      pids,
      "-iTCP",
      "-sTCP:LISTEN",
      "-Fpn",
    ]);
    return parseListeners(stdout);
  } catch (error) {
    if (error.code === 1 && !error.stderr) return [];
    throw error;
  }
}

export function chooseListener(listeners, hint) {
  const matching = hint
    ? listeners.filter((item) => item.port === Number(hint))
    : listeners.filter((item) => item.port !== 9229);
  if (matching.length === 1) return matching[0];
  return null;
}

async function projectName() {
  try {
    const { stdout } = await exec("git", ["rev-parse", "--show-toplevel"]);
    return basename(stdout.trim());
  } catch {
    return basename(process.cwd());
  }
}

async function threadTitle(id) {
  if (!id) return undefined;
  // The Codex index is optional. The deep link only needs the thread ID.
  const index = join(process.env.CODEX_HOME || join(homedir(), ".codex"), "session_index.jsonl");
  try {
    const lines = (await readFile(index, "utf8")).trimEnd().split("\n").reverse();
    for (const line of lines) {
      if (!line.includes(id)) continue;
      try {
        const entry = JSON.parse(line);
        if (entry.id === id && entry.thread_name) return entry.thread_name;
      } catch {
        /* Ignore incomplete index entries. */
      }
    }
  } catch {
    /* Codex can run without a local title index. */
  }
}

export function dashboardUrl() {
  const port = Number(process.env.DEVIN_PORT ?? 4780);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("DEVIN_PORT 값을 확인해줘.");
  return "http://127.0.0.1:" + port;
}

async function isDevin(base) {
  try {
    const response = await fetch(base + "/api/health", {
      redirect: "error",
      signal: AbortSignal.timeout(1500),
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok && body.app === "devin" && body.version === 1) return true;
    throw new Error("Devin 포트를 다른 앱이 사용 중이야. DEVIN_PORT로 다른 포트를 지정해줘.");
  } catch (error) {
    if (error.cause?.code === "ECONNREFUSED") return false;
    throw error;
  }
}

async function ensureDashboard(base) {
  if (await isDevin(base)) return;
  const entry = fileURLToPath(import.meta.resolve("@devin/daemon/entry"));
  const daemon = spawn(process.execPath, [entry], {
    cwd: dirname(entry),
    detached: true,
    stdio: "ignore",
  });
  daemon.unref();
  for (let attempt = 0; attempt < 40; attempt++) {
    await sleep(150);
    if (await isDevin(base)) return;
  }
  throw new Error("Devin을 시작하지 못했어. npm start로 확인해줘.");
}

async function listServers(base) {
  const response = await fetch(`${base}/api/state`, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "서버 목록을 읽을 수 없어.");
  const state = stateSchema.safeParse(body);
  if (!state.success) throw new Error("Devin의 서버 목록 형식을 확인할 수 없어.");
  console.log(JSON.stringify(state.data, null, 2));
}

async function register(base, listener, metadata) {
  const res = await fetch(base + "/api/register", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify(registerSchema.parse({ ...metadata, ...listener })),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || "등록에 실패했어.");
  registrationResultSchema.parse(body);
  console.error(
    "[Devin] " + (metadata.project ?? "프로젝트 등록") + " · :" + listener.port + " → " + base,
  );
}

async function recordChild(child, base, metadata, hint) {
  const deadline = Date.now() + 120000;
  let candidates = [];
  let previousCandidate;
  while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
    candidates = await findListeners(child.pid);
    const listener = chooseListener(candidates, hint);
    const key = listener && listener.pid + ":" + listener.port;
    if (listener && (hint || previousCandidate === key)) {
      await register(base, listener, metadata);
      return;
    }
    previousCandidate = key;
    await sleep(400);
  }
  if (child.exitCode !== null || child.signalCode) return;
  const detail = candidates.map(({ pid, port }) => "--pid " + pid + " --port " + port).join(" / ");
  throw new Error("등록할 리스너를 확정할 수 없어. devin register로 등록해줘. " + detail);
}

export async function main(argv) {
  const { action, values, command, threadId: originalThreadId } = parseCommand(argv);
  if (action === "help") {
    console.log(help);
    return;
  }
  const base = dashboardUrl();
  await ensureDashboard(base);
  if (action === "list") return listServers(base);
  const threadId = action === "run" ? process.env.CODEX_THREAD_ID || undefined : originalThreadId;
  const metadata = {
    project: values.project ?? (action === "run" ? await projectName() : undefined),
    name: values.name,
    group: values.group,
    cwd: process.cwd(),
    url: values.url,
    web: values.service ? false : values.url ? true : undefined,
    threadId,
    chatName: threadId ? (values.chat ?? (await threadTitle(threadId))) : undefined,
  };
  if (action === "register") {
    await register(base, { pid: Number(values.pid), port: Number(values.port) }, metadata);
    return;
  }
  const child = spawn(command[0], command.slice(1), { stdio: "inherit" });
  const done = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve(code ?? (signal === "SIGINT" ? 130 : 143)));
  });
  const forward = (signal) => {
    if (child.exitCode === null && !child.signalCode) child.kill(signal);
  };
  process.on("SIGTERM", forward);
  process.on("SIGINT", forward);
  if (child.pid) {
    void recordChild(child, base, metadata, values.port).catch((err) =>
      console.error("[Devin] 등록 실패 · " + err.message),
    );
  }
  try {
    process.exitCode = await done;
  } finally {
    process.off("SIGTERM", forward);
    process.off("SIGINT", forward);
  }
}

if (process.argv[1] && (await realpath(process.argv[1])) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error("[Devin] " + error.message);
    process.exitCode = 1;
  });
}

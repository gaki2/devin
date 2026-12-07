import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { discover } from "./discovery.mjs";

export class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function field(value, label, limit = 160) {
  if (typeof value !== "string" || !value.trim() || value.length > limit || /\p{Cc}/u.test(value))
    throw new RequestError(`${label} 값을 확인해 줘.`);
  return value.trim();
}

function serverIds(value) {
  if (
    !Array.isArray(value) ||
    value.length > 300 ||
    value.some((id) => typeof id !== "string" || id.length > 100)
  )
    throw new RequestError("서버 목록을 확인해 줘.");
  return [...new Set(value)];
}

function webAddress(value) {
  const normalized = field(value, "주소", 2048);
  let url;
  try {
    url = new URL(normalized);
  } catch {
    throw new RequestError("올바른 접속 주소를 입력해 줘.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new RequestError("HTTP 또는 HTTPS 주소를 입력해 줘.");
  return normalized;
}

function stateView(data, listeners) {
  const rows = new Map(data.records.map((record) => [record.id, { ...record, status: "stopped" }]));
  for (const live of listeners) {
    const record = rows.get(live.id);
    rows.set(live.id, {
      groupId: null,
      threadId: null,
      chatName: null,
      ...live,
      ...record,
      cwd: live.cwd,
      status: "running",
    });
  }
  return { servers: [...rows.values()], groups: data.groups.map((group) => ({ ...group })) };
}

function updateRecord(data, record, patch) {
  const full = { ...record, ...patch };
  delete full.status;
  const index = data.records.findIndex((item) => item.id === full.id);
  if (index >= 0) data.records[index] = full;
  else data.records.push(full);
}

function choosePrimary(data) {
  for (const group of data.groups) {
    const members = data.records.filter((record) => record.groupId === group.id && record.web);
    if (!members.some((record) => record.id === group.primaryId))
      group.primaryId = members[0]?.id ?? null;
  }
}

export async function createRegistry(
  directory,
  { scan = discover, signal = (pid) => process.kill(pid, "SIGTERM"), delay = wait } = {},
) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, "registry.json");
  let data;
  try {
    data = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    data = { version: 1, records: [], groups: [] };
  }
  if (data.version !== 1 || !Array.isArray(data.records) || !Array.isArray(data.groups))
    throw new Error("Devin 저장 파일 형식을 확인해 줘.");

  // Retain start identity checks for explicitly registered runtimes too.
  function listeners(extraPid) {
    const registeredStarts = new Set(data.records.map((row) => `${row.pid}:${row.startedAt}`));
    return scan({ registeredStarts, registeringPid: extraPid });
  }
  let queue = Promise.resolve();
  let recent = null;
  let readInFlight = null;
  const scanForView = () => {
    if (recent && Date.now() - recent.at < 900) return recent.rows;
    if (!readInFlight) {
      readInFlight = listeners()
        .then((rows) => {
          recent = { rows, at: Date.now() };
          return rows;
        })
        .finally(() => {
          readInFlight = null;
        });
    }
    return readInFlight;
  };
  function edit(fn) {
    const operation = queue.then(async () => {
      const next = structuredClone(data);
      const result = await fn(next);
      const temp = join(directory, `registry-${randomUUID()}.tmp`);
      await writeFile(temp, JSON.stringify(next), { mode: 0o600, flag: "wx" });
      await rename(temp, file);
      data = next;
      recent = null;
      return result;
    });
    queue = operation.catch(() => {});
    return operation;
  }
  return {
    async state() {
      return stateView(data, await scanForView());
    },
    async openTarget(id) {
      const live = (await listeners()).find((row) => row.id === id);
      if (!live)
        throw new RequestError(
          "이 서버는 이미 종료됐어. Devin에서 실행 중인 서버를 다시 선택해 줘.",
          409,
        );
      const server = data.records.find((row) => row.id === id) ?? live;
      if (!server.web)
        throw new RequestError("이 서버에는 브라우저로 열 수 있는 화면이 없어.", 409);
      return new URL(webAddress(server.url)).href;
    },
    register(input) {
      return edit(async (next) => {
        const { pid, port } = input;
        if (
          !Number.isSafeInteger(pid) ||
          pid < 2 ||
          !Number.isInteger(port) ||
          port < 1 ||
          port > 65535
        )
          throw new RequestError("리스너 PID와 포트를 확인해 줘.");
        const running = await listeners(pid);
        const live = running.find((row) => row.pid === pid && row.port === port);
        if (!live)
          throw new RequestError("해당 프로세스가 이 포트를 열고 있는지 확인할 수 없어.", 409);
        const existing = next.records.find((row) => row.id === live.id);
        const project = field(input.project ?? existing?.project ?? live.project, "프로젝트 이름");
        const patch = { project };
        if (input.name != null) patch.name = field(input.name, "서버 이름");
        if (input.url != null) patch.url = webAddress(input.url);
        if (input.web != null) {
          if (typeof input.web !== "boolean") throw new RequestError("웹 화면 여부를 확인해 줘.");
          patch.web = input.web;
        }
        if (input.threadId != null) {
          const id = field(input.threadId, "채팅 ID");
          if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))
            throw new RequestError("Codex 채팅 ID가 올바르지 않아.");
          if (existing?.threadId && id !== existing.threadId)
            throw new RequestError("이미 다른 채팅에서 실행한 서버야.", 409);
          patch.threadId = id;
        }
        if (input.chatName != null) patch.chatName = field(input.chatName, "채팅 이름");
        if (input.group != null) {
          const name = field(input.group, "그룹 이름");
          let group = next.groups.find((item) => item.name === name);
          if (!group) {
            group = { id: randomUUID(), name, primaryId: null };
            next.groups.push(group);
          }
          patch.groupId = group.id;
          // A named relaunch can replace one stopped member; live peers retain distinct runs.
          const liveIds = new Set(running.map((row) => row.id));
          const roleName = patch.name ?? existing?.name ?? live.name;
          const previous = next.records.filter(
            (row) =>
              row.groupId === group.id &&
              row.project === project &&
              row.name === roleName &&
              row.cwd === live.cwd &&
              !liveIds.has(row.id),
          );
          if (previous.length === 1 && existing?.groupId !== group.id) {
            const old = previous[0];
            old.groupId = null;
            if (group.primaryId === old.id) group.primaryId = live.id;
          }
        }
        updateRecord(
          next,
          { groupId: null, threadId: null, chatName: null, ...live, ...existing },
          patch,
        );
        choosePrimary(next);
        return { id: live.id };
      });
    },
    group(id, input) {
      return edit(async (next) => {
        let group = next.groups.find((item) => item.id === id);
        if (id && !group) throw new RequestError("그룹을 찾을 수 없어.", 404);
        const name = field(input.name ?? group?.name, "그룹 이름");
        if (next.groups.some((item) => item.name === name && item.id !== id))
          throw new RequestError("이미 사용 중인 그룹 이름이야.", 409);
        if (!group) {
          group = { id: randomUUID(), name, primaryId: null };
          next.groups.push(group);
        }
        group.name = name;
        if (input.serverIds !== undefined) {
          const ids = new Set(serverIds(input.serverIds));
          const rows = stateView(next, await listeners()).servers;
          if ([...ids].some((wanted) => !rows.some((row) => row.id === wanted)))
            throw new RequestError("목록이 바뀌었어. 서버를 다시 선택해 줘.", 409);
          for (const row of rows) {
            if (ids.has(row.id)) updateRecord(next, row, { groupId: group.id });
            else if (row.groupId === group.id) updateRecord(next, row, { groupId: null });
          }
        }
        if (input.primaryId != null) {
          if (
            !next.records.some(
              (record) =>
                record.id === input.primaryId && record.groupId === group.id && record.web,
            )
          )
            throw new RequestError("그룹의 웹 서버를 대표 화면으로 선택해 줘.");
          group.primaryId = input.primaryId;
        }
        choosePrimary(next);
        return { ...group };
      });
    },
    async stop(input) {
      const ids = serverIds(input.ids);
      if (!ids.length) throw new RequestError("종료할 서버를 선택해 줘.");
      recent = null;
      const results = [];
      const signalled = new Set();
      const pending = [];
      // Never signal a PID supplied by a client. Resolve the exact run from the current listeners.
      for (const id of ids) {
        const current = await listeners();
        const row = current.find((item) => item.id === id);
        if (!row) {
          results.push({ id, stopped: true, message: "이미 종료됐어." });
          continue;
        }
        if (current.some((item) => item.pid === row.pid && !ids.includes(item.id))) {
          results.push({
            id,
            stopped: false,
            message: "같은 프로세스의 다른 포트도 함께 선택해 줘.",
          });
          continue;
        }
        try {
          if (!signalled.has(row.pid)) signal(row.pid);
          signalled.add(row.pid);
          const result = { id, stopped: false, message: "종료 요청을 보냈지만 아직 실행 중이야." };
          results.push(result);
          pending.push(result);
        } catch (error) {
          results.push({
            id,
            stopped: error.code === "ESRCH",
            message: error.code === "ESRCH" ? "이미 종료됐어." : "이 서버를 종료할 권한이 없어.",
          });
        }
      }
      for (let attempt = 0; pending.length && attempt < 6; attempt++) {
        if (attempt > 0) await delay(200);
        const current = await listeners();
        for (let i = pending.length - 1; i >= 0; i--) {
          if (current.some((row) => row.id === pending[i].id)) continue;
          Object.assign(pending[i], { stopped: true, message: "종료했어." });
          pending.splice(i, 1);
        }
      }
      recent = null;
      return { results };
    },
  };
}

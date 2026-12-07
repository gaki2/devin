import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { isDevProcess, parseProcesses, parseSockets } from "../src/discovery.mjs";
import { createRegistry } from "../src/registry.mjs";

const threadA = "01993333-1111-4444-8888-abcdef123456";
const threadB = "01994444-1111-4444-8888-abcdef123456";

function run(id, port, pid) {
  return {
    id,
    port,
    pid,
    project: "repo",
    name: "node",
    cwd: "/tmp/repo",
    startedAt: "Mon Dec 7 10:00:00 2026",
    url: `http://localhost:${port}`,
    web: true,
  };
}
async function setup(t, initial) {
  const directory = await mkdtemp(join(tmpdir(), "devin-registry-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const runtime = { rows: initial, signals: [] };
  const adapters = {
    scan: async () => runtime.rows,
    signal(pid) {
      runtime.signals.push(pid);
      runtime.rows = runtime.rows.filter((item) => item.pid !== pid);
    },
    delay: async () => {},
  };
  const registry = await createRegistry(directory, adapters);
  return { registry, runtime, reload: () => createRegistry(directory, adapters) };
}

test("macOS inspection filters system apps and deduplicates listener families", () => {
  const sockets = parseSockets(
    "p45\nn*:3001\nn[::1]:3001\nn192.168.0.1:4000\np46\nn[::1]:3002\nn127.0.0.2:3003",
  );
  assert.deepEqual(sockets, [
    { pid: 45, port: 3001, host: "localhost" },
    { pid: 46, port: 3002, host: "[::1]" },
    { pid: 46, port: 3003, host: "127.0.0.2" },
  ]);
  const proc = parseProcesses(" 45  501 Mon Dec  7 10:00:00 2026     /opt/homebrew/bin/node").get(
    45,
  );
  assert.equal(proc.started, "Mon Dec 7 10:00:00 2026");
  assert.equal(isDevProcess(proc.executable, "/tmp/my repo"), true);
  assert.equal(
    isDevProcess("/System/Applications/Test.app/Contents/MacOS/Test", "/tmp/folder", true),
    false,
  );
  assert.equal(isDevProcess("/usr/bin/node", "/"), false);
});

test("registration merges discovery with verified launch, preserving two chats", async (t) => {
  const { registry, reload } = await setup(t, [run("a", 3001, 11), run("b", 3002, 12)]);
  assert.equal((await registry.state()).servers[0].threadId, null);
  await Promise.all([
    registry.register({
      pid: 11,
      port: 3001,
      project: "샘플 편집기",
      group: "문서 저장",
      threadId: threadA,
      url: "https://editor.example.test/documents/demo",
    }),
    registry.register({
      pid: 12,
      port: 3002,
      project: "샘플 API",
      group: "문서 저장",
      threadId: threadB,
      web: false,
    }),
  ]);
  await assert.rejects(registry.register({ pid: 11, port: 3001, threadId: threadB }), {
    status: 409,
  });
  const state = await (await reload()).state();
  assert.equal(state.groups.length, 1);
  assert.equal(state.groups[0].primaryId, "a");
  assert.deepEqual(
    state.servers.map((row) => row.threadId),
    [threadA, threadB],
  );
  assert.equal(state.servers[0].url, "https://editor.example.test/documents/demo");
});

test("stale stop after port reuse cannot signal the new process, even with same PID", async (t) => {
  const { registry, runtime, reload } = await setup(t, [run("old", 3001, 11)]);
  await registry.register({ pid: 11, port: 3001, project: "결제" });
  assert.equal(await registry.openTarget("old"), "http://localhost:3001/");
  runtime.rows = [run("fresh", 3001, 11)];
  await assert.rejects(registry.openTarget("old"), { status: 409 });
  const result = await registry.stop({ ids: ["old"] });
  assert.deepEqual(runtime.signals, []);
  assert.equal(result.results[0].stopped, true);
  const { servers } = await (await reload()).state();
  assert.equal(servers.find((row) => row.id === "old").status, "stopped");
  assert.equal(servers.find((row) => row.id === "fresh").project, "repo");
});

test("individual and group stop are scoped to selected listener process", async (t) => {
  const { registry, runtime } = await setup(t, [
    run("web", 3001, 11),
    run("debug", 9230, 11),
    run("api", 8001, 12),
    run("other", 8080, 13),
  ]);
  const partial = await registry.stop({ ids: ["web", "api"] });
  assert.deepEqual(
    partial.results.map((item) => item.stopped),
    [false, true],
  );
  assert.deepEqual(runtime.signals, [12]);
  await registry.stop({ ids: ["web", "debug"] });
  assert.deepEqual(runtime.signals, [12, 11]);
  assert.deepEqual(
    runtime.rows.map((item) => item.id),
    ["other"],
  );
});

test("editing membership, moving servers and choosing a primary survives restart", async (t) => {
  const { registry, reload } = await setup(t, [run("a", 3001, 11), run("b", 3002, 12)]);
  const group = await registry.group(null, { name: "A", serverIds: ["a", "b"], primaryId: "b" });
  const other = await registry.group(null, { name: "B", serverIds: ["b"] });
  assert.equal((await registry.state()).groups.find((g) => g.id === group.id).primaryId, "a");
  await registry.group(other.id, { serverIds: [] });
  const state = await (await reload()).state();
  assert.equal(state.servers.find((s) => s.id === "b").groupId, null);
  assert.equal(state.groups.find((g) => g.id === other.id).primaryId, null);
});

test("invalid ownership and invalid URLs cannot create a registration", async (t) => {
  const { registry } = await setup(t, [run("a", 3001, 11)]);
  await assert.rejects(registry.register({ pid: 12, port: 3001 }), { status: 409 });
  await assert.rejects(registry.register({ pid: 11, port: 3001, url: "javascript:alert(1)" }), {
    status: 400,
  });
  assert.equal((await registry.state()).servers[0].project, "repo");
});

test("explicit group relaunch moves only the stopped slot and its primary to the new run", async (t) => {
  const { registry, runtime } = await setup(t, [run("first", 3001, 11)]);
  const registration = { project: "샘플 편집기", name: "웹", group: "문서 저장" };
  await registry.register({
    ...registration,
    pid: 11,
    port: 3001,
    threadId: threadA,
    url: "https://old.example/test",
  });
  runtime.rows = [run("next", 3002, 12)];
  await registry.register({ ...registration, pid: 12, port: 3002, threadId: threadB });
  runtime.rows.push(run("parallel", 3003, 13));
  await registry.register({ ...registration, pid: 13, port: 3003 });
  const { groups, servers } = await registry.state();
  assert.equal(groups[0].primaryId, "next");
  assert.deepEqual(
    servers.filter((row) => row.groupId === groups[0].id).map((row) => row.id),
    ["next", "parallel"],
  );
  const prior = servers.find((row) => row.id === "first");
  assert.deepEqual([prior.status, prior.threadId, prior.groupId], ["stopped", threadA, null]);
  const active = servers.find((row) => row.id === "next");
  assert.deepEqual([active.url, active.threadId], ["http://localhost:3002", threadB]);
});

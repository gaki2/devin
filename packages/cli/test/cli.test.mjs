import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { chooseListener, descendants, main, parseCommand, parseListeners } from "../bin/devin.mjs";
import { setup } from "../setup-codex.mjs";

test("only descendants of the launched command may supply a listener", () => {
  assert.deepEqual(descendants(" 13 12\n 20 1\n 12 11\n 11 1", 11), [11, 12, 13]);
  assert.deepEqual(parseListeners("p13\nn*:3002\nn[::]:3002\np20\nn127.0.0.1:3001"), [
    { pid: 13, port: 3002 },
    { pid: 20, port: 3001 },
  ]);
});
test("a port hint never registers an early inspector listener", () => {
  const debug = { pid: 13, port: 9229 };
  const web = { pid: 13, port: 3002 };
  assert.equal(chooseListener([debug], 3001), null);
  assert.equal(chooseListener([debug], null), null);
  assert.equal(chooseListener([debug, web], null), web);
  assert.equal(chooseListener([debug, web], 3002), web);
  assert.equal(chooseListener([web], 3001), null);
  assert.equal(chooseListener([web, { pid: 13, port: 8000 }]), null);
});
test("launch flags are separate from application flags", () => {
  const parsed = parseCommand(["run", "--project", "결제", "--", "pnpm", "dev", "--port", "3002"]);
  assert.deepEqual(parsed.command, ["pnpm", "dev", "--port", "3002"]);
  assert.equal(parsed.values.project, "결제");
  assert.throws(() => parseCommand(["register", "--port", "22"]), /PID|pid/);
  assert.throws(() => parseCommand(["run", "--url", "file:///tmp/a", "--", "node"]), /HTTP/);
});
test("Codex integration installs once and preserves user edits", async (t) => {
  const home = await mkdtemp(join(tmpdir(), "devin-skill-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const target = join(home, ".codex/skills");
  const first = await setup(home, target);
  assert.deepEqual(await setup(home, target), first);
  assert.match(await readFile(first.skill, "utf8"), /packages\/cli\/bin\/devin\.mjs/);
  const { writeFile } = await import("node:fs/promises");
  await writeFile(first.skill, "사용자 변경");
  await assert.rejects(() => setup(home, target), /기존 스킬/);
  assert.equal(await readFile(first.skill, "utf8"), "사용자 변경");
});

const originalThread = "01993333-1111-4444-8888-abcdef123456";
const otherThread = "01994444-1111-4444-8888-abcdef123456";

test("register accepts only an explicit local Codex chat URL", () => {
  const args = ["register", "--pid", "1234", "--port", "3001", "--chat-url"];
  const valid = "codex://threads/" + originalThread;
  assert.equal(parseCommand([...args, valid]).threadId, originalThread);
  for (const value of [
    originalThread,
    "https://example.com",
    "codex://threads/new",
    valid + "?a=x",
    valid + "/",
  ]) {
    assert.throws(() => parseCommand([...args, value]), /원래 채팅 링크/);
  }
  assert.throws(() => parseCommand(["run", "--chat-url", valid, "--", "node"]), /register/);
  assert.throws(() => parseCommand(["list", "--port", "3001"]));
});

test("list prints schema-checked server and group data as JSON", async (t) => {
  const state = {
    groups: [{ id: "g", name: "문서 저장", primaryId: "run-a" }],
    servers: [
      {
        id: "run-a",
        pid: 1234,
        port: 3001,
        project: "프로젝트",
        name: "웹",
        status: "running",
        web: true,
        cwd: "/tmp/sample",
        url: "http://localhost:3001",
        threadId: originalThread,
        chatName: "문서 저장 구현",
        groupId: "g",
      },
    ],
  };
  let data = state;
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    seen.push(new URL(url).pathname);
    if (new URL(url).pathname === "/api/health") return Response.json({ app: "devin", version: 1 });
    return Response.json(data);
  });
  const printed = [];
  t.mock.method(console, "log", (value) => printed.push(value));
  await main(["list", "--json"]);
  await main(["list"]);
  assert.deepEqual(seen, ["/api/health", "/api/state", "/api/health", "/api/state"]);
  assert.deepEqual(
    printed.map((value) => JSON.parse(value)),
    [state, state],
  );
  data = { servers: [{ port: "3001" }], groups: [] };
  await assert.rejects(main(["list", "--json"]), /목록 형식/);
  assert.equal(printed.length, 2);
});

test("adopting a listener never infers its origin from the registering chat", async (t) => {
  const previous = process.env.CODEX_THREAD_ID;
  process.env.CODEX_THREAD_ID = otherThread;
  t.after(() => {
    if (previous === undefined) delete process.env.CODEX_THREAD_ID;
    else process.env.CODEX_THREAD_ID = previous;
  });
  const requests = [];
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (new URL(url).pathname === "/api/health") return Response.json({ app: "devin", version: 1 });
    requests.push(JSON.parse(opts.body));
    return requests.length === 3
      ? Response.json({ error: "이미 다른 채팅에서 실행한 서버야." }, { status: 409 })
      : Response.json({ id: "run-a" });
  });
  const args = [
    "register",
    "--pid",
    "1234",
    "--port",
    "3001",
    "--name",
    "웹",
    "--group",
    "문서 저장",
  ];
  await main(args);
  assert.equal(requests[0].threadId, undefined);
  await main([...args, "--chat-url", "codex://threads/" + originalThread, "--chat", "원래 채팅"]);
  assert.deepEqual(
    [requests[1].threadId, requests[1].chatName, requests[1].group, requests[1].name],
    [originalThread, "원래 채팅", "문서 저장", "웹"],
  );
  await assert.rejects(
    main([...args, "--chat-url", "codex://threads/" + otherThread, "--chat", "다른 채팅"]),
    /이미 다른 채팅/,
  );
});

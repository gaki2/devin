import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createDevinServer } from "../src/index.mjs";
import { createRegistry } from "../src/registry.mjs";

async function fixture(t, directory, name) {
  const script =
    'require("node:http").createServer((_, res) => res.end(process.argv[1])).listen(0, "127.0.0.1", function() { process.stdout.write(String(this.address().port) + "\\n"); })';
  const child = spawn(process.execPath, ["-e", script, name], {
    cwd: directory,
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exit = once(child, "exit");
    child.kill();
    await exit;
  });
  const [port] = await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("fixture failed to listen");
    }),
  ]);
  return { pid: child.pid, port: Number(port.toString().trim()) };
}

test("macOS HTTP service discovers fixtures, preserves origin chats, and stops only the selected group", {
  skip: process.platform !== "darwin" || process.env.DEVIN_LIVE_TEST !== "1",
  timeout: 20000,
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "devin-live-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const [editor, billing] = await Promise.all([
    fixture(t, directory, "editor"),
    fixture(t, directory, "billing"),
  ]);
  const registry = await createRegistry(join(directory, "state"));
  const server = createDevinServer(registry);
  await new Promise((done, reject) => server.once("error", reject).listen(0, "127.0.0.1", done));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function api(path, data) {
    const response = await fetch(
      base + path,
      data
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    const body = await response.json();
    assert.ok(response.ok, JSON.stringify(body));
    return body;
  }
  const health = await api("/api/health");
  assert.deepEqual(health, { app: "devin", version: 1 });
  const stateBefore = await api("/api/state");
  assert.ok(
    stateBefore.servers.some(
      (row) => row.pid === editor.pid && row.port === editor.port && row.threadId === null,
    ),
  );
  assert.ok(
    !stateBefore.servers.some(
      (row) => row.port === server.address().port && row.pid === process.pid,
    ),
  );
  const a = await api("/api/register", {
    ...editor,
    project: "샘플 편집기",
    group: "문서 저장",
    threadId: "01993333-1111-4444-8888-abcdef123456",
  });
  const b = await api("/api/register", {
    ...billing,
    project: "결제",
    threadId: "01994444-1111-4444-8888-abcdef123456",
  });
  const before = await api("/api/state");
  assert.equal(before.groups[0].primaryId, a.id);
  const open = await fetch(`${base}/api/open/${a.id}`, { redirect: "manual" });
  assert.equal(open.status, 302);
  assert.equal(await (await fetch(open.headers.get("Location"))).text(), "editor");
  const csrf = await fetch(`${base}/api/stop`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://outside.example" },
    body: JSON.stringify({ ids: [a.id] }),
  });
  assert.equal(csrf.status, 403);
  assert.equal(await (await fetch(`http://127.0.0.1:${editor.port}`)).text(), "editor");
  assert.equal((await api("/api/stop", { ids: [a.id] })).results[0].stopped, true);
  const closed = await fetch(`${base}/api/open/${a.id}`, { redirect: "manual" });
  assert.equal(closed.status, 409);
  assert.match(closed.headers.get("Content-Type"), /text\/plain/);
  const after = await api("/api/state");
  assert.equal(after.servers.find((row) => row.id === a.id).status, "stopped");
  assert.equal(after.servers.find((row) => row.id === b.id).status, "running");
  assert.equal(await (await fetch(`http://127.0.0.1:${billing.port}`)).text(), "billing");
});

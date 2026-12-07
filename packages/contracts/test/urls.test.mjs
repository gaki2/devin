import assert from "node:assert/strict";
import test from "node:test";
import { registerSchema } from "../dist/index.js";

test("invalid and credentialed addresses yield validation errors without throwing", () => {
  for (const url of ["https://", "file:///tmp/app", "https://user:pass@localhost:3001"]) {
    assert.equal(registerSchema.safeParse({ pid: 1234, port: 3001, url }).success, false);
  }
  const url = "https://editor.example.test/documents/demo";
  assert.equal(registerSchema.parse({ pid: 1234, port: 1443, url }).url, url);
});

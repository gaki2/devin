import { copyFile, cp, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const dir = dirname(fileURLToPath(import.meta.url));
const root = resolve(dir, "../..");
const sidecar = join(dir, "src-tauri/sidecar");
await mkdir(sidecar, { recursive: true });
await build({
  entryPoints: [join(root, "packages/daemon/src/index.mjs")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: join(sidecar, "service.mjs"),
  banner: {
    js: 'import {createRequire as __createRequire} from "node:module";const require=__createRequire(import.meta.url);',
  },
});
await copyFile(process.execPath, join(sidecar, "node"));
await cp(join(root, "apps/dashboard/dist"), join(sidecar, "dist"), { recursive: true });

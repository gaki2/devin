import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

// Use the SDK selected by Command Line Tools when several SDK releases coexist.
const env = { ...process.env };
if (!env.SDKROOT && process.platform === "darwin") {
  const developer = execFileSync("xcode-select", ["-p"], { encoding: "utf8" }).trim();
  for (const path of ["SDKs/MacOSX.sdk", "Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk"]) {
    const sdk = join(developer, path);
    if (existsSync(sdk)) {
      env.SDKROOT = sdk;
      break;
    }
  }
}
const result = spawnSync("tauri", process.argv.slice(2), { stdio: "inherit", env });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

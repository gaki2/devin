import { mkdir, readFile, readlink, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageDir = dirname(fileURLToPath(import.meta.url));
const quote = (str) => "'" + str.replaceAll("'", "'\\''") + "'";
export async function setup(home, skillsDir) {
  const name = "devin-local-servers";
  const cli = join(packageDir, "bin/devin.mjs");
  const directory = join(skillsDir, name);
  const skill = join(directory, "SKILL.md");
  const template = await readFile(join(packageDir, "integration", name, "SKILL.md"), "utf8");
  const content = template.replaceAll(/^devin (?=run |list |register )/gm, quote(cli) + " ");
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(skill, content, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST" || (await readFile(skill, "utf8")) !== content)
      throw new Error("기존 스킬을 확인해 줘: " + skill, { cause: error });
  }
  const bin = join(home, ".local/bin/devin");
  await mkdir(dirname(bin), { recursive: true });
  try {
    await symlink(cli, bin);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if ((await readlink(bin).catch(() => null)) !== cli)
      console.warn("기존 devin 명령을 보존했어. 스킬은 이 프로젝트의 CLI를 직접 호출해.");
  }
  return { skill, bin };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await setup(homedir(), join(homedir(), ".agents", "skills"));
  console.log("Codex 연동 준비 완료 · " + result.skill);
}

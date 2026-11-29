// Copies the package version into the Claude plugin manifest and the skill. Drawcast reads the skill's
// version to tell whether an installed copy is older than the release that is running.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = (name) => path.join(root, name);
const { version } = JSON.parse(await readFile(file("package.json"), "utf8"));

const plugin = JSON.parse(await readFile(file(".claude-plugin/plugin.json"), "utf8"));
await writeFile(file(".claude-plugin/plugin.json"), `${JSON.stringify({ ...plugin, version }, null, 2)}\n`);

const skill = await readFile(file("skills/drawcast/SKILL.md"), "utf8");
const stamped = skill.replace(/^(metadata:\r?\n(?:[ \t]+.*\r?\n)*?[ \t]+version:[ \t]*).*$/m, `$1"${version}"`);
if (stamped === skill && !skill.includes(`version: "${version}"`)) throw new Error("skills/drawcast/SKILL.md has no metadata.version field.");
await writeFile(file("skills/drawcast/SKILL.md"), stamped);

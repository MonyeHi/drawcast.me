import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isNewer, keepsVersion, newerCli, refreshSkills, runCli, skillDirs, skillInfo } from "../src/update.ts";

const temp = (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "drawcast-update-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const write = (file, text) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const link = (target, file) => {
  mkdirSync(path.dirname(file), { recursive: true });
  symlinkSync(target, file, process.platform === "win32" ? "junction" : "dir");
};
const skill = (version, body = "Run the guide.") =>
  `---\nname: drawcast\ndescription: Make a video.\n${version ? `metadata:\n  version: "${version}"\n` : ""}---\n\n# drawcast\n\n${body}\n`;

test("only stable releases compare, by number", () => {
  assert.ok(isNewer("1.10.0", "1.9.9"));
  assert.ok(isNewer("2.0.0", "1.99.99"));
  assert.ok(!isNewer("1.0.0", "1.0.0"));
  assert.ok(!isNewer("0.9.0", "1.0.0"));
  assert.ok(!isNewer("1.1.0-beta.1", "1.0.0"));
  assert.ok(!isNewer("1.1.0", "0.0.0-stage"));
});

test("installed copies update themselves; runners, projects, checkouts and CI keep their version", () => {
  const global = path.join(path.sep, "usr", "lib", "node_modules", "drawcast");
  const home = path.join(path.sep, "home", "me");
  const work = path.join(home, "work");
  assert.equal(keepsVersion(global, "1.0.0", {}, work), undefined);
  assert.equal(keepsVersion(path.join(home, ".local/share/pnpm/global/5/node_modules/.pnpm/drawcast@1.0.0/node_modules/drawcast"), "1.0.0", {}, work), undefined);
  assert.match(keepsVersion(path.join(home, ".npm/_npx/4736269ced44144d/node_modules/drawcast"), "1.0.0", {}, work), /package runner/);
  assert.match(keepsVersion(path.join(home, ".cache/pnpm/dlx/abc/1/node_modules/drawcast"), "1.0.0", {}, work), /package runner/);
  assert.match(keepsVersion(path.join(path.sep, "tmp", "bunx-501-drawcast@latest", "node_modules", "drawcast"), "1.0.0", {}, work), /package runner/);
  assert.match(keepsVersion(path.join(work, "node_modules", "drawcast"), "1.0.0", {}, path.join(work, "docs")), /this project/);
  assert.match(keepsVersion(path.join(home, "src", "drawcast"), "1.0.0", {}, work), /source checkout/);
  assert.match(keepsVersion(global, "1.0.0", { CI: "true" }, work), /CI/);
  assert.equal(keepsVersion(global, "1.0.0", { CI: "false" }, work), undefined);
  assert.match(keepsVersion(global, "1.0.0", { DRAWCAST_NO_UPDATE: "1" }, work), /DRAWCAST_NO_UPDATE/);
  assert.match(keepsVersion(global, "1.1.0-beta.1", {}, work), /not a release/);
});

test("a newer release is installed once, then run without asking the registry again within the hour", async (t) => {
  const dir = temp(t);
  const root = path.join(dir, "global", "lib", "node_modules", "drawcast");
  const lines = [];
  let lookups = 0;
  const installs = [];
  const options = {
    root, version: "1.0.0", dir: path.join(dir, "cli"), env: {}, cwd: dir, now: 1_000_000, log: (line) => lines.push(line),
    lookup: async () => (lookups++, "1.2.0"),
    install: async (version, into) => {
      installs.push(version);
      const cli = path.join(into, version, "node_modules", "drawcast", "dist", "cli.js");
      write(cli, "");
      return cli;
    },
  };
  const cli = await newerCli(options);
  assert.equal(cli, path.join(dir, "cli", "1.2.0", "node_modules", "drawcast", "dist", "cli.js"));
  assert.deepEqual([lookups, installs], [1, ["1.2.0"]]);
  assert.match(lines.join("\n"), /updating from 1\.0\.0 to 1\.2\.0/);

  assert.equal(await newerCli({ ...options, now: options.now + 59 * 60_000 }), cli);
  assert.equal(lookups, 1);
  assert.equal(await newerCli({ ...options, now: options.now + 60_000, fresh: true }), cli);
  assert.equal(lookups, 2);
  assert.equal(await newerCli({ ...options, now: options.now + 61 * 60_000 }), cli);
  assert.equal(lookups, 3);
  assert.deepEqual(installs, ["1.2.0"]);

  // the release that was started by an older one does not look again
  assert.equal(await newerCli({ ...options, env: { DRAWCAST_UPDATED_FROM: "0.9.0" }, fresh: true }), undefined);
  assert.equal(lookups, 3);
});

test("no update when the registry has nothing newer, cannot be reached, or the install fails", async (t) => {
  const dir = temp(t);
  const root = path.join(dir, "global", "lib", "node_modules", "drawcast");
  const lines = [];
  const base = { root, version: "1.2.0", env: {}, cwd: dir, now: 5_000_000, log: (line) => lines.push(line), install: async () => assert.fail("installed") };
  assert.equal(await newerCli({ ...base, dir: path.join(dir, "same"), lookup: async () => "1.2.0" }), undefined);
  assert.equal(await newerCli({ ...base, dir: path.join(dir, "older"), lookup: async () => "1.1.9" }), undefined);
  assert.equal(await newerCli({ ...base, dir: path.join(dir, "offline"), lookup: async () => { throw new Error("ENOTFOUND"); } }), undefined);
  assert.equal(await newerCli({ ...base, dir: path.join(dir, "unknown"), lookup: async () => undefined }), undefined);

  let installs = 0;
  const failing = { ...base, dir: path.join(dir, "failing"), lookup: async () => "1.3.0", install: async () => { installs++; throw new Error("disk full"); } };
  assert.equal(await newerCli(failing), undefined);
  assert.match(lines.join("\n"), /could not update to 1\.3\.0, continuing with 1\.2\.0: disk full/);
  // without a fresh lookup, a failed install waits for the next one
  assert.equal(await newerCli({ ...failing, now: base.now + 60_000 }), undefined);
  assert.equal(installs, 1);
  assert.equal(await newerCli({ ...failing, now: base.now + 60_000, fresh: true }), undefined);
  assert.equal(installs, 2);
});

test("an interrupted update stops the command instead of running the old version", async (t) => {
  const dir = temp(t);
  const controller = new AbortController();
  const options = {
    root: path.join(dir, "lib", "node_modules", "drawcast"), version: "1.0.0", dir: path.join(dir, "cli"), env: {}, cwd: dir, log: () => {},
    signal: controller.signal, lookup: async () => "1.1.0",
    install: async () => { controller.abort(new Error("Interrupted by SIGINT.")); throw new Error("npm was stopped"); },
  };
  await assert.rejects(newerCli(options), /Interrupted by SIGINT/);
});

test("the newer CLI gets the same arguments, and its exit code is returned", async (t) => {
  const dir = temp(t);
  const cli = path.join(dir, "cli.js");
  const out = path.join(dir, "out.json");
  write(cli, `require("node:fs").writeFileSync(${JSON.stringify(out)}, JSON.stringify({ args: process.argv.slice(2), from: process.env.DRAWCAST_UPDATED_FROM })); process.exit(3);`);
  assert.equal(await runCli(cli, ["render", "a b.json", "--fps", "24"], "1.0.0"), 3);
  assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), { args: ["render", "a b.json", "--fps", "24"], from: "1.0.0" });
});

test("the skill's name and version come from its front matter", () => {
  assert.deepEqual(skillInfo(skill("1.4.2")), { name: "drawcast", version: "1.4.2" });
  assert.deepEqual(skillInfo(skill()), { name: "drawcast", version: undefined });
  assert.deepEqual(skillInfo("---\r\nname: drawcast\r\nmetadata:\r\n  author: x\r\n  version: 2.0.0\r\n---\r\n"), { name: "drawcast", version: "2.0.0" });
  assert.deepEqual(skillInfo("# no front matter\nversion: 1.0.0\n"), { name: undefined, version: undefined });
  const shipped = readFileSync(path.join(import.meta.dirname, "../skills/drawcast/SKILL.md"), "utf8");
  assert.deepEqual(skillInfo(shipped), { name: "drawcast", version: JSON.parse(readFileSync(path.join(import.meta.dirname, "../package.json"), "utf8")).version });
});

test("installed skills are brought up to the running release, never back", (t) => {
  const dir = temp(t);
  const home = path.join(dir, "home");
  const root = path.join(dir, "cache", "cli", "1.2.0", "node_modules", "drawcast");
  write(path.join(root, "skills", "drawcast", "SKILL.md"), skill("1.2.0", "The new instructions."));
  const at = (...parts) => path.join(home, ...parts, "skills", "drawcast");

  write(path.join(at(".agents"), "SKILL.md"), skill("1.0.0"));
  link(at(".agents"), at(".claude"));
  write(path.join(at(".codex"), "SKILL.md"), skill());
  write(path.join(at(".cursor"), "SKILL.md"), skill("1.3.0"));
  write(path.join(at(".gemini"), "SKILL.md"), skill("1.0.0").replace("name: drawcast", "name: other"));
  const project = path.join(dir, "project");
  write(path.join(project, ".claude", "skills", "drawcast", "SKILL.md"), skill("1.1.0"));
  const checkout = path.join(dir, "drawcast-checkout");
  write(path.join(checkout, "package.json"), '{ "name": "drawcast" }');
  write(path.join(checkout, "skills", "drawcast", "SKILL.md"), skill("1.0.0"));
  link(path.join(checkout, "skills", "drawcast"), at(".copilot"));

  const lines = [];
  const all = skillDirs({}, home, path.join(project, "src"));
  assert.ok(all.includes(path.join(project, ".claude", "skills", "drawcast")));
  // the walk up from the project reaches folders outside this test
  const dirs = all.filter((d) => !path.relative(dir, d).startsWith(".."));
  const updated = refreshSkills(root, "1.2.0", (line) => lines.push(line), { env: {}, home, dirs });
  assert.deepEqual(updated, [at(".agents"), at(".codex"), path.join(project, ".claude", "skills", "drawcast")]);
  for (const copy of [at(".agents"), at(".claude"), at(".codex"), path.join(project, ".claude", "skills", "drawcast")]) {
    assert.match(readFileSync(path.join(copy, "SKILL.md"), "utf8"), /The new instructions\./, copy);
  }
  assert.equal(skillInfo(readFileSync(path.join(at(".cursor"), "SKILL.md"), "utf8")).version, "1.3.0");
  assert.equal(skillInfo(readFileSync(path.join(at(".gemini"), "SKILL.md"), "utf8")).name, "other");
  assert.equal(readFileSync(path.join(checkout, "skills", "drawcast", "SKILL.md"), "utf8"), skill("1.0.0"));
  assert.match(lines[0], new RegExp(`updated the skill in ${path.join("~", ".agents", "skills", "drawcast").replace(/\\/g, "\\\\")} to 1\\.2\\.0`));
  assert.ok(!existsSync(path.join(at(".agents"), `SKILL.md.${process.pid}`)));

  // a second run has nothing to do, and neither does a source checkout or an opted-out user
  assert.deepEqual(refreshSkills(root, "1.2.0", () => {}, { env: {}, home, dirs }), []);
  write(path.join(at(".agents"), "SKILL.md"), skill("1.0.0"));
  assert.deepEqual(refreshSkills(root, "1.2.0", () => {}, { env: { DRAWCAST_NO_UPDATE: "1" }, home, dirs }), []);
  const source = path.join(dir, "src", "drawcast");
  write(path.join(source, "skills", "drawcast", "SKILL.md"), skill("1.2.0"));
  assert.deepEqual(refreshSkills(source, "1.2.0", () => {}, { env: {}, home, dirs }), []);
});

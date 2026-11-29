/**
 * Keeping installs current. An installed `drawcast` looks up the newest release on npm, installs it in the
 * cache and hands the command to it. Every run also brings installed copies of the Drawcast skill up to
 * the one in the running package.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { cacheDir } from "./paths.ts";

const HOUR = 3_600_000;

type Env = Record<string, string | undefined>;

const isRelease = (version: string) => /^\d+\.\d+\.\d+$/.test(version);

/** Whether stable release `a` comes after `b`. Anything that is not a plain x.y.z release never does. */
export function isNewer(a: string, b: string): boolean {
  if (!isRelease(a) || !isRelease(b)) return false;
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

const isSet = (value: string | undefined) => !!value && value !== "0" && value.toLowerCase() !== "false";
const isInside = (file: string, dir: string) => {
  const relative = path.relative(dir, file);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
};

/**
 * Why the copy of drawcast in `root` keeps its own version, or undefined when it may update itself.
 * Package runners (npx, pnpm dlx, bunx, yarn dlx) and projects choose their version, so they keep it.
 */
export function keepsVersion(root: string, version: string, env: Env = process.env, cwd = process.cwd()): string | undefined {
  if (isSet(env.DRAWCAST_NO_UPDATE)) return "DRAWCAST_NO_UPDATE is set";
  if (isSet(env.CI)) return "running in CI";
  if (!isRelease(version)) return `${version} is not a release`;
  const parts = root.split(/[\\/]/);
  const modules = parts.indexOf("node_modules");
  if (modules < 0) return "running from a source checkout";
  if (parts.some((part) => part === "_npx" || part === "dlx" || /^(bunx|dlx)-/.test(part))) return "started by a package runner, which chose the version";
  if (isInside(cwd, parts.slice(0, modules).join(path.sep) || path.sep)) return "installed in this project, which pins its version";
  return undefined;
}

interface State {
  checked?: number;
  latest?: string;
}

function readState(file: string): State {
  try {
    const state = JSON.parse(readFileSync(file, "utf8"));
    return { checked: Number(state.checked) || undefined, latest: typeof state.latest === "string" ? state.latest : undefined };
  } catch {
    return {};
  }
}

function writeState(file: string, state: State) {
  try {
    writeFileSync(`${file}.${process.pid}`, `${JSON.stringify(state)}\n`);
    renameSync(`${file}.${process.pid}`, file);
  } catch {
    // an unwritable cache only means looking up again next time
  }
}

/** npm itself, so that the user's registry, proxy and certificate settings apply. */
function npmCommand(): { command: string; args: string[] } {
  const bin = path.dirname(process.execPath);
  const scripts = [path.join(bin, "node_modules/npm/bin/npm-cli.js"), path.join(bin, "../lib/node_modules/npm/bin/npm-cli.js")];
  const script = scripts.find((file) => existsSync(file));
  if (script) return { command: process.execPath, args: [script] };
  return { command: process.platform === "win32" ? "npm.cmd" : "npm", args: [] };
}

function npm(args: string[], options: { cwd?: string; timeout: number; signal?: AbortSignal }): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const { command, args: prefix } = npmCommand();
  return new Promise((resolve, reject) => {
    // The arguments are fixed words and a version number, so the shell that npm.cmd needs can quote nothing wrong.
    const child = spawn(command, [...prefix, ...args, "--no-update-notifier", "--no-audit", "--no-fund"], {
      cwd: options.cwd, timeout: options.timeout, signal: options.signal, shell: command === "npm.cmd",
      stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-4000); });
    child.on("error", reject);
    child.on("close", (code) => resolve({ ok: code === 0, stdout, stderr }));
  });
}

/** The version the `latest` tag points at on the registry. */
export async function latestRelease(signal?: AbortSignal): Promise<string | undefined> {
  const { ok, stdout } = await npm(["view", "drawcast@latest", "version", "--prefer-online", "--fetch-retries=0"], { timeout: 15_000, signal });
  const version = stdout.trim();
  return ok && isRelease(version) ? version : undefined;
}

const cliAt = (prefix: string) => path.join(prefix, "node_modules", "drawcast", "dist", "cli.js");

/** Installs a release into `dir/<version>` and returns its CLI. A concurrent install of the same version is fine. */
export async function installRelease(version: string, dir: string, signal?: AbortSignal): Promise<string> {
  const target = path.join(dir, version);
  await mkdir(dir, { recursive: true });
  const staging = await mkdtemp(path.join(dir, `.install-${version}-`));
  try {
    await writeFile(path.join(staging, "package.json"), '{ "private": true }\n');
    const { ok, stderr } = await npm(["install", `drawcast@${version}`, "--global=false", "--omit=dev", "--loglevel=error"], { cwd: staging, timeout: 10 * 60_000, signal });
    signal?.throwIfAborted();
    if (!ok || !existsSync(cliAt(staging))) throw new Error(`npm install drawcast@${version} failed${stderr.trim() ? `:\n${stderr.trim()}` : "."}`);
    try {
      await rename(staging, target);
    } catch (error) {
      if (!existsSync(cliAt(target))) throw error;
    }
    return cliAt(target);
  } finally {
    await rm(staging, { recursive: true, force: true, maxRetries: 4 });
  }
}

/** Keeps the two newest releases, so a run that started on the previous one can finish, and drops abandoned installs. */
function prune(dir: string, now: number) {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  const releases = entries.filter(isRelease).sort((a, b) => (isNewer(a, b) ? -1 : isNewer(b, a) ? 1 : 0));
  const abandoned = entries.filter((entry) => {
    try {
      return entry.startsWith(".install-") && now - statSync(path.join(dir, entry)).mtimeMs > 24 * HOUR;
    } catch {
      return false;
    }
  });
  for (const entry of [...releases.slice(2), ...abandoned]) rmSync(path.join(dir, entry), { recursive: true, force: true, maxRetries: 4 });
}

export interface UpdateOptions {
  root: string;
  version: string;
  /** Look up the registry even if it was asked within the hour. */
  fresh?: boolean;
  log: (line: string) => void;
  signal?: AbortSignal;
  dir?: string;
  env?: Env;
  cwd?: string;
  now?: number;
  lookup?: (signal?: AbortSignal) => Promise<string | undefined>;
  install?: (version: string, dir: string, signal?: AbortSignal) => Promise<string>;
}

/**
 * The CLI of a newer release to run in place of this one, installed first when needed, or undefined to
 * carry on with this one. The registry is asked at most once an hour unless `fresh` is set. A failed
 * install is tried again at the next lookup rather than on every run.
 */
export async function newerCli(options: UpdateOptions): Promise<string | undefined> {
  const { root, version, log, signal, env = process.env, cwd = process.cwd(), now = Date.now() } = options;
  // An older drawcast that started this one has just looked.
  if (env.DRAWCAST_UPDATED_FROM || keepsVersion(root, version, env, cwd)) return undefined;
  const dir = options.dir ?? path.join(cacheDir(), "cli");
  const stateFile = path.join(dir, "latest.json");
  const state = readState(stateFile);
  let latest = state.latest;
  let looked = false;
  if (options.fresh || !(state.checked && now >= state.checked && now - state.checked < HOUR)) {
    // Offline or without npm, carry on with what is installed and look again in an hour.
    const found = await (options.lookup ?? latestRelease)(signal).catch((error: unknown) => {
      if (signal?.aborted) throw error;
      return undefined;
    });
    looked = found !== undefined;
    latest = found ?? state.latest;
    await mkdir(dir, { recursive: true }).catch(() => undefined);
    writeState(stateFile, { checked: now, latest });
  }
  if (!latest || !isNewer(latest, version)) return undefined;
  const cli = cliAt(path.join(dir, latest));
  if (existsSync(cli)) return cli;
  if (!looked) return undefined;
  log(`drawcast: updating from ${version} to ${latest} (set DRAWCAST_NO_UPDATE=1 to keep ${version})`);
  try {
    const installed = await (options.install ?? installRelease)(latest, dir, signal);
    prune(dir, now);
    return installed;
  } catch (error) {
    signal?.throwIfAborted();
    log(`drawcast: could not update to ${latest}, continuing with ${version}: ${error instanceof Error ? error.message : error}`);
    return undefined;
  }
}

/** Runs another drawcast CLI with these arguments and resolves to its exit code. */
export function runCli(cli: string, args: string[], version: string, signal?: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...process.execArgv, cli, ...args], {
      stdio: "inherit",
      env: { ...process.env, DRAWCAST_UPDATED_FROM: version },
    });
    // Ctrl+C reaches the whole process group; this is for a signal sent to this process alone.
    const stop = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", stop, { once: true });
    child.on("error", reject);
    child.on("exit", (code, name) => {
      signal?.removeEventListener("abort", stop);
      resolve(code ?? 128 + (name ? os.constants.signals[name] ?? 0 : 0));
    });
  });
}

/** Where agents keep skills: the folders that skills.sh installs to and links from, then this project's. */
export function skillDirs(env: Env = process.env, home = os.homedir(), cwd = process.cwd()): string[] {
  const config = env.XDG_CONFIG_HOME?.trim() || path.join(home, ".config");
  const user = [
    path.join(home, ".agents"),
    env.CLAUDE_CONFIG_DIR?.trim() || path.join(home, ".claude"),
    env.CODEX_HOME?.trim() || path.join(home, ".codex"),
    path.join(config, "agents"),
    path.join(config, "opencode"),
    path.join(home, ".cursor"),
    path.join(home, ".gemini"),
    path.join(home, ".copilot"),
  ];
  const project: string[] = [];
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    project.push(path.join(dir, ".agents"), path.join(dir, ".claude"));
    if (path.dirname(dir) === dir) break;
  }
  return [...user, ...project].map((dir) => path.join(dir, "skills", "drawcast"));
}

/** The `name` and `metadata.version` fields of a SKILL.md. */
export function skillInfo(text: string): { name?: string; version?: string } {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  const field = (pattern: RegExp) => pattern.exec(front)?.[1];
  return { name: field(/^name:\s*["']?([^"'\s]+)/m), version: field(/^metadata:[^\S\r\n]*\r?\n(?:[ \t]+.*\r?\n)*?[ \t]+version:\s*["']?([^"'\s]+)/m) };
}

const tilde = (dir: string, home: string) => (isInside(dir, home) ? path.join("~", path.relative(home, dir)) : dir);

export interface RefreshOptions {
  env?: Env;
  dirs?: string[];
  home?: string;
}

/**
 * Brings every installed copy of the drawcast skill up to the one in the package at `root`, and never back
 * to an older release. A source checkout, and copies kept by a package or a drawcast checkout, are left
 * alone. Returns the folders updated.
 */
export function refreshSkills(root: string, version: string, log: (line: string) => void, options: RefreshOptions = {}): string[] {
  const { env = process.env, home = os.homedir() } = options;
  if (isSet(env.DRAWCAST_NO_UPDATE) || !isRelease(version) || !root.split(/[\\/]/).includes("node_modules")) return [];
  const dirs = options.dirs ?? skillDirs(env, home);
  const source = path.join(root, "skills", "drawcast");
  let files: string[];
  try {
    files = readdirSync(source).filter((file) => statSync(path.join(source, file)).isFile());
  } catch {
    return [];
  }
  const updated: string[] = [];
  const seen = new Set<string>();
  for (const dir of dirs) {
    let real: string;
    try {
      real = realpathSync(dir);
    } catch {
      continue;
    }
    if (seen.has(real)) continue;
    seen.add(real);
    if (real.split(/[\\/]/).includes("node_modules") || isInside(real, root)) continue;
    try {
      if (JSON.parse(readFileSync(path.join(real, "../../package.json"), "utf8")).name === "drawcast") continue;
    } catch {
      // not a drawcast checkout
    }
    let installed: { name?: string; version?: string };
    try {
      installed = skillInfo(readFileSync(path.join(real, "SKILL.md"), "utf8"));
    } catch {
      continue;
    }
    if (installed.name !== "drawcast" || (installed.version && !isNewer(version, installed.version))) continue;
    try {
      for (const file of files) {
        const target = path.join(real, file);
        writeFileSync(`${target}.${process.pid}`, readFileSync(path.join(source, file)));
        renameSync(`${target}.${process.pid}`, target);
      }
      updated.push(dir);
      log(`drawcast: updated the skill in ${tilde(dir, home)} to ${version}`);
    } catch (error) {
      log(`drawcast: could not update the skill in ${tilde(dir, home)}: ${error instanceof Error ? error.message : error}`);
    }
  }
  return updated;
}

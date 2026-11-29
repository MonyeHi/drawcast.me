/** Finding the Chromium-family browser to render in. Drawcast uses one that is installed and never downloads one. */
import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";

function installedBrowsers(): string[] {
  const env = process.env;
  if (process.platform === "win32") {
    const roots = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter((r): r is string => !!r);
    return roots.flatMap((r) => [path.join(r, "Google/Chrome/Application/chrome.exe"), path.join(r, "Microsoft/Edge/Application/msedge.exe")]);
  }
  if (process.platform === "darwin") {
    return ["Google Chrome", "Chromium", "Microsoft Edge"].map((app) => `/Applications/${app}.app/Contents/MacOS/${app}`);
  }
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"];
  return (env.PATH ?? "").split(path.delimiter).flatMap((dir) => names.map((n) => path.join(dir, n)));
}

/** The browser to render in: DRAWCAST_BROWSER, else an installed Chrome, Chromium or Edge, else null. */
export function findBrowser(): string | null {
  const chosen = process.env.DRAWCAST_BROWSER;
  if (chosen) {
    if (!isExecutable(chosen)) throw new Error(`DRAWCAST_BROWSER points at ${chosen}, which is missing or is not an executable file.`);
    return path.resolve(chosen);
  }
  return installedBrowsers().find(isExecutable) ?? null;
}

function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

export async function launchBrowser(signal?: AbortSignal): Promise<Browser> {
  signal?.throwIfAborted();
  const executablePath = findBrowser();
  if (!executablePath) {
    throw new Error(
      "No browser to render in. Install Chrome, Chromium or Edge, or set DRAWCAST_BROWSER to a Chromium-based browser. " +
      "To download one, run `npx @puppeteer/browsers install chrome-headless-shell@stable` and set DRAWCAST_BROWSER to the path it prints.",
    );
  }
  return puppeteer.launch({
    executablePath,
    headless: true,
    ...(signal && { signal, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false }),
    // The page only ever loads drawcast's own files from localhost. Containers and CI runners often
    // cannot use Chrome's sandbox, so it is off when running as root.
    args: ["--hide-scrollbars", "--force-color-profile=srgb", "--font-render-hinting=none", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])],
  });
}

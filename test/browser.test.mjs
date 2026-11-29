import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { findBrowser, launchBrowser } from "../src/render/browser.ts";

/** Points every place a browser is looked for at an empty folder, for the length of the test. */
function noBrowsers(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "drawcast-browser-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const key of ["DRAWCAST_BROWSER", "PATH", "PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"]) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
    process.env[key] = dir;
  }
  delete process.env.DRAWCAST_BROWSER;
  return dir;
}

test("DRAWCAST_BROWSER names the browser, and must be an executable file", (t) => {
  const dir = noBrowsers(t);
  const browser = path.join(dir, process.platform === "win32" ? "chrome.exe" : "chrome");
  writeFileSync(browser, "", { mode: 0o755 });
  process.env.DRAWCAST_BROWSER = browser;
  assert.equal(findBrowser(), browser);
  process.env.DRAWCAST_BROWSER = path.join(dir, "missing");
  assert.throws(() => findBrowser(), /DRAWCAST_BROWSER points at .*missing/);
});

test("without a browser, rendering says how to get one instead of downloading", async (t) => {
  noBrowsers(t);
  if (process.platform === "darwin" && findBrowser()) return t.skip("A browser in /Applications takes precedence on this Mac.");
  t.mock.method(globalThis, "fetch", () => assert.fail("browser discovery contacted the network"));
  assert.equal(findBrowser(), null);
  await assert.rejects(launchBrowser(), (error) => {
    assert.match(error.message, /Install Chrome, Chromium or Edge, or set DRAWCAST_BROWSER/);
    assert.match(error.message, /npx @puppeteer\/browsers install chrome-headless-shell@stable/);
    return true;
  });
});

test("cancelling a browser closes its process without installing process signal handlers", async (t) => {
  if (!findBrowser()) return t.skip("requires an installed browser");
  const controller = new AbortController();
  const before = ["SIGINT", "SIGTERM"].map((event) => process.listenerCount(event));
  const browser = await launchBrowser(controller.signal);
  try {
    assert.deepEqual(["SIGINT", "SIGTERM"].map((event) => process.listenerCount(event)), before);
    const stopped = once(browser.process(), "exit");
    controller.abort();
    await stopped;
  } finally {
    await browser.close();
  }
  await assert.rejects(launchBrowser(controller.signal), { name: "AbortError" });
});

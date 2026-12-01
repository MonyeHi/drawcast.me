/**
 * The player as an app inside a chat (MCP Apps, or ChatGPT's Apps SDK). The MCP server checks the script and
 * sends what `prepare` needs in the tool result's `_meta.drawcast`; this page plays it on a canvas, silently,
 * with the narration as captions and each sentence timed by estimate.
 */
import "./main.ts";
import { estimateNarration } from "../narration/timing.ts";
import type { PlayerApi, PrepareRequest } from "./main.ts";

declare const drawcast: PlayerApi;

const PROTOCOL_VERSION = "2026-01-26";

const root = document.getElementById("drawcast") ?? document.body;
root.innerHTML = `
  <div class="dc-stage"><p class="dc-status">Waiting for the script…</p></div>
  <div class="dc-controls" hidden>
    <button class="dc-play" type="button" aria-label="Pause">❚❚</button>
    <input class="dc-seek" type="range" min="0" max="1000" value="0" aria-label="Position">
    <span class="dc-time">0:00 / 0:00</span>
  </div>`;
const stage = root.querySelector<HTMLDivElement>(".dc-stage")!;
const caption = document.createElement("p");
caption.className = "dc-caption";
const status = root.querySelector<HTMLParagraphElement>(".dc-status")!;
const controls = root.querySelector<HTMLDivElement>(".dc-controls")!;
const playButton = root.querySelector<HTMLButtonElement>(".dc-play")!;
const seek = root.querySelector<HTMLInputElement>(".dc-seek")!;
const time = root.querySelector<HTMLSpanElement>(".dc-time")!;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ---- playback ----

let duration = 0;
/** Where playback is, in seconds of the script. */
let position = 0;
/** performance.now() at which position 0 would have been, while playing; null while paused. */
let startedAt: number | null = null;
let painting = false;
/** A frame asked for while one was being painted. */
let wanted: number | null = null;
let loaded: string | null = null;

async function paintAt(t: number) {
  if (painting) {
    wanted = t;
    return;
  }
  painting = true;
  try {
    const text = await drawcast.show(t);
    caption.textContent = text ?? "";
    caption.hidden = !text;
  } finally {
    painting = false;
  }
  if (wanted !== null) {
    const next = wanted;
    wanted = null;
    void paintAt(next);
  }
}

function setPlaying(playing: boolean) {
  if (playing && position >= duration) position = 0;
  startedAt = playing ? performance.now() - position * 1000 : null;
  playButton.textContent = playing ? "❚❚" : "▶";
  playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
  if (playing) requestAnimationFrame(tick);
}

function showPosition() {
  seek.value = String(duration ? Math.round((position / duration) * 1000) : 0);
  time.textContent = `${clock(position)} / ${clock(duration)}`;
}

function tick(now: number) {
  if (startedAt === null) return;
  position = Math.min(duration, (now - startedAt) / 1000);
  showPosition();
  if (!painting) void paintAt(position);
  if (position >= duration) setPlaying(false);
  else requestAnimationFrame(tick);
}

playButton.addEventListener("click", () => setPlaying(startedAt === null));
seek.addEventListener("input", () => {
  position = (Number(seek.value) / 1000) * duration;
  if (startedAt !== null) startedAt = performance.now() - position * 1000;
  showPosition();
  void paintAt(position);
});
document.addEventListener("keydown", (e) => {
  if (e.key === " " && e.target === document.body) {
    e.preventDefault();
    playButton.click();
  }
});

async function play(request: PrepareRequest) {
  const key = JSON.stringify(request);
  if (key === loaded) return;
  loaded = key;
  setPlaying(false);
  status.textContent = "Drawing…";
  try {
    await drawcast.prepare(request);
    const narration = estimateNarration(request.script);
    const captions = request.script.captions !== false;
    const schedule = drawcast.load(narration.steps.map((step) => step && (captions ? step : { ...step, captions: [] })));
    duration = schedule.duration;
    const canvas = drawcast.canvas();
    canvas.className = "dc-canvas";
    stage.replaceChildren(canvas, caption);
    controls.hidden = false;
    position = 0;
    showPosition();
    await paintAt(0);
    setPlaying(true);
  } catch (e) {
    loaded = null;
    stage.replaceChildren(status);
    status.textContent = `Could not draw this script: ${(e as Error)?.message ?? e}`;
  }
  reportSize();
}

/** The payload in a tool result, wherever the host put it. */
function payload(result: unknown): PrepareRequest | null {
  const r = result as { _meta?: { drawcast?: PrepareRequest }; drawcast?: PrepareRequest } | null | undefined;
  return r?._meta?.drawcast ?? r?.drawcast ?? null;
}

// ---- ChatGPT (window.openai) ----

interface OpenAiGlobals {
  toolResponseMetadata?: { drawcast?: PrepareRequest } | null;
}
const openai = () => (window as unknown as { openai?: OpenAiGlobals }).openai;

function fromOpenAi() {
  const request = openai()?.toolResponseMetadata?.drawcast;
  if (request) void play(request);
}
window.addEventListener("openai:set_globals", fromOpenAi);

// ---- MCP Apps (JSON-RPC over postMessage with the host) ----

let nextId = 1;
const pending = new Map<number, (result: unknown) => void>();

function send(message: object) {
  window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
}

function request(method: string, params: object): Promise<unknown> {
  const id = nextId++;
  send({ id, method, params });
  return new Promise((resolve) => pending.set(id, resolve));
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  const m = event.data as { jsonrpc?: string; id?: number; method?: string; params?: unknown; result?: unknown; error?: unknown };
  if (m?.jsonrpc !== "2.0") return;
  if (m.method === undefined && m.id !== undefined) {
    pending.get(m.id)?.(m.result ?? m.error);
    pending.delete(m.id);
    return;
  }
  if (m.method === "ui/notifications/tool-result") {
    const request = payload(m.params);
    if (request) void play(request);
    return;
  }
  // requests from the host get an empty answer: teardown needs no cleanup, and a ping only wants a reply
  if (m.id !== undefined && m.method) send({ id: m.id, result: {} });
});

let lastHeight = 0;
function reportSize() {
  const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
  if (height === lastHeight) return;
  lastHeight = height;
  send({ method: "ui/notifications/size-changed", params: { height } });
}
new ResizeObserver(reportSize).observe(document.documentElement);

if (openai()) fromOpenAi();
else {
  void request("ui/initialize", {
    protocolVersion: PROTOCOL_VERSION,
    appInfo: { name: "drawcast", version: "1" },
    appCapabilities: {},
  }).then(() => send({ method: "ui/notifications/initialized", params: {} }));
}


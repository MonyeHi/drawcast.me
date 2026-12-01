/**
 * Drawcast as a remote MCP server whose tool shows the whiteboard in the chat, as an MCP App (Claude and other
 * MCP Apps hosts) or a ChatGPT app. It speaks the stateless subset of Streamable HTTP: each POST carries one
 * JSON-RPC message and gets one JSON answer. It needs no browser: the page in the chat does the drawing,
 * loading the player from `playerBase`.
 */
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { packageRoot } from "../paths.ts";
import { preparePreview } from "./prepare.ts";

/** Set by the site build (scripts/build-site.mjs), which has no docs folder or package.json beside the function. */
declare const DRAWCAST_DOCS: Record<string, string> | undefined;
declare const DRAWCAST_VERSION: string | undefined;
const embeddedDocs = typeof DRAWCAST_DOCS === "undefined" ? undefined : DRAWCAST_DOCS;
const embeddedVersion = typeof DRAWCAST_VERSION === "undefined" ? undefined : DRAWCAST_VERSION;

export interface McpOptions {
  /** Where the player's files (`dist/player`) are served, ending in "/". The chat page loads them from there. */
  playerBase: string;
  /** The folder with guide.md, format.md and mcp.md. Defaults to the package's docs. */
  docsDir?: string;
  /** Defaults to the package's version. */
  version?: string;
}

/** Versions that start with an `initialize` handshake. */
const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
/** Versions without a handshake, where every request names its version in `_meta` (and the MCP-Protocol-Version header). */
const MODERN_VERSIONS = ["2026-07-28"];
const VERSION_KEY = "io.modelcontextprotocol/protocolVersion";
const APP_URI = "ui://drawcast/player.html";
const CHATGPT_URI = "ui://drawcast/player-chatgpt.html";
const APP_MIME = "text/html;profile=mcp-app";
const CHATGPT_MIME = "text/html+skybridge";
export const TOPICS = ["practice", "script", "pie", "plots", "math", "elements", "actions", "layout", "full"];

type Json = Record<string, unknown>;
interface Message {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Json;
}

class RpcError extends Error {
  code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

const SCRIPT_SCHEMA = {
  type: "object",
  description: 'A Drawcast script: {"drawcast": 1, "steps": [{"say": "...", "do": [...]}]}. Read the guide for the format.',
  properties: { drawcast: { type: "number", const: 1 }, steps: { type: "array", items: { type: "object" } } },
  required: ["drawcast", "steps"],
  additionalProperties: true,
};

function playerPage(base: string): string {
  const quoted = JSON.stringify(base).replace(/</g, "\\u003c");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  html, body { margin: 0; background: transparent; font: 14px system-ui, sans-serif; color: #1e1e1e; }
  #drawcast { max-width: 960px; margin: 0 auto; }
  .dc-stage { position: relative; aspect-ratio: 16 / 9; background: #fff; border-radius: 10px; overflow: hidden; border: 1px solid rgba(0,0,0,.1); display: flex; align-items: center; justify-content: center; }
  .dc-canvas { display: block; width: 100%; height: 100%; object-fit: contain; }
  .dc-stage { container-type: inline-size; }
  .dc-caption { position: absolute; left: 50%; bottom: 2.6%; transform: translateX(-50%); max-width: 78%; margin: 0; padding: .35em .8em; border-radius: .45em; background: rgba(20,20,24,.82); color: #fff; text-align: center; font: 500 clamp(12px, 2.3cqw, 22px)/1.4 Nunito, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif; }
  .dc-caption[hidden] { display: none; }
  .dc-status { margin: 0; padding: 16px; color: #666; text-align: center; }
  .dc-controls { display: flex; align-items: center; gap: 10px; padding: 8px 2px 2px; }
  .dc-controls[hidden] { display: none; }
  .dc-play { width: 34px; height: 30px; border: 1px solid rgba(0,0,0,.15); border-radius: 6px; background: #fff; cursor: pointer; font-size: 13px; }
  .dc-sound { width: 34px; height: 30px; border: 1px solid rgba(0,0,0,.15); border-radius: 6px; background: #fff; cursor: pointer; font-size: 14px; }
  .dc-sound[hidden] { display: none; }
  .dc-seek { flex: 1; accent-color: #1971c2; }
  .dc-time { font-variant-numeric: tabular-nums; color: #555; min-width: 84px; text-align: right; }
  @media (prefers-color-scheme: dark) {
    body { color: #ddd; }
    .dc-play, .dc-sound { background: #2a2a2a; color: #eee; border-color: rgba(255,255,255,.2); }
    .dc-time { color: #aaa; }
  }
</style>
<script>window.EXCALIDRAW_ASSET_PATH = ${quoted};</script>
<script type="module" src=${JSON.stringify(new URL("live.js", base).href)}></script>
</head>
<body><div id="drawcast"></div></body>
</html>
`;
}

export function createMcpHandler(options: McpOptions): (request: Request) => Promise<Response> {
  const base = options.playerBase.endsWith("/") ? options.playerBase : `${options.playerBase}/`;
  const origin = new URL(base).origin;
  const page = playerPage(base);
  const docsDir = options.docsDir ?? path.join(packageRoot, "docs");
  const version = options.version ?? embeddedVersion ?? JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8")).version;
  const docs = new Map<string, Promise<string>>();
  const doc = (name: string) => {
    if (!docs.has(name)) {
      const text = !options.docsDir && embeddedDocs?.[name] !== undefined ? Promise.resolve(embeddedDocs[name]) : readFile(path.join(docsDir, name), "utf8");
      docs.set(name, text.then((t) => t.replace(/\r\n/g, "\n")));
    }
    return docs.get(name)!;
  };

  async function guide(topics: unknown): Promise<string> {
    // a model sometimes sends one topic as a string, or several in one comma-separated string
    const given = typeof topics === "string" ? topics.split(/[\s,]+/).filter(Boolean) : Array.isArray(topics) ? topics : [];
    if (topics !== undefined && topics !== null && typeof topics !== "string" && !Array.isArray(topics)) {
      throw new RpcError(-32602, `"topics" must be a list of topic names, e.g. ["plots", "math"].`);
    }
    const list = given.map(String).map((t) => t.toLowerCase());
    for (const topic of list) if (!TOPICS.includes(topic)) throw new RpcError(-32602, `Unknown guide topic "${topic}". Choose from ${TOPICS.join(", ")}.`);
    if (!list.length) {
      const quick = await doc("guide.md");
      const practice = quick.indexOf("**Practice.**");
      return `${await doc("mcp.md")}${practice >= 0 ? quick.slice(practice) : quick}`;
    }
    const format = await doc("format.md");
    if (list.includes("full")) return format;
    const sections = format.split(/(?=^## )/m);
    return list.map((topic) => {
      const section = sections.find((s) => s.slice(0, s.indexOf("\n")).toLowerCase() === `## ${topic}`);
      if (!section) throw new Error(`Guide section "${topic}" is missing.`);
      return section.trimEnd();
    }).join("\n\n");
  }

  const tools = [
    {
      name: "read_drawcast_guide",
      title: "Read the Drawcast guide",
      description: "How to write a Drawcast whiteboard script. Call it with no topics before writing the first script in a conversation, and with topics for more detail.",
      inputSchema: {
        type: "object",
        properties: { topics: { type: "array", items: { type: "string", enum: TOPICS }, description: "Sections of the format reference. Leave out for the quick start." } },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    {
      name: "show_drawcast",
      title: "Show a whiteboard animation",
      description: "Check a Drawcast script and play it in the chat as an animated whiteboard: the diagram is drawn step by step with each step's sentences as captions. Use it to explain how something works. Read the guide first.",
      inputSchema: { type: "object", properties: { script: SCRIPT_SCHEMA }, required: ["script"], additionalProperties: false },
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: {
        ui: { resourceUri: APP_URI },
        "ui/resourceUri": APP_URI,
        "openai/outputTemplate": CHATGPT_URI,
        "openai/toolInvocation/invoking": "Drawing the whiteboard…",
        "openai/toolInvocation/invoked": "Whiteboard ready",
      },
    },
  ];

  const csp = { connectDomains: [origin], resourceDomains: [origin] };
  const resources = [
    { uri: APP_URI, name: "drawcast-player", title: "Drawcast player", mimeType: APP_MIME, _meta: { ui: { csp, prefersBorder: false } } },
    {
      uri: CHATGPT_URI, name: "drawcast-player-chatgpt", title: "Drawcast player (ChatGPT)", mimeType: CHATGPT_MIME,
      _meta: { "openai/widgetCSP": { connect_domains: [origin], resource_domains: [origin] }, "openai/widgetPrefersBorder": false },
    },
  ];

  async function callTool(name: unknown, args: Json): Promise<Json> {
    if (name === "read_drawcast_guide") {
      try {
        return { content: [{ type: "text", text: await guide(args.topics) }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: (e as Error).message }] };
      }
    }
    if (name === "show_drawcast") {
      let script = args.script;
      if (typeof script === "string") {
        try {
          script = JSON.parse(script);
        } catch (e) {
          return { isError: true, content: [{ type: "text", text: `"script" is not valid JSON: ${(e as Error).message}` }] };
        }
      }
      const { report, request } = await preparePreview(script);
      const warnings = report.warnings.map((w) => `warning  ${w}`);
      if (!request) {
        const lines = [...report.errors.map((e) => `error    ${e}`), ...warnings];
        return { isError: true, content: [{ type: "text", text: `The script has ${report.errors.length} error(s). Fix them and call show_drawcast again.\n${lines.join("\n")}` }] };
      }
      const steps = request.script.steps.length;
      const text = [`Playing the whiteboard in the chat (${steps} step${steps === 1 ? "" : "s"}).`, ...warnings].join("\n");
      return { content: [{ type: "text", text }], _meta: { drawcast: request } };
    }
    throw new RpcError(-32602, `Unknown tool ${JSON.stringify(name)}.`);
  }

  const capabilities = { tools: {}, resources: {} };
  const instructions = "Drawcast draws an animated whiteboard in the chat to explain how something works. Call read_drawcast_guide before writing a script, then show_drawcast.";

  async function answer(m: Message): Promise<Json> {
    const params = m.params ?? {};
    switch (m.method) {
      case "server/discover":
        return {
          supportedVersions: [...MODERN_VERSIONS, ...PROTOCOL_VERSIONS],
          capabilities,
          instructions,
          ttlMs: 3_600_000,
          cacheScope: "public",
          _meta: { "io.modelcontextprotocol/serverInfo": { name: "drawcast", title: "Drawcast", version } },
        };
      case "initialize": {
        const asked = String(params.protocolVersion ?? "");
        return {
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities,
          serverInfo: { name: "drawcast", title: "Drawcast", version },
          instructions,
        };
      }
      case "ping":
        return {};
      case "tools/list":
        return { tools };
      case "tools/call":
        return callTool(params.name, (params.arguments ?? {}) as Json);
      case "resources/list":
        return { resources };
      case "resources/templates/list":
        return { resourceTemplates: [] };
      case "resources/read": {
        const resource = resources.find((r) => r.uri === params.uri);
        if (!resource) throw new RpcError(-32002, `Resource not found: ${params.uri}`);
        return { contents: [{ uri: resource.uri, mimeType: resource.mimeType, text: page, _meta: resource._meta }] };
      }
      default:
        throw new RpcError(-32601, `Method not found: ${m.method}`);
    }
  }

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  return async (request) => {
    if (request.method !== "POST") return new Response("Drawcast MCP server: POST JSON-RPC messages here.", { status: 405, headers: { allow: "POST" } });
    let m: Message;
    try {
      m = await request.json();
    } catch {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
    }
    if (Array.isArray(m) || typeof m !== "object" || m === null || m.jsonrpc !== "2.0") {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Send one JSON-RPC 2.0 message per request." } }, 400);
    }
    // notifications and responses need no answer
    if (m.id === undefined || m.method === undefined) return new Response(null, { status: 202 });
    // A modern request names its version on itself; a legacy one relies on the initialize handshake.
    const named = (m.params?._meta as Json | undefined)?.[VERSION_KEY];
    const header = request.headers.get("mcp-protocol-version");
    const modern = named !== undefined || m.method === "server/discover";
    if (modern) {
      const asked = String(named ?? header ?? "");
      if (named !== undefined && header !== null && header !== named) {
        return json({ jsonrpc: "2.0", id: m.id, error: { code: -32020, message: `The MCP-Protocol-Version header (${header}) does not match _meta (${named}).` } }, 400);
      }
      if (asked && !MODERN_VERSIONS.includes(asked) && !(m.method === "server/discover" && PROTOCOL_VERSIONS.includes(asked))) {
        return json({ jsonrpc: "2.0", id: m.id, error: { code: -32022, message: "Unsupported protocol version", data: { supported: [...MODERN_VERSIONS, ...PROTOCOL_VERSIONS], requested: asked } } }, 400);
      }
    }
    try {
      const result = await answer(m);
      return json({ jsonrpc: "2.0", id: m.id, result: modern ? { resultType: "complete", ...result } : result });
    } catch (e) {
      const code = e instanceof RpcError ? e.code : -32603;
      return json({ jsonrpc: "2.0", id: m.id, error: { code, message: (e as Error)?.message ?? String(e) } }, modern && code === -32601 ? 404 : 200);
    }
  };
}

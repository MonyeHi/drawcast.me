/** `drawcast mcp`: the MCP server and the player's files from one local HTTP server. */
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { packageRoot } from "../paths.ts";
import { createMcpHandler } from "./server.ts";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
};

export interface ServeOptions {
  port: number;
  /** The address the chat reaches this server at, e.g. a tunnel's https URL. Defaults to http://localhost:<port>. */
  publicUrl?: string;
  version: string;
  signal: AbortSignal;
  log: (line: string) => void;
}

async function toRequest(req: IncomingMessage, origin: string): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks);
  return new Request(new URL(req.url ?? "/", origin), { method: req.method, headers, body });
}

async function sendResponse(res: ServerResponse, response: Response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

export async function serveMcp(o: ServeOptions): Promise<void> {
  const publicUrl = (o.publicUrl ?? `http://localhost:${o.port}`).replace(/\/+$/, "");
  const playerRoot = path.join(packageRoot, "dist", "player");
  const handle = createMcpHandler({ playerBase: `${publicUrl}/player/`, docsDir: path.join(packageRoot, "docs"), version: o.version });
  const server = createServer(async (req, res) => {
    // the chat's page lives on another origin and loads the player as module scripts and fonts
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "*");
    res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    // a chat page loading from this machine during development asks first (Private Network Access)
    res.setHeader("access-control-allow-private-network", "true");
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "OPTIONS") return void res.writeHead(204).end();
      if (url.pathname === "/mcp") {
        const request = await toRequest(req, publicUrl);
        const body = req.method === "POST" ? await request.clone().text() : "";
        let method = req.method ?? "";
        try {
          method = JSON.parse(body).method ?? "response";
        } catch {
          /* not JSON: the handler answers that */
        }
        const response = await handle(request);
        o.log(`${new Date().toISOString().slice(11, 19)} ${method} ${response.status}`);
        return await sendResponse(res, response);
      }
      if (url.pathname.startsWith("/player/") && (req.method === "GET" || req.method === "HEAD")) {
        const file = path.join(playerRoot, decodeURIComponent(url.pathname.slice("/player/".length)));
        const relative = path.relative(playerRoot, file);
        if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return void res.writeHead(404).end();
        const body = await readFile(file);
        if (!/\.woff2$|chunk-/.test(file)) o.log(`${new Date().toISOString().slice(11, 19)} GET ${url.pathname} from ${req.headers.origin ?? "-"}`);
        return void res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" }).end(req.method === "HEAD" ? undefined : body);
      }
      res.writeHead(404).end();
    } catch (e) {
      if (!res.headersSent) res.writeHead((e as NodeJS.ErrnoException)?.code === "ENOENT" ? 404 : 500);
      res.end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(o.port, resolve);
  });
  o.log(`Drawcast MCP server at ${publicUrl}/mcp (player at ${publicUrl}/player/)`);
  if (!o.publicUrl) o.log("Chat apps can't reach localhost: expose this port over https and pass that address with --public-url.");
  await new Promise<void>((resolve) => {
    if (o.signal.aborted) return resolve();
    o.signal.addEventListener("abort", () => resolve(), { once: true });
  });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeAllConnections();
}

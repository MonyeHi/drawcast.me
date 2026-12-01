/**
 * The MCP endpoint drawcast.me serves at /mcp (site/api/mcp.js). The chat loads the player from the same site,
 * at /player/, so a preview deployment points at its own copy.
 */
import { createMcpHandler } from "./server.ts";

const handlers = new Map<string, (request: Request) => Promise<Response>>();

/** The address the request reached, as the platform in front of the function reports it. */
function siteOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  return `${proto}://${host}`;
}

export function handle(request: Request): Promise<Response> {
  const origin = siteOrigin(request);
  let handler = handlers.get(origin);
  if (!handler) {
    // a deployment is reached under a few names (production, preview URLs); keep the map small regardless
    if (handlers.size >= 16) handlers.clear();
    handler = createMcpHandler({ playerBase: `${origin}/player/` });
    handlers.set(origin, handler);
  }
  return handler(request);
}

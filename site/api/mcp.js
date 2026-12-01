// The MCP server at https://drawcast.me/mcp (vercel.json rewrites /mcp here). scripts/build-site.mjs bundles it
// from src/mcp into _lib during the deployment's build.
import { handle } from "./_lib/drawcast-mcp.js";

export const POST = handle;
export const GET = handle;

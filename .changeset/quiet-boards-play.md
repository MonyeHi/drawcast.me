---
"drawcast": minor
---

Add `drawcast mcp`, a remote MCP server that plays a script as an animated whiteboard inside a chat. It works as an MCP App (Claude and other MCP Apps hosts) and as a ChatGPT app, needs no browser on the server, and plays without narration: each step's `say` shows as captions, timed by estimate. The same server is exported as a request handler from `drawcast/mcp` for serverless hosting.

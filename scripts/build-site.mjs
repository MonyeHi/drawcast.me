// Builds what drawcast.me serves beyond its static pages, after `npm run build`: the player at /player/ and the
// MCP server behind /mcp (site/api/mcp.js imports the bundle written to site/api/_lib). Run by Vercel.
import { cp, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(root, "site");
const { version } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));

const player = path.join(site, "public", "player");
await rm(player, { recursive: true, force: true });
await cp(path.join(root, "dist", "player"), player, { recursive: true });

// The function has no docs folder beside it, so the guide goes inside the bundle.
const docs = {};
for (const name of ["guide.md", "format.md", "mcp.md", "structures.md"]) docs[name] = await readFile(path.join(root, "docs", name), "utf8");

// as in scripts/build.mjs: MathJax's SVG output imports its default font even when it is given another
const oneMathFont = {
  name: "one-math-font",
  setup(b) {
    b.onResolve({ filter: /^#default-font\// }, (args) =>
      b.resolve(args.path.replace("#default-font/", "@mathjax/mathjax-tex-font/mjs/"), { kind: args.kind, resolveDir: root }),
    );
  },
};

const lib = path.join(site, "api", "_lib");
await rm(lib, { recursive: true, force: true });
await mkdir(lib, { recursive: true });
await build({
  entryPoints: [path.join(root, "src/mcp/site.ts")],
  outfile: path.join(lib, "drawcast-mcp.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22.12",
  define: { DRAWCAST_DOCS: JSON.stringify(docs), DRAWCAST_VERSION: JSON.stringify(version) },
  plugins: [oneMathFont],
  logLevel: "warning",
});

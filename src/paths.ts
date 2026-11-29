import path from "node:path";
import { fileURLToPath } from "node:url";

/** The installed package: `dist/cli.js` sits one level below it. */
export const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

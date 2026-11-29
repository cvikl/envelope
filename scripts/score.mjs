// Usage: node scripts/score.mjs out/results/<file>.json ...  Prints each file re-scored with and
// without checkDisputeLine. Uses Vite to load the TypeScript sources, so the scoring is the app's own.
import { createServer } from "vite";
import { readFileSync } from "node:fs";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const lib = await server.ssrLoadModule("/scripts/score-lib.ts");
for (const f of process.argv.slice(2)) {
  const data = JSON.parse(readFileSync(f, "utf8"));
  for (const check of [false, true]) console.log(f.split("/").pop(), JSON.stringify(lib.rescore(data, check)));
}
await server.close();

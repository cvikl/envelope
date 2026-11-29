import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";

// Dev server only: lets eval.html save its measurement to out/results/<name>.json. Never part of a build.
type Mw = { middlewares: { use: (path: string, fn: (req: NodeJS.ReadableStream & { method?: string; url?: string }, res: { end: (s: string) => void; statusCode: number }) => void) => void } };
function saveMiddleware(server: Mw) {
    server.middlewares.use("/__save", (req, res) => {
      if (req.method !== "POST") { res.statusCode = 405; res.end("POST only"); return; }
      const name = (req.url ?? "").replace(/[^a-z0-9-]/gi, "") || "result";
      let body = "";
      req.on("data", (c: Buffer) => (body += c));
      req.on("end", () => {
        mkdirSync("out/results", { recursive: true });
        writeFileSync(`out/results/${name}.json`, body);
        res.end("saved");
      });
    });
}
// Dev server and local preview only (the frozen evaluation build): never part of a deployed build.
const saveResults = { name: "envelope-save-results", configureServer: saveMiddleware, configurePreviewServer: saveMiddleware };

export default defineConfig({
  plugins: [react(), saveResults],
  build: {
    target: "es2022",
    // No source maps in the hosted build (the code is public in the repository anyway).
    sourcemap: false,
    rollupOptions: { input: process.env.ENVELOPE_EVAL ? { index: "index.html", eval: "eval.html" } : { index: "index.html" } },
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // Tests use the browser build of the Firebase AI Logic SDK, the one the app ships,
    // because only that build contains the on-device (Chrome) adapter.
    alias: { "@firebase/ai": fileURLToPath(new URL("./node_modules/@firebase/ai/dist/esm/index.esm.js", import.meta.url)) },
    server: { deps: { inline: [/firebase/] } },
  },
} as never);

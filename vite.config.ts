import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  build: {
    target: "es2022",
    sourcemap: true,
    // The evaluation harness (eval.html) is built only for `npm run eval`, never into the app.
    rollupOptions: { input: process.env.ENVELOPE_EVAL ? { index: "index.html", eval: "eval.html" } : { index: "index.html" } },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Tests use the browser build of the Firebase AI Logic SDK, the one the app ships,
    // because only that build contains the on-device (Chrome) adapter.
    alias: { "@firebase/ai": fileURLToPath(new URL("./node_modules/@firebase/ai/dist/esm/index.esm.js", import.meta.url)) },
    server: { deps: { inline: [/firebase/] } },
  },
} as never);

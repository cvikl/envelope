// Copies the text-recognition engine and the English model into public/ocr so the app serves
// them from its own origin (no CDN, no network request when reading a letter).
import { cpSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const out = join(process.cwd(), "public", "ocr");
mkdirSync(join(out, "core"), { recursive: true });
mkdirSync(join(out, "lang"), { recursive: true });

const tess = dirname(require.resolve("tesseract.js/package.json"));
cpSync(join(tess, "dist", "worker.min.js"), join(out, "worker.min.js"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
for (const f of readdirSync(core)) if (/^tesseract-core.*\.(js|wasm)$/.test(f)) cpSync(join(core, f), join(out, "core", f));
const data = dirname(require.resolve("@tesseract.js-data/eng/package.json"));
const model = join(data, "4.0.0_best_int", "eng.traineddata.gz");
const alt = join(data, "4.0.0", "eng.traineddata.gz");
cpSync(existsSync(model) ? model : alt, join(out, "lang", "eng.traineddata.gz"));
console.log("ocr assets ready in public/ocr");

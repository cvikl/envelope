// Text recognition in the browser. Tesseract runs in a Web Worker with the English model and
// the engine served from this app's own origin, so a photographed letter is read without any
// network request. Lines come back with their boxes, which is what tap-to-highlight uses.

import { createWorker, type Worker } from "tesseract.js";
import { numberLines, type Line } from "./core/lines";

let worker: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  if (!worker) {
    const base = `${location.origin}${import.meta.env.BASE_URL}ocr`;
    worker = createWorker("eng", 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: `${base}/core`,
      langPath: `${base}/lang`,
      gzip: true,
      workerBlobURL: false,
    });
  }
  return worker;
}

/** Loads the engine and the English model as soon as the app opens, so reading works offline afterwards. */
export function warmOcr(): Promise<unknown> {
  return getWorker();
}

export async function recognise(image: HTMLCanvasElement | Blob): Promise<{ lines: Line[]; ms: number }> {
  const t0 = performance.now();
  const w = await getWorker();
  const { data } = await w.recognize(image, {}, { blocks: true });
  const raw: { text: string; box: { x0: number; y0: number; x1: number; y1: number }; conf: number }[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) raw.push({ text: l.text, box: l.bbox, conf: Math.round(l.confidence) });
  return { lines: numberLines(raw), ms: Math.round(performance.now() - t0) };
}

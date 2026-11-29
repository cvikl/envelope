// Draws a fictional letter onto a canvas as a printed page, so built-in samples go through
// the same text recognition as a photographed letter. Variants simulate a skewed or dim photo
// (synthetic; not a real photograph).

import type { Letter } from "./letters";

export type Variant = "clean" | "skewed" | "dim";

const W = 1275;
const H = 1650;
const M = 110;

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > width && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

export function renderLetter(letter: Letter, variant: Variant = "clean", seed = 1): HTMLCanvasElement {
  const page = document.createElement("canvas");
  page.width = W;
  page.height = H;
  const ctx = page.getContext("2d")!;
  ctx.fillStyle = "#fdfcf8";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#1d1d1b";
  ctx.textBaseline = "top";
  const body = "25px 'Liberation Serif', 'Times New Roman', serif";
  const bold = "bold 27px 'Liberation Sans', Arial, sans-serif";
  let y = M;
  const lh = 36;
  const colW = (W - 2 * M) * 0.56;
  for (const row of letter.rows) {
    if (row.gap) {
      y += lh * 0.7;
      continue;
    }
    if (row.heading) {
      ctx.font = bold;
      for (const l of wrap(ctx, row.heading, W - 2 * M)) {
        const tw = ctx.measureText(l).width;
        ctx.fillText(l, (W - tw) / 2, y);
        y += lh + 4;
      }
      y += 6;
      continue;
    }
    ctx.font = body;
    if (row.para) {
      for (const l of wrap(ctx, row.para, W - 2 * M)) {
        ctx.fillText(l, M, y);
        y += lh;
      }
      y += 8;
      continue;
    }
    const left = row.left ? wrap(ctx, row.left, row.right ? colW : W - 2 * M) : [];
    const right = row.right ? wrap(ctx, row.right, W - 2 * M - colW - 40) : [];
    const n = Math.max(left.length, right.length);
    for (let i = 0; i < n; i++) {
      if (left[i]) ctx.fillText(left[i], M, y);
      if (right[i]) ctx.fillText(right[i], M + colW + 60, y);
      y += lh;
    }
  }
  // Crop the empty bottom of the page.
  const used = Math.min(H, Math.max(900, Math.round(y + M)));
  if (used < H) {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = used;
    c.getContext("2d")!.drawImage(page, 0, 0);
    if (variant === "clean") return c;
    return photo(c, variant, seed);
  }
  if (variant === "clean") return page;
  return photo(page, variant, seed);
}

function photo(page: HTMLCanvasElement, variant: Variant, seed: number): HTMLCanvasElement {
  const W = page.width;
  const H = page.height;

  // Photo-like variants: rotate, darken, blur, grain.
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const o = out.getContext("2d")!;
  o.fillStyle = variant === "dim" ? "#6b665c" : "#d9d6cf";
  o.fillRect(0, 0, W, H);
  o.save();
  o.translate(W / 2, H / 2);
  o.rotate(((variant === "skewed" ? 2.2 : 0.8) * Math.PI) / 180);
  o.filter = variant === "dim" ? "brightness(0.62) contrast(0.85) blur(0.9px)" : "blur(0.4px)";
  o.drawImage(page, -W / 2 + 10, -H / 2 + 10, W - 20, H - 20);
  o.restore();
  const img = o.getImageData(0, 0, W, H);
  let s = seed >>> 0;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const amp = variant === "dim" ? 26 : 12;
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * amp;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  o.putImageData(img, 0, 0);
  return out;
}

// Bernard's rule: the letter text goes to readModel and nothing else, and chipModel, optionsModel
// and explainModel are called only from src/ai/packetCalls.ts. This test fails if any other file
// imports them.
import { expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

const src = files("src").map((p) => ({ p: p.replace(/\\/g, "/"), text: readFileSync(p, "utf8") }));
const importsOf = (name: string) => src.filter((f) => new RegExp(`^import\\s[^;]*\\b${name}\\b[^;]*from`, "m").test(f.text)).map((f) => f.p);

it("only packetCalls.ts imports chipModel, optionsModel and explainModel", () => {
  for (const m of ["chipModel", "optionsModel", "explainModel"]) expect(importsOf(m), m).toEqual(["src/ai/packetCalls.ts"]);
});

it("only read.ts imports readModel, and packetCalls.ts never sees the letter", () => {
  expect(importsOf("readModel")).toEqual(["src/ai/read.ts"]);
  const pc = src.find((f) => f.p === "src/ai/packetCalls.ts")!.text;
  expect(pc).not.toMatch(/onDevicePrompt|readModel|samples|lines/);
});

it("every exported call in packetCalls.ts takes the guarded body as its only data argument", () => {
  const pc = src.find((f) => f.p === "src/ai/packetCalls.ts")!.text;
  const sigs = [...pc.matchAll(/export async function (\w+)\(([^)]*)\)/g)].map((m) => [m[1], m[2]]);
  expect(sigs.map((s) => s[0]).sort()).toEqual(["answerChip", "explainOptions", "explainRules"]);
  for (const [, args] of sigs) expect(args.split(",")[0].trim()).toBe("body: string");
});

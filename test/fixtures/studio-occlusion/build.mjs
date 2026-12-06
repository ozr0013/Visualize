#!/usr/bin/env node
// Build the planted subject-chrome page. Not an example: verify does not ship it.
//
//   node test/fixtures/studio-occlusion/build.mjs [--out <page.html>]
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { studioPage } from "../../../src/studio/director.mjs";

const { buildSync } = createRequire(new URL("../../../package.json", import.meta.url))("esbuild");
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const outArg = process.argv.indexOf("--out");
const out = outArg > 0 ? process.argv[outArg + 1] : join(ROOT, "dist", "studio-occlusion.html");

const bundleRes = buildSync({
  entryPoints: [join(HERE, "scene.mjs")],
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
});
const engineBundle = bundleRes.outputFiles[0].text;

const modelSrc = `
function simModel() {
  return { span: 5.7 };
}
`;

const html = studioPage({
  title: "Occluded block",
  about: "A planted fault: the solid sits behind the subtitle and the dock.",
  sceneId: "studio-occlusion",
  themeDefault: "light",
  variants: [{ name: "plant", label: "Plant", defaults: {} }],
  controls: [],
  telemetry: [{ id: "span", label: "Span", formatSrc: "(sim) => String(sim.span)" }],
  steps: [
    {
      step: 0,
      tab: "Hero",
      title: "The block fills the frame",
      narration: "The bottom of the block sits behind the caption bar and the dock.",
      focus: null,
      reveal: null,
      camera: { preset: "hero", zoom: 1 },
      sim: {},
      callouts: [],
    },
    {
      step: 1,
      tab: "Compare",
      title: "The same block, still covered",
      narration: "Compare does not pull the solid up off the chrome.",
      focus: null,
      reveal: null,
      camera: { preset: "compare", zoom: 1 },
      sim: {},
      callouts: [],
    },
  ],
  modelSrc,
  engineBundle,
});

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(out);

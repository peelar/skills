#!/usr/bin/env node
// Renders <out>/rewind.mp4 (1080x1920, 30 s) from <out>/rewind.json with the Remotion project in video/.
// Installs video/ dependencies on first use (~200 MB). Remotion ships its own ffmpeg and headless Chrome.
// Usage: node video.mjs [--out dir]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { args, outDir, which } from "./lib.mjs";

const opts = args([]);
const dir = outDir(opts);
const VIDEO = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "video");
const props = path.join(dir, "rewind.json");
if (!fs.existsSync(props)) throw new Error(`${props} missing; run build.mjs first`);

const run = (bin, argv) => execFileSync(bin, argv, { cwd: VIDEO, stdio: "inherit" });
if (!fs.existsSync(path.join(VIDEO, "node_modules", "remotion"))) {
  if (which("pnpm")) run("pnpm", ["install", "--ignore-workspace", "--config.strict-dep-builds=false"]);
  else run("npm", ["install", "--no-audit", "--no-fund"]);
}
const out = path.join(dir, "rewind.mp4");
run(path.join(VIDEO, "node_modules", ".bin", "remotion"), ["render", "src/index.jsx", "Rewind", out, `--props=${props}`, "--codec=h264", "--crf=20", "--log=error"]);
console.log(out);

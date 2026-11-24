#!/usr/bin/env node
// Screenshots rewind.html with the local Chrome over the DevTools protocol (no dependencies).
// Usage: node render.mjs [--out dir] [--width 1440] [--height 900] [--full] [--pdf] [--name rewind.png] [--wait 2500]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { args, outDir } from "./lib.mjs";

const opts = args();
const dir = outDir(opts);
const W = Number(opts.width ?? 1440), H = Number(opts.height ?? 900);
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean);
const chrome = CHROMES.find((p) => fs.existsSync(p));
if (!chrome) throw new Error("No Chrome found; set CHROME_PATH");

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "rewind-chrome-"));
const proc = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars", `--window-size=${W},${H}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((res, rej) => { let buf = ""; proc.stderr.on("data", (d) => { buf += d; const m = buf.match(/ws:\/\/[^\s]+/); if (m) res(m[0]); }); setTimeout(() => rej(new Error("Chrome did not start")), 15000); });
const port = new URL(wsUrl).port;
const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }).then((m) => { if (m.error) throw new Error(`${method}: ${m.error.message}`); return m.result; });

const file = path.resolve(opts.file ?? path.join(dir, "rewind.html"));
await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: `file://${file}${opts.full ? "?static" : ""}` });
await new Promise((r) => setTimeout(r, Number(opts.wait ?? 2500)));
if (opts.eval) await send("Runtime.evaluate", { expression: String(opts.eval), awaitPromise: true });
if (opts.pdf) {
  await send("Runtime.evaluate", { expression: "dispatchEvent(new Event(\"beforeprint\"))" });
  await send("Emulation.setEmulatedMedia", { media: "print" });
  const { data } = await send("Page.printToPDF", { printBackground: true, preferCSSPageSize: false, paperWidth: 11.7, paperHeight: 16.5, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  const outFile = path.join(dir, opts.name ?? "rewind.pdf");
  fs.writeFileSync(outFile, Buffer.from(data, "base64"));
  console.log(outFile);
  ws.close(); proc.kill();
  await new Promise((r) => (proc.exitCode !== null ? r() : proc.once("exit", r)));
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit(0);
}
let clip;
if (opts.full) {
  const { result } = await send("Runtime.evaluate", { expression: "document.documentElement.scrollHeight", returnByValue: true });
  clip = { x: 0, y: 0, width: W, height: result.value, scale: 1 };
}
const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: Boolean(opts.full), ...(clip ? { clip } : {}) });
const outFile = path.join(dir, opts.name ?? (opts.full ? "rewind-full.png" : "rewind.png"));
fs.writeFileSync(outFile, Buffer.from(data, "base64"));
ws.close(); proc.kill();
await new Promise((r) => (proc.exitCode !== null ? r() : proc.once("exit", r)));
fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(outFile);

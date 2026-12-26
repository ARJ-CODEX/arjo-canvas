// Stage the shared ARJO Canvas app package into the Android shell (www/).
// The Android app is the product; this folder is build input, not a website.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mobileDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(mobileDir, "..");
const www = path.join(mobileDir, "www");
const files = [
  "index.html", "style.css", "core.js", "rust-core.js", "rust-core.wasm", "guide.js", "app.js", "locale-en.js", "sw.js",
  "manifest.webmanifest", "icon.svg", "icon-48.png", "icon-72.png",
  "icon-96.png", "icon-144.png", "icon-192.png", "icon-512.png",
  "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico", "arj-home.webp", "arj-donate.webp",
  "LICENSE", "GUIDE.md"
];
fs.rmSync(www, { recursive: true, force: true });
for (const file of files) {
  const source = path.join(root, file);
  if (!fs.existsSync(source)) throw new Error(`Missing app asset: ${file}`);
  const target = path.join(www, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}
console.log(`Staged ${files.length} ARJO Canvas assets into mobile/www.`);

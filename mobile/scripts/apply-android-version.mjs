// Sync the generated Android project's versionName/versionCode with the
// app version in the root package.json. Capacitor's generated defaults
// (versionName 1.0, versionCode 1) would make every release look like
// the same version to Android, so updates would not be recognized.
// Run after `npx cap add android`. Optional arguments (used by tests):
//   node apply-android-version.mjs [path-to-build.gradle] [version]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mobileDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(mobileDir, "..");
const gradlePath = process.argv[2] ||
  path.join(mobileDir, "android", "app", "build.gradle");
const version = process.argv[3] ||
  JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;

const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
if (!match) throw new Error(`Unsupported app version: ${version}`);
const [major, minor, patch] = match.slice(1).map(Number);
if (minor >= 100 || patch >= 100) {
  throw new Error(`Version component too large for versionCode: ${version}`);
}
const versionCode = major * 10000 + minor * 100 + patch;

if (!fs.existsSync(gradlePath)) {
  throw new Error("Android project not found. Run: npm run add:android");
}
let gradle = fs.readFileSync(gradlePath, "utf8");
if (!/versionCode\s+\d+/.test(gradle) || !/versionName\s+"[^"]*"/.test(gradle)) {
  throw new Error(`versionCode/versionName not found in ${gradlePath}`);
}
gradle = gradle
  .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
  .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
fs.writeFileSync(gradlePath, gradle);
console.log(`Set Android versionName ${version} (versionCode ${versionCode}).`);

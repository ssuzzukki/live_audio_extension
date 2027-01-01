import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const manifestPath = path.join(rootDir, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

assert.equal(manifest.manifest_version, 3, "manifest_version must be 3");
assert.ok(manifest.name && typeof manifest.name === "string", "manifest.name is required");
assert.match(manifest.version, /^\d+\.\d+\.\d+$/, "manifest.version must be semver (X.Y.Z)");
assert.deepEqual(
  manifest.permissions,
  ["storage"],
  "unexpected permissions in manifest.json"
);

// Verify all referenced extension files exist.
const referencedFiles = new Set();
if (manifest.action?.default_popup) {
  referencedFiles.add(manifest.action.default_popup);
}
for (const entry of manifest.content_scripts || []) {
  for (const js of entry.js || []) referencedFiles.add(js);
  for (const css of entry.css || []) referencedFiles.add(css);
}
referencedFiles.add("popup.js");

for (const relPath of referencedFiles) {
  const fullPath = path.join(rootDir, relPath);
  assert.ok(fs.existsSync(fullPath), `Missing file referenced by manifest: ${relPath}`);
}

// Verify README version matches manifest.json.
const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
assert.ok(
  readme.includes(`v${manifest.version}`),
  `README.md does not mention v${manifest.version}`
);

// Syntax-check every extension JS file and forbid innerHTML.
const jsFiles = [...referencedFiles].filter((f) => f.endsWith(".js"));
for (const relPath of jsFiles) {
  const fullPath = path.join(rootDir, relPath);
  execFileSync(process.execPath, ["--check", fullPath], { stdio: "inherit" });
  const source = fs.readFileSync(fullPath, "utf8");
  assert.ok(!source.includes(".innerHTML"), `Forbidden innerHTML usage found in ${relPath}`);
}

console.log(`CHECK_OK: ${jsFiles.length} JS files, manifest v${manifest.version}, README parity verified.`);

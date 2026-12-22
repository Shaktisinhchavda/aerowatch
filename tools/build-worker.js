import { build } from "esbuild";
await build({
  entryPoints: ["src/vision.js"],
  bundle: true,
  format: "iife",
  outfile: "public/vision.js",
  minify: true,
  legalComments: "inline",
});
import { copyFile, mkdir, rm } from "node:fs/promises";
// Generated folder: start clean so files from older versions are not shipped.
await rm("public/wasm", { recursive: true, force: true });
await mkdir("public/wasm", { recursive: true });
for (const suffix of [".wasm", ".mjs"]) {
  const file = "ort-wasm-simd-threaded" + suffix;
  await copyFile(
    "node_modules/onnxruntime-web/dist/" + file,
    "public/wasm/" + file,
  );
}

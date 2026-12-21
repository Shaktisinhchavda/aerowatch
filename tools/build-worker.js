import { build } from "esbuild";
await build({
  entryPoints: ["src/vision.js"],
  bundle: true,
  format: "iife",
  outfile: "public/vision.js",
  minify: true,
  legalComments: "inline",
});
import { copyFile, mkdir } from "node:fs/promises";
await mkdir("public/wasm", { recursive: true });
for (const suffix of [".wasm", ".mjs", ".asyncify.wasm", ".asyncify.mjs"]) {
  const file = "ort-wasm-simd-threaded" + suffix;
  await copyFile(
    "node_modules/onnxruntime-web/dist/" + file,
    "public/wasm/" + file,
  );
}

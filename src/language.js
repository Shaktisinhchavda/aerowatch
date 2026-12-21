import { env, pipeline } from "@huggingface/transformers";
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
let generate;
self.onmessage = async ({ data: { question, base } }) => {
  try {
    env.backends.onnx.wasm.wasmPaths = base + "wasm/";
    generate ??= await pipeline(
      "text-generation",
      "onnx-community/Qwen2.5-0.5B-Instruct",
      {
        revision: "22942cb7d7ba4cc81bb4673549ca4d4614469b5e",
        dtype: "q4",
        device: "wasm",
        progress_callback: (p) => {
          if (p.status === "progress" && p.file?.endsWith("onnx"))
            postMessage({ progress: Math.floor(p.progress) });
        },
      },
    );
    const prompt = [
      {
        role: "system",
        content:
          "Classify the request by selecting one data lookup. Output only one uppercase word. SUMMARY for an overview or recap, ALERTS for incidents and warnings, FLIGHT for altitude and battery, OBJECTS for vehicles or detections, PEOPLE for human activity, CROSSINGS for zone entries, UNKNOWN otherwise.",
      },
      {
        role: "user",
        content: question,
      },
    ];
    const result = await generate(prompt, {
      max_new_tokens: 8,
      do_sample: false,
      return_full_text: false,
    });
    postMessage({ text: result[0].generated_text.at(-1).content });
  } catch (e) {
    postMessage({ error: e.message });
  }
};

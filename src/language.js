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
          "You select a tool for a video security analyst. Reply with just the most relevant category name.",
      },
      {
        role: "user",
        content:
          "Question: " +
          question +
          "\nChoose the best category:\nSummary (overview of recording)\nSecurity (danger, incidents, warnings)\nBattery (power, altitude, position)\nVehicles (vehicles, detections, objects)\nPeople (someone walking, pedestrian activity)\nZone (entries and arrivals)\nCategory:",
      },
    ];
    // Only a single token can be emitted. Never use generated prose for an observation.
    const choices = {
      Summary: "SUMMARY",
      Security: "ALERTS",
      Battery: "FLIGHT",
      Vehicles: "OBJECTS",
      People: "PEOPLE",
      Zone: "CROSSINGS",
    };
    const allowedTokens = new Map();
    for (const [label, route] of Object.entries(choices)) {
      for (const alias of [label, " " + label, label.toLowerCase()]) {
        const [first] = generate.tokenizer.encode(alias, {
          add_special_tokens: false,
        });
        allowedTokens.set(first, route);
      }
    }
    const ids = [...allowedTokens.keys()];
    let selection;
    const restrict = (_, scores) => {
      const allowed = ids.map((id) => scores.data[id]);
      selection = allowedTokens.get(ids[allowed.indexOf(Math.max(...allowed))]);
      scores.data.fill(-Infinity);
      ids.forEach((id, i) => (scores.data[id] = allowed[i]));
      return scores;
    };
    await generate(prompt, {
      logits_processor: [restrict],
      max_new_tokens: 1,
      do_sample: false,
      return_full_text: false,
    });
    postMessage({ text: selection || "UNKNOWN" });
  } catch (e) {
    postMessage({ error: e.message });
  }
};

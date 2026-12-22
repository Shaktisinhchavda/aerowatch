import {
  AutoProcessor,
  Idefics3ForConditionalGeneration,
  RawImage,
  env,
} from "@huggingface/transformers";
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
let processor, model;
const id = "HuggingFaceTB/SmolVLM-Instruct";
const options = {
  revision: "bb436dc36521da6d8cf80a8fdeb12e6b2e323f81",
  device: "wasm",
  progress_callback(p) {
    if (p.status === "progress" && p.file?.endsWith("onnx"))
      postMessage({ progress: p.file + " " + Math.floor(p.progress) + "%" });
  },
};
self.onmessage = async ({ data: { base, blob, question } }) => {
  try {
    env.backends.onnx.wasm.wasmPaths = base + "wasm/";
    processor ??= await AutoProcessor.from_pretrained(id, options);
    processor.image_processor.do_image_splitting = false;
    model ??= await Idefics3ForConditionalGeneration.from_pretrained(id, {
      ...options,
      dtype: {
        embed_tokens: "int8",
        vision_encoder: "q4",
        decoder_model_merged: "q4",
      },
    });
    const image = await RawImage.fromBlob(blob);
    const prompt = processor.apply_chat_template(
      [
        {
          role: "user",
          content: [
            { type: "image" },
            {
              type: "text",
              text: question
                ? question +
                  " Answer briefly based only on what is visible in this image."
                : "Describe what is happening in this image in one short sentence.",
            },
          ],
        },
      ],
      { add_generation_prompt: true },
    );
    const inputs = await processor(prompt, [image]);
    const out = await model.generate({
      ...inputs,
      max_new_tokens: 36,
      do_sample: false,
    });
    const text = processor
      .batch_decode(out.slice(null, [inputs.input_ids.dims[1], null]), {
        skip_special_tokens: true,
      })[0]
      .trim();
    postMessage({ text });
  } catch (e) {
    postMessage({ error: e.message + " " + e.stack?.slice(0, 220) });
  }
};

import { createFile, DataStream, Endianness } from "mp4box";
import * as ort from "onnxruntime-web/wasm";
import { detect } from "./boxes.js";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./wasm/", location.href).href;
const fail = (error) => postMessage({ error: error.message || String(error) });
const pause = () => new Promise((r) => setTimeout(r, 0));
async function processVideo(blob, ground = false) {
  if (typeof VideoDecoder === "undefined")
    throw Error(
      "Video decoding unavailable. Try current Chrome or Edge over HTTPS.",
    );
  if (blob.size > 200 * 1024 ** 2)
    throw Error("Select an MP4 smaller than 200 MB.");
  const mp4 = createFile(),
    samples = [];
  let track, problem;
  mp4.onError = (...errors) => (problem = Error(errors.join(" ")));
  mp4.onReady = (info) => {
    track = info.videoTracks[0];
    if (!track || !track.codec.startsWith("avc"))
      throw Error("Choose H.264 video in an MP4 container.");
    if (
      track.duration / track.timescale > 120 ||
      track.nb_samples > 7200 ||
      track.video.width * track.video.height > 3840 * 2160
    )
      throw Error("Trim to 2 minutes, 7200 frames and 4K or less.");
    mp4.setExtractionOptions(track.id, null, { nbSamples: 100 });
    mp4.start();
  };
  mp4.onSamples = (_, __, batch) => {
    for (const sample of batch) samples.push(sample);
  };
  const bytes = await blob.arrayBuffer();
  bytes.fileStart = 0;
  mp4.appendBuffer(bytes);
  mp4.flush();
  if (problem) throw problem;
  if (!samples.length || samples.length !== track.nb_samples)
    throw Error("Incomplete or unsupported MP4. Re-export as H.264.");
  const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
  mp4.getTrackById(track.id).mdia.minf.stbl.stsd.entries[0].avcC.write(stream);
  const config = {
    codec: track.codec,
    description: new Uint8Array(stream.buffer, 8),
    optimizeForLatency: true,
  };
  if (!(await VideoDecoder.isConfigSupported(config)).supported)
    throw Error("H.264 decoding unavailable on this device.");
  postMessage({ total: samples.length });
  const model = await ort.InferenceSession.create(
    new URL(ground ? "./ground.onnx" : "./vis.onnx", location.href).href,
    { executionProviders: ["wasm"] },
  );
  const ctx = new OffscreenCanvas(640, 384).getContext("2d", {
    willReadFrequently: true,
  });
  let first,
    count = 0;
  const queue = [];
  async function processNext() {
    const frame = queue.shift();
    try {
      first ??= frame.timestamp;
      const t = (frame.timestamp - first) / 1e6;
      const boxes = await detect(model, ort, ctx, frame, ground);
      postMessage({ frame: { t: +t.toFixed(6), boxes, id: ++count } });
    } finally {
      frame.close();
    }
  }
  const decoder = new VideoDecoder({
    output: (f) => queue.push(f),
    error: (e) => (problem = e),
  });
  decoder.configure(config);
  try {
    for (const s of samples) {
      while ((decoder.decodeQueueSize > 6 || queue.length > 3) && !problem) {
        if (queue.length) await processNext();
        else await pause();
      }
      if (problem) throw problem;
      decoder.decode(
        new EncodedVideoChunk({
          type: s.is_sync ? "key" : "delta",
          timestamp: Math.round((s.cts * 1e6) / s.timescale),
          data: s.data,
        }),
      );
    }
    // Some hardware decoders wait for outstanding surfaces before resolving flush.
    // Consume and close output while draining, including delayed B-frames.
    let drained = false;
    const flushing = decoder
      .flush()
      .catch((e) => {
        problem = e;
      })
      .finally(() => {
        drained = true;
      });
    while (!drained && !problem) {
      if (queue.length) await processNext();
      else await pause();
    }
    await flushing;
    while (queue.length) await processNext();
    if (problem) throw problem;
    if (count !== samples.length) throw Error("Some frames failed to decode.");
    postMessage({ done: true });
  } finally {
    if (decoder.state !== "closed") decoder.close();
    queue.forEach((f) => f.close());
    await model.release();
  }
}
onmessage = ({ data }) =>
  processVideo(data.blob || data, data.ground).catch(fail);

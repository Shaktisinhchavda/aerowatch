# AeroWatch • drone security analyst

[Open the app](https://shaktisinhchavda.github.io/aerowatch/) · [Read the report](https://shaktisinhchavda.github.io/aerowatch/report.pdf)

A browser-based analyst for short, real drone recordings. Inspect detections against the original video, review zone and flight warnings, and ask questions that link to exact frames. No account, server-side upload or API key.

## Try it in 60 seconds

1. Play the sample. It is a real aerial clip with a precomputed index. Select the first alert to seek to frame 121. The amber rectangle is a screen-space watch zone.
2. Ask “When were the most cars visible?” Select frame 212 and inspect the results. A peak count is a single frame estimate. It does not count unique visitors.
3. Filter **Frame index** to car, from 10 to 11 seconds. The inclusive range returns 25 frames. Download CSV or select any row.
4. Choose **New analysis** and select a short H.264 MP4. Try [this second drone clip](tests/approach.mp4) and optionally [the example telemetry](public/telemetry.csv). Analysis starts on the device. A high-resolution clip can take longer to process than its playback duration.
5. Draw a rectangle over a fixed view, adjust dwell time under Rules and review any warnings. Save locally to persist the recording, telemetry and index in IndexedDB. Export downloads a JSON report without video. Delete saved flights in Library.

## System

MP4Box demuxes H.264. WebCodecs emits frames in presentation order in a Web Worker. Each frame is letterboxed to 640 × 384 and passed through YOLOv8n trained on VisDrone, exported to ONNX and executed using single-threaded WebAssembly. Class-agnostic suppression removes overlapping proposals above IoU 0.5. A central color estimate is available for vehicles. Candidate boxes above 40% are retained so changing the default 60% cutoff does not require another inference pass.

The analyst associates same-class boxes greedily at IoU above 0.2 with up to 0.5 s between observations. It emits track logs, outside-to-inside crossings, one dwell alert per continuous stay, and flight warnings at battery ≤20% while airborne or altitude >100 m. Optional CSV is strictly ordered by elapsed seconds. Only the last known reading at or before a frame is used, expiring after five seconds. Indexed frames include empty frames and unrounded presentation timestamps to microsecond precision.

The default question router queries objects, peaks, tracks, crossings, alerts, timestamps and telemetry. Results include supporting frame IDs. The one-sentence summary is assembled from model output and rule counts. Qwen2.5-0.5B-Instruct (ONNX Q4) can optionally select from a fixed set of retrieval tools via Transformers.js in a separate worker. The first download is approximately 786 MB plus runtime files and may require several GB of RAM. Queries and video stay on the device. Only model files come from Hugging Face when enabled. Only allowlisted lookups can run. Free-form model output is never displayed as evidence.

## Development

Use Node 24, npm and current desktop Chrome or Edge with WebCodecs on HTTPS or localhost. Limit MP4 input to two minutes, 7,200 frames, 4K and 200 MB. Prefer short landscape clips without rotation metadata, complex edit lists or variable time offsets. Use CSV headers exactly as in the template.

```sh
npm ci
npm run dev
npm test
npm run build
npm exec -- vite preview --port 4174
# From a second terminal with Google Chrome installed
npm run e2e
# Optional, downloads model weights
node tools/llm-test.js
```

The committed graph and sample index are ready for deployment. To regenerate the index, run the dev server on port 5173 and execute `node tools/index-demo.js` in another terminal. The optional graph export uses Python 3.11, torch 2.11, ultralytics 8.4.30, safetensors and onnx 1.24. Run `python tools/export.py` from the root. The test clip is a separate real aerial recording. Pushes to main run tests and build the static GitHub Pages artifact.

## Boundaries

This is a recorded-flight prototype. A rotating camera can move a parked vehicle through a screen-space zone. Short-lived van and truck labels occur on the sample. Track IDs can fragment or switch. Color is approximate. No plate recognition, person identification, make/model verification, autonomous drone control or emergency response. Warnings appear as frames are analyzed in the open app. Live dock integration would require a streaming adapter, calibrated geofences, stable tracking and an authenticated notification service.

## Credits

- [Sergey Rudakov, Pexels 5957716](https://www.pexels.com/video/aerial-footage-of-a-parking-lot-5957716/) supplies the parking lot clip. [Altaf Shah, Pexels 9222237](https://www.pexels.com/video/an-aerial-view-of-a-parking-lot-with-cars-9222237/) supplies the short validation clip. Both are transcoded excerpts under the [Pexels license](https://www.pexels.com/license/). Sample telemetry is fictional.
- [VisDrone YOLOv8n weights](https://huggingface.co/dronefreak/visdrone-yolov8n), [Ultralytics](https://github.com/ultralytics/ultralytics), [ONNX Runtime](https://github.com/microsoft/onnxruntime), [Qwen2.5 ONNX](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct), MP4Box.js, Transformers.js, Lucide and Inter.
- Project code and the detector graph use AGPL-3.0. Third-party assets and packages retain their own licenses.

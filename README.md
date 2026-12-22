# AeroWatch • drone security analyst

[Open the app](https://shaktisinhchavda.github.io/aerowatch/) · [Read the report](https://shaktisinhchavda.github.io/aerowatch/report.pdf)

A browser-based analyst for short, real ground-camera and drone recordings. Inspect detections against the original video, review zone and flight warnings, and ask questions that link to exact frames. The public demo runs without an account or API key.

## Try it in 60 seconds

1. Open **Residential gate** and select the first presence alert. A four-second watch rule fires at 5.125 seconds. Review the footage before drawing conclusions about intent.
2. Choose **More → Analyze video again** to decode the MP4 and run inference locally without the cached index. Zone, confidence, timing and telemetry settings carry over. Matching bundled notes are reused.
3. Filter **Frame index** by person, or ask “When were people visible?” Check the results against the frames.
4. Choose **New analysis** and select a short H.264 MP4. Choose Aerial for [this drone clip](tests/approach.mp4) and optionally [the example telemetry](public/telemetry.csv). Analysis starts on the device. A high-resolution clip can take longer to process than its playback duration.
5. Draw a rectangle over a fixed view, adjust dwell time under Rules and review any warnings. Save locally to persist the recording, telemetry and index in IndexedDB. Export downloads a JSON report without video. Delete saved flights in Library.

## Incident review

Select an alert and open **Review incident**. Compare the start, midpoint and trigger. Advancing through the recording never adds later notes to an earlier assessment. A possible delivery requires two people in view at once and at least three carrying cues spanning half a second. This heuristic does not verify a transfer. Flight alerts retain their original severity and instructions. Set a review status, press Save and export a brief under Activity timeline. Escalated is a local status only.

- Rules accepts an optional site start time. Presence inside the zone from 22:00 inclusive until 06:00 exclusive flags a person once per track. Leave this blank if capture time is unknown.
- Enable repeat checks to compare two outside-to-inside crossings separated by at least two seconds. Person matching requires the same continuous track. Vehicles use estimated color and class. On Toll gate crossings the three matches are candidates for visual comparison. They cannot establish identity.
- Notes mentioning a possible fall, smoke or fire, barrier climbing or unattended item can create a visual flag after repeated affirmative cues spanning at least 0.5 seconds, with no gap over three seconds between cues. Negations are filtered heuristically. These rules were tested with text inputs. They have no measured accuracy for emergencies. They run after captions arrive and do not replace emergency procedures.
- On the public demo the three evidence frames link to the actual MP4. Model responses are labeled. On a server or supported browser select Analyze sequence to generate a review of retrieved descriptions. A model cannot cancel a rule alert. To regenerate sample outputs with local Ollama run `node tools/reviews.js --write` and `node tools/questions.js`. Inspect new outputs before publishing. The checked-in set omits unreliable generations.

## Replay and investigate

Choose **More → Run simulation** for 21 accelerated text observations with property-local timestamps. Six shorter scenarios isolate midnight presence, repeat entry, restricted access, battery escalation, a telemetry outage and a normal patrol. The simulator groups repeated entry captions and alerts after 60 seconds of continuous overnight gate presence. Its named locations and vehicle descriptions are fictional. Ask “How often did the blue truck enter?” and inspect frames 5 and 9.

The real video selector also contains **Sidewalk presence** (compare 50% and 60% confidence) and **Toll gate crossings** (filter the activity timeline to entries and exits). The descriptions introducing the example videos are AI-written, with live counts computed from observations. Uploaded footage receives a detector-based summary. A radius in Rules enables a boundary check from the first CSV reading. The incident brief contains timestamps, supporting frames and recommended checks.

## System

MP4Box demuxes H.264. WebCodecs emits frames in presentation order in a Web Worker. Each frame is letterboxed to 640 × 384 and passed through YOLO11n trained on COCO for ground cameras or YOLOv8n trained on VisDrone for aerial footage, exported to ONNX and executed using single-threaded WebAssembly. Class-agnostic suppression removes overlapping proposals above IoU 0.5. A central color estimate is available for vehicles. Candidate boxes above 40% are retained so changing the default 60% cutoff does not require another inference pass.

The analyst associates same-class boxes greedily at IoU above 0.2 with up to 0.5 s between observations. It emits track logs, outside-to-inside crossings, one dwell alert per continuous stay, and flight warnings at battery ≤20% while airborne or altitude >100 m. Optional CSV is strictly ordered by elapsed seconds. Only the last known reading at or before a frame is used, expiring after five seconds. Indexed frames include empty frames and unrounded presentation timestamps to microsecond precision.

The analyst resolves alert rules, counts and time offsets in the index. For visual interpretation it retrieves up to four related frames or up to six chapter observations. The server checks returned citations against the evidence. Check the linked images because a valid citation can still contain a mistaken interpretation.

### Running the stronger analyst

* **Public demo** runs static on GitHub Pages. Ask a question and select **Answer with AI** to enable SmolVLM 2.2B for this session. The model answers from retrieved evidence and recent conversation. Check image also sends a frame to the local model. Some example questions have a labeled 4B answer precomputed for the exact input. Otherwise the index supplies evidence until a model is enabled. Allow about 1.45 GB for weights and additional working memory. Browsers with limited cache may repeat the download.
* **Local** with Node 24 and Ollama running, run `ollama pull qwen3-vl:4b`, `npm ci`, `npm run build`, then `npm start`. Open http://127.0.0.1:4175/ and verify the Ollama label. This also enables Qwen for upload captions. Vite preview only serves the static version.
* **Gemini** requires a Node host running the same build and start commands. Configure GEMINI_API_KEY as a runtime secret, HOST=0.0.0.0 and the host's PORT. Never use a VITE_ variable. Provide HTTPS, access control and quota limits before public exposure. With the key set, the user must enable Gemini in settings. Gemini 3.1 Flash-Lite receives the question, retrieved notes and limited conversation context. Check image sends a selected JPEG. Bulk captions stay in the browser. Use only non-sensitive examples with the [free tier](https://ai.google.dev/gemini-api/docs/pricing). The adapter has mock coverage only.

On an RTX 3050 laptop with 4 GB VRAM and 16 GB RAM, Qwen3-VL 4B included the target citation on 4 of 6 prompts versus 3 of 6 for 2B. This checks citation inclusion only. Both missed the relative time question, so the index now resolves it before generation. Reproduce with `python tools/bench_models.py qwen3-vl:2b qwen3-vl:4b` after pulling both and installing opencv-python and requests. The 4B model used mixed CPU/GPU execution. Three warm text answers took 4–8 seconds each.


## Visual memory and reproducibility

- Open **Residential gate**, select the first alert and ask “What were they holding?” Then ask “What happened before that?” The answer points to the frame one second before the main citation. Use **Check image** to run a separate visual question on the first linked image. If no lookup is available, the current image is available for inspection.
- [Qwen3-VL 2B](https://ollama.com/library/qwen3-vl:2b) read all 96 gate frames locally. The other five examples have notes for every frame as well. For those recordings the missing images between single-frame samples were processed as numbered contact sheets of up to twelve images each. Each image has a separate note. Adjacent notes can repeat or include mistakes. The cached model notes sit beside the frame files. On a clean checkout without note files, install OpenCV and requests, run Ollama with qwen3-vl:2b, then run `python tools/annotate.py delivery door van sidewalk gate lot`, then `python tools/fill_notes.py door van sidewalk gate lot`. Existing frame IDs are skipped. Remove the corresponding generated cache before replacing source footage.
- For your own MP4 choose **New analysis → Visual reasoning**. YOLO runs on each frame first so notes never stall alerts. Select every second or every frame for a second pass with [SmolVLM 2.2B](https://huggingface.co/HuggingFaceTB/SmolVLM-Instruct), about 1.45 GB from Hugging Face on first use. The default upload reads every frame after detection. Re-running a bundled video recomputes detections and reuses time-matched notes for the same clip. Open **Visual notes & AI settings** to replace selected notes. The panel compares each frame with its predecessor and calculates dwell duration from past observations. Press the left and right arrows to review the change from frame 41 to frame 42, then ask “Explain this frame.”
- Weighted word matching uses a small alias list. Short-term memory retains eight question turns. Rule changes clear prior answers. The brief aggregates recurring descriptions and flags possible person-presence disagreements. The model may misidentify the parcel or miss an occluded subject. Alerts are independent of generated text.
- **Save locally** commits the recording, raw observations, answers and searchable frame rows in one IndexedDB transaction. Re-save after new notes or questions. Use the saved-recordings checkbox in chat to retrieve matches across clips. Library deletion clears both stores. Local data is private to this browser profile and can be cleared by the browser.
- With the production preview on port 4174 run `node tests/memory.js` for retrieval, persistence and deletion, and `node tests/visual.js` for real image inference and a direct follow-up. The latter downloads model weights.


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
npm run scenarios
node tests/cases.js
node tests/browser-chat.js
npm run evaluate
# Optional, with the local Ollama server and npm start on port 4175
node tools/llm-test.js
```

The committed graph and sample index are ready for deployment. To regenerate the index, run the dev server on port 5173 and execute `node tools/index-demo.js` in another terminal. The optional graph export uses Python 3.11, torch 2.11, ultralytics 8.4.30, safetensors and onnx 1.24. Run `python tools/export.py` from the root. The test clip is a separate real aerial recording. Pushes to main run tests and build the static GitHub Pages artifact.

## Boundaries

This is a recorded-flight prototype. A rotating camera can move a parked vehicle through a screen-space zone. Short-lived van and truck labels occur on the sample. Track IDs can fragment or switch. Color is approximate. No plate recognition, person identification, make/model verification, autonomous drone control or emergency response. Warnings appear as frames are analyzed in the open app. Live dock integration would require a streaming adapter, calibrated geofences, stable tracking and an authenticated notification service.

## Evaluation

The evaluation script checks a person in the same normalized rectangle (45–52% across, 46–63% down) on frames 1, 11 through 111 in steps of ten. The 12 manually checked sidewalk frames contain a person there. The 12 gate frames do not. The alert sweep uses all 120 frames per clip. These are selected, correlated observations and cannot predict accuracy at a new site.

The browser suites use localhost:4174 or the URL environment variable. To run fresh model inference against any clip while preview is running, create the tmp directory and run `node tools/check-video.js public/sidewalk.mp4 public/gate.mp4`. The script writes candidate boxes to tmp. The checked-in indexes preserve the exact reference runs.

## Credits

- [Sidewalk scene, Pexels 4617429](https://www.pexels.com/video/people-holding-signages-by-the-intersection-sidewalk-4617429/) and [Tom Fisk, Pexels 3315083](https://www.pexels.com/video/aerial-footage-of-a-toll-booth-in-the-highway-3315083/) are resized or cropped excerpts under the Pexels license. Presence is a duration measurement and does not establish wrongdoing.

- [Sergey Rudakov, Pexels 5957716](https://www.pexels.com/video/aerial-footage-of-a-parking-lot-5957716/) supplies the parking lot clip. [Altaf Shah, Pexels 9222237](https://www.pexels.com/video/an-aerial-view-of-a-parking-lot-with-cars-9222237/) supplies the short validation clip. Both are transcoded excerpts under the [Pexels license](https://www.pexels.com/license/). Sample telemetry is fictional.
- [VisDrone YOLOv8n weights](https://huggingface.co/dronefreak/visdrone-yolov8n), [Ultralytics](https://github.com/ultralytics/ultralytics), [ONNX Runtime](https://github.com/microsoft/onnxruntime), [Qwen3-VL](https://ollama.com/library/qwen3-vl), MP4Box.js, Transformers.js, Lucide and Inter.
- Project code and the detector graph use AGPL-3.0. Third-party assets and packages retain their own licenses.

## Real video evaluation

The following Pexels stock recordings are short H.264 excerpts at 8 fps. Each has a downloadable MP4 inside the viewer. These are ordinary deliveries, with no telemetry or allegations of wrongdoing. The ground camera option uses [Ultralytics YOLO11n](https://github.com/ultralytics/ultralytics) exported at 384 × 640 under AGPL-3.0. It detects people and selected vehicles. It cannot identify a parcel exchange, authorization or intent.

| Review | Source | Results at 60% confidence |
| --- | --- | --- |
| [Residential gate](https://shaktisinhchavda.github.io/aerowatch/?clip=delivery) | [Pexels 6994589](https://www.pexels.com/video/man-delivering-a-package-6994589/) | 96 frames, two presence alerts at 5.125 and 7.125 s |
| [Front door](https://shaktisinhchavda.github.io/aerowatch/?clip=door) | [Pexels 7362658](https://www.pexels.com/video/delivery-man-walking-towards-a-house-7362658/) | 96 frames, one presence alert at 7.125 s |
| [Driver exits](https://shaktisinhchavda.github.io/aerowatch/?clip=van) | [Pexels 6170426](https://www.pexels.com/video/a-delivery-man-stepping-out-of-a-white-van-6170426/) | 94 frames, no zone configured. The model labels the van as a truck. |

Run `npm run evaluate` to compare the saved detections with manual presence labels at every whole second in the gate and door clips. People were detected in 17 of 21 positive frames, with no detections in three empty frames. Misses occur at seconds 1 and 10 at the gate, and 4 and 6 at the door. This small check measures whether anyone is visible. It does not validate counts, track identities, or general accuracy. With the preview server running on port 4174, use `node tests/ground.js` to run fresh inference in Chrome.

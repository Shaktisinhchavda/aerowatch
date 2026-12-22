# AeroWatch

An AI security analyst for drone and camera footage. Ask a question in plain words. The agent searches the recording, opens the frames it needs, and answers with links to its evidence.

**Live app:** https://aerowatch-three.vercel.app

## Run it

Needs Node 24, Chrome or Edge, and [Ollama](https://ollama.com) with a vision model.

```
ollama pull qwen3-vl:4b
npm install
npm run dev
```

The same code uses Gemini when a key is set. Copy `.env.example` to `.env` and fill in `GEMINI_API_KEY`.

| Command                                           | What it does                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------ |
| `npm run dev`                                     | App and API with hot reload                                                    |
| `npm run build` then `npm start`                  | Production server on port 4175                                                 |
| `npm test`                                        | Unit tests for the rules, tools, agent loop and model API                      |
| `node tests/agent-ui.js`, `node tests/browser.js` | Full app in Chrome with a scripted model. Needs `npx vite preview --port 4174` |
| `npm run evaluate`                                | Real questions to the real model, with known answers. Same server              |

## How it works

1. **Detect.** The browser decodes every frame (WebCodecs) and runs YOLO on it. YOLOv8n trained on VisDrone handles aerial video and YOLO11n handles fixed cameras.
2. **Track and alert.** Objects are linked between frames. Site rules cover time in a watch zone, entry, night presence, repeat visits, battery, altitude, range and lost telemetry.
3. **Describe.** The agent picks key frames (alerts, crossings, new objects, or one quiet second) and the vision model describes them.
4. **Investigate.** `src/analyst.js` runs the loop: the model chooses a tool, sees the result, and repeats until it can answer.

| Tool                            | Purpose                                                     |
| ------------------------------- | ----------------------------------------------------------- |
| `recording_info`                | Overview, rules and flight data                             |
| `search_footage`                | Find moments by words, object, color, time or zone          |
| `list_alerts`, `list_activity`  | What the rules found, and the event log                     |
| `look_at_frame`                 | Open the original image, optionally zoomed in on one object |
| `track_object`, `count_objects` | History of one object, and counts                           |
| `search_library`                | Other saved recordings                                      |
| `propose_rules`                 | Suggest a rule change. The user has to approve it           |

The model decides what to do. The code limits it: citations of frames it was never shown are removed, tool errors go back to it so it can recover, and it must answer after seven turns.

## Where data goes

The video and its index stay in the browser. The server (`analyst-api.js`) holds the prompts, tool definitions and key. It receives the question, tool results and the frames the agent opens. With Ollama these stay on your computer. With Gemini they go to Google.

## Deploy

The app needs a small server for the model key, so a purely static host is not enough.

**Vercel (free for personal, non-commercial use).** Import the repository and add `GEMINI_API_KEY` as an environment variable. `vercel.json` holds the other settings. The functions in `api/` run the same code as the local server.

**Any container host.** The Dockerfile listens on port 8080. Set `GEMINI_API_KEY` as a secret.

Request limits (see `.env.example`) are kept in memory. On Vercel each running copy counts separately, so also set a spending limit or quota on the key itself.

## Limits

- Tracker numbers are not identities. A person who is hidden for half a second gets a new number.
- The watch zone is fixed to the picture, so it suits steady views.
- Color comes from pixels and is an estimate.
- The sample clips are stock footage from Pexels. Flight readings on the truck fire clip are simulated.

## License

AGPL-3.0, because of the YOLO models.

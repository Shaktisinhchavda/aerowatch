import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { Analyst, parseTelemetry } from "../src/agent.js";
import { examples } from "../src/review.js";
import { recall, context } from "../src/memory.js";
import { planQA } from "../src/language.js";
import { infer } from "../analyst-api.js";
const path = "src/questions.json";
const cached = existsSync(path) ? JSON.parse(readFileSync(path)) : {};
const result = {};
for (const [key, config] of Object.entries(examples)) {
  const a = new Analyst({
    ...config,
    telemetry:
      key === "lot"
        ? parseTelemetry(readFileSync("public/telemetry.csv", "utf8"))
        : [],
  });
  const notes = JSON.parse(readFileSync("public/" + key + ".notes.json"));
  for (const f of JSON.parse(readFileSync("public/" + key + ".json")))
    a.ingest({ ...f, note: notes[f.id] });
  for (const q of [
    "What happened in this video?",
    "What objects were in the video?",
    ...(a.alerts.length ? ["What triggered the first alert?"] : []),
    ...(key === "delivery"
      ? ["What were they holding?", "What happened one second before frame 43?"]
      : []),
  ]) {
    const r = recall(a, q, []);
    const { input } = planQA(q, r, context(a, r, []));
    const id = key + "-" + q;
    try {
      const answer =
        JSON.stringify(cached[id]?.input) === JSON.stringify(input)
          ? cached[id].answer
          : await infer(input, {});
      result[id] = { input, answer };
      console.log(id, answer);
    } catch (e) {
      console.log(id, e.message);
    }
  }
}
writeFileSync(path, JSON.stringify(result, null, 2) + "\n");

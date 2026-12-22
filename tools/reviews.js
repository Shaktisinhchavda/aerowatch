import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { Analyst, parseTelemetry } from "../src/agent.js";
import { examples } from "../src/review.js";
import { incident } from "../src/incidents.js";
import { infer } from "../analyst-api.js";
const path = "src/reviews.json";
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
  console.log(
    key,
    a.alerts.map((r) => [r.id, r.title, r.detail]),
  );
  if (!process.argv.includes("--write")) continue;
  for (const r of a.alerts) {
    if (r.type === "flight") continue;
    const { input } = incident(a, r);
    const id = key + "-" + r.id + "-" + r.title;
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
if (process.argv.includes("--write"))
  writeFileSync(path, JSON.stringify(result, null, 2) + "\n");

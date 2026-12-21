import { readFileSync } from "node:fs";
import { Analyst, inside } from "../src/agent.js";
// Human-reviewed central region on frames 1,11,...,111 in both clips.
// One standing pedestrian in sidewalk, none in the corresponding gate area.
const zone = [0.45, 0.46, 0.52, 0.63];
const clips = ["sidewalk", "gate"].map((name) =>
  JSON.parse(readFileSync("public/" + name + ".json")),
);
for (const threshold of [0.4, 0.5, 0.6, 0.7]) {
  let tp = 0,
    fp = 0,
    fn = 0,
    tn = 0;
  const alerts = [];
  for (const [index, clip] of clips.entries()) {
    const a = new Analyst({ zone, threshold, dwell: 10 });
    for (const frame of clip) {
      const f = a.ingest(frame);
      if ((f.id - 1) % 10) continue;
      const positive = f.boxes.some(
        (b) => b.kind === "person" && inside(b.rect, zone),
      );
      if (index === 0) positive ? tp++ : fn++;
      else positive ? fp++ : tn++;
    }
    alerts.push(
      a.alerts.filter((r) => r.title.includes("Person")).map((r) => r.t),
    );
  }
  console.log(
    JSON.stringify({
      threshold,
      tp,
      fp,
      fn,
      tn,
      precision: tp + fp ? tp / (tp + fp) : null,
      recall: tp / 12,
      alerts,
    }),
  );
}

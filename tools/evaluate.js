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

// One manual person-presence label per whole second, starting at t=0.
// The van is excluded because the driver behind glass is ambiguous.
for (const [clip, truth] of [
  ["delivery", "011111111110"],
  ["door", "011111111111"],
]) {
  const rows = JSON.parse(readFileSync("public/" + clip + ".json"));
  const missed = [],
    extra = [];
  let hits = 0,
    clear = 0;
  for (const [sec, expected] of [...truth].entries()) {
    const frame = rows.find((f) => f.t === sec);
    const found = frame.boxes.some(
      (b) => b.kind === "person" && b.score >= 0.6,
    );
    if (expected === "1") found ? hits++ : missed.push(sec);
    else found ? extra.push(sec) : clear++;
  }
  console.log(clip, { hits, clear, missed, extra });
}

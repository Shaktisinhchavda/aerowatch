import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  Analyst,
  parseTelemetry,
  clock,
  answer,
  summary,
  inside,
  peak,
} from "../src/agent.js";
import { iou } from "../src/boxes.js";
const box = (x = 0.1, kind = "person", score = 0.9) => ({
  kind,
  score,
  rect: [x, 0.1, 0.2, 0.3],
});
function add(a, t, boxes = [box()]) {
  return a.ingest({ id: a.frames.length + 1, t, boxes });
}
const zone = [0.2, 0, 0.6, 1];
test("clock is millisecond based", () =>
  assert.equal(clock(61.021), "01:01.021"));
test("bounding overlap and zone boundaries", () => {
  assert.equal(iou([0, 0, 1, 1], [0, 0, 0.5, 0.5]), 0.25);
  assert.ok(inside(box().rect, zone));
});
test("bad telemetry is rejected", () => {
  for (const row of [
    "1,0,0,,15",
    "0,92,0,12,50",
    "0,0,0,2,110",
    "0,0,0,2,30\n0,0,0,3,30",
  ])
    assert.throws(() =>
      parseTelemetry(
        "seconds,latitude,longitude,altitude_m,battery_pct\n" + row,
      ),
    );
});
test("flight readings expire, do not look ahead, deduplicate and re-arm", () => {
  const a = new Analyst({
    telemetry: [
      { t: 1, bat: 20, alt: 105 },
      { t: 4, bat: 20, alt: 102 },
      { t: 10, bat: 21, alt: 0 },
      { t: 11, bat: 19, alt: 7 },
    ],
  });
  assert.equal(add(a, 0).telemetry, null);
  for (const t of [1, 4]) add(a, t);
  assert.equal(a.alerts.length, 2);
  assert.equal(add(a, 9.1).telemetry, null);
  add(a, 10);
  add(a, 11);
  assert.equal(a.alerts.length, 4);
  assert.equal(a.alerts[2].title, "Telemetry lost");
});
test("dwell alert fires once and long gaps break continuity", () => {
  const a = new Analyst({ zone, dwell: 1 });
  for (const t of [0, 0.5, 1, 1.5, 2.1]) add(a, t);
  assert.deepEqual(
    a.alerts.map((e) => e.t),
    [1],
  );
  assert.equal(a.tracks.length, 2);
});
test("zone crossings require prior outside evidence", () => {
  const a = new Analyst({ zone });
  add(a, 0, [box(0.07)]);
  add(a, 0.1, [box(0.11)]);
  add(a, 0.2, [box(0.12)]);
  assert.equal(a.entries.length, 1);
  assert.equal(a.tracks.length, 1);
});
test("two people cannot share a track in the same frame", () => {
  const a = new Analyst();
  add(a, 0);
  add(a, 0.2, [box(), box(0.11)]);
  assert.equal(a.tracks.length, 2);
});
test("low scores do not discard empty frames", () => {
  const a = new Analyst();
  add(a, 0, [box(0.2, "car", 0.4)]);
  assert.equal(a.frames.length, 1);
  assert.equal(a.tracks.length, 0);
  assert.throws(() => add(a, 0));
  assert.equal(a.frames.length, 1);
});
test("search combines track, time and object on the same box", () => {
  const a = new Analyst();
  add(a, 0, [box(), { ...box(0.5, "truck"), color: "blue" }]);
  assert.equal(a.search({ kind: "person", color: "blue" }).length, 0);
  assert.equal(a.search({ kind: "truck", track: 2, to: 0 }).length, 1);
  assert.match(answer(a, "blue truck").text, /truck detected/);
  assert.match(answer(a, "who is the owner?").text, /cannot verify/);
});
const sample = new Analyst({
  zone: [0.4, 0.42, 0.6, 0.6],
  dwell: 5,
  telemetry: parseTelemetry(readFileSync("public/telemetry.csv", "utf8")),
});
JSON.parse(readFileSync("public/lot.json")).forEach((f) => sample.ingest(f));
test("actual sample covers every frame and preserves ordering", () => {
  assert.equal(sample.frames.length, 503);
  assert.equal(sample.frames[0].boxes.length, 6);
  assert.equal(sample.search({ from: 10, to: 11, kind: "car" }).length, 25);
  assert.equal(peak(sample.frames).best, 7);
});
test("real sample alert links are reproducible", () => {
  assert.deepEqual(
    sample.alerts.map((a) => a.id),
    [121, 216, 385],
  );
  assert.deepEqual(answer(sample, "battery alert").refs, [385]);
  assert.match(summary(sample), /2 zone alerts and 1 flight warning/);
});
test("analyst gives evidence for first, peak and last", () => {
  assert.deepEqual(
    answer(sample, "when were the most cars visible?").refs,
    [1, 212, 503],
  );
  assert.match(
    answer(sample, "When were they seen?", "car").text,
    /car detected in 503/,
  );
  assert.match(answer(sample, "Did you see a dog?").text, /cannot check/);
  assert.equal(answer(sample, "what was in frame 121?").refs[0], 121);
  assert.match(answer(sample, "Did you see any people?").text, /No matching/);
});

test("summary overrides generic flight wording", () =>
  assert.equal(answer(sample, "Summarize the flight.").tool, "Patrol summary"));

import { scenario } from "../src/scenarios.js";
function play(name) {
  const sample = scenario(name),
    a = new Analyst(sample);
  sample.raw.forEach((f) => a.ingest(f));
  return a;
}
test("midnight alert on third sample with no repeats", () => {
  const a = play("Midnight gate");
  assert.deepEqual(
    a.alerts.map((x) => x.time),
    ["00:01:00"],
  );
  assert.match(answer(a, "what should I review?").text, /access permissions/);
});
test("separate sorties and duplicate entry evidence", () => {
  const a = play("Daily patrol");
  assert.deepEqual(answer(a, "How often did the truck enter?").refs, [5, 9]);
  assert.match(answer(a, "What happened at the garage?").text, /12:00:00/);
  assert.deepEqual(
    a.entries.map((x) => x.time),
    ["08:14:00", "11:58:00"],
  );
});
test("routine activity never triggers an alert", () =>
  assert.equal(play("Normal patrol").alerts.length, 0));
test("battery escalates once and resets on landing", () =>
  assert.deepEqual(
    play("Battery emergency").alerts.map((r) => r.title),
    ["Low battery", "Critical battery"],
  ));
test("restricted access and telemetry gap each notify once", () => {
  assert.equal(play("Restricted area").alerts.length, 1);
  assert.equal(play("Lost telemetry").alerts.length, 1);
});
test("entry and exit link to a single track", () => {
  const a = new Analyst({ zone, restricted: true });
  add(a, 0, [box(0.07)]);
  add(a, 0.1, [box(0.11)]);
  add(a, 0.2, [box(0.07)]);
  assert.deepEqual(
    a.events.map((e) => e.action),
    ["entered", "exited"],
  );
  assert.match(answer(a, "History of track 1").text, /exited/);
  assert.equal(a.alerts.length, 1);
});

test("GPS boundary is optional and deduplicated", () => {
  const a = new Analyst({
    telemetry: [
      { lat: 37, lon: 0, t: 0, bat: 80, alt: 12 },
      { lat: 37.001, lon: 0, t: 1, bat: 79, alt: 12 },
    ],
    radius: 50,
  });
  for (const t of [0, 1, 2]) add(a, t, []);
  assert.deepEqual(
    a.alerts.map((r) => r.title),
    ["Flight boundary"],
  );
});
test("confidence changes continuity on real footage", () => {
  for (const threshold of [0.5, 0.6]) {
    const a = new Analyst({ threshold, zone: [0.45, 0.46, 0.52, 0.63] });
    JSON.parse(readFileSync("public/sidewalk.json")).forEach((f) =>
      a.ingest(f),
    );
    assert.deepEqual(
      a.alerts.map((r) => r.id),
      threshold === 0.5 ? [81] : [],
    );
  }
});

import { examples } from "../src/review.js";
for (const [name, count, times] of [
  ["delivery", 96, [5.125, 7.125]],
  ["door", 96, [7.125]],
  ["van", 94, []],
]) {
  test("real ground footage and zone alerts / " + name, () => {
    const raw = JSON.parse(readFileSync("public/" + name + ".json"));
    const a = new Analyst(examples[name]);
    assert.equal(raw.length, count);
    raw.forEach((frame, i) => {
      assert.equal(frame.t, i / 8);
      a.ingest(frame);
    });
    assert.deepEqual(
      a.alerts.map((x) => x.t),
      times,
    );
    assert.ok(a.alerts.every((x) => x.title === "Person dwelling in zone"));
    assert.ok(
      raw.some((f) =>
        f.boxes.some((b) => b.kind === "person" && b.score >= 0.6),
      ),
    );
  });
}

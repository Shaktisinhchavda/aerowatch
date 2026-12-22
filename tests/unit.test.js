import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  Analyst,
  parseTelemetry,
  clock,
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
});
const sample = new Analyst({
  zone: [0.4, 0.42, 0.6, 0.6],
  dwell: 5,
  telemetry: parseTelemetry(readFileSync("public/telemetry.csv", "utf8")),
});
read("lot").forEach((f) => sample.ingest(f));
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
  assert.match(summary(sample), /2 zone alerts and 1 flight warning/);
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
    read("sidewalk").forEach((f) => a.ingest(f));
    assert.deepEqual(
      a.alerts.map((r) => r.id),
      threshold === 0.5 ? [81] : [],
    );
  }
});

import { recordings, read } from "./fixtures/index.js";
for (const [name, count, times] of [
  ["delivery", 96, [5.125, 7.125]],
  ["door", 96, [7.125]],
  ["van", 94, []],
]) {
  test("real ground footage and zone alerts / " + name, () => {
    const raw = read(name);
    const a = new Analyst(recordings[name]);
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
import { noteFor } from "../src/keyframes.js";
import { retrieve } from "../src/memory.js";
function gateMemory() {
  const a = new Analyst(recordings.delivery);
  const notes = read("delivery.notes");
  const rows = read("delivery");
  for (const row of rows)
    a.ingest({ ...row, note: notes[row.id], reader: "Qwen3-VL" });
  return a;
}
test("search finds affirmed observations, keeps phrases together and returns real frames", () => {
  const a = gateMemory();
  assert.equal(a.frames.filter((f) => f.note).length, 96);
  assert.ok(retrieve(a.frames, "holding package").length);
  assert.deepEqual(retrieve(a.frames, "helicopter"), []);
  const notes = [
    { id: 1, note: "No visible people. White sedan, dark SUV." },
    { id: 2, note: "White SUV near one person holding a parcel." },
  ];
  assert.deepEqual(
    retrieve(notes, "people").map((f) => f.id),
    [2],
  );
  assert.deepEqual(
    retrieve(notes, "white suv").map((f) => f.id),
    [2],
  );
  assert.deepEqual(
    retrieve(notes, "package").map((f) => f.id),
    [2],
  );
});
test("frame changes are chronological and frozen at the time of observation", () => {
  const a = gateMemory();
  const [first, before, at, after] = [1, 41, 42, 43].map(
    (i) => a.frames[i - 1],
  );
  assert.match(first.analysis.change, /Start of recording/);
  assert.match(before.analysis.reason, /3.875 s/);
  assert.equal(before.analysis.alert, false);
  assert.equal(at.analysis.alert, true);
  assert.equal(after.analysis.alert, false);
  assert.match(after.analysis.reason, /already reached/);
});
test("the drone sample raises a fire alert and a low battery alert", () => {
  const notes = read("fire.notes");
  const a = new Analyst({
    ...recordings.fire,
    telemetry: parseTelemetry(readFileSync("public/fire.flight.csv", "utf8")),
  });
  for (const f of read("fire")) a.ingest({ ...f, note: notes[f.id] });
  assert.deepEqual(
    a.alerts.map((r) => [r.title, r.t]),
    [
      ["Possible fire or smoke", 0.5],
      ["Low battery", 8],
    ],
  );
  assert.ok(
    a.frames.every((f) => f.telemetry),
    "the log covers the whole clip",
  );
});
test("every real frame has a visual note, its own or a recent one, and a computed explanation", () => {
  let total = 0;
  for (const key of Object.keys(recordings)) {
    const notes = read(key + ".notes");
    const a = new Analyst(recordings[key]);
    for (const f of read(key)) {
      const row = a.ingest({ ...f, note: notes[f.id] });
      const note = noteFor(a, row);
      assert.ok(note.note.trim() && row.analysis.reason && row.analysis.change);
      // The fire clip has notes on key frames only, like any uploaded recording.
      if (!["lot", "fire"].includes(key)) assert.equal(note.id, row.id);
      assert.ok(note.age < (key === "fire" ? 1.2 : 0.34));
      total++;
    }
  }
  assert.equal(total, 1141);
});

import { logbook } from "../src/logbook.js";
test("a truck entering is logged correctly, with its frame", () => {
  const a = new Analyst({ zone });
  add(a, 0, [box(0.05, "truck")]);
  add(a, 0.2, [box(0.08, "truck")]);
  add(a, 0.4, [box(0.12, "truck")]);
  assert.deepEqual(
    logbook(a).map((r) => [r.line, r.id]),
    [
      ["Truck #1 spotted, 00:00.", 1],
      ["Truck #1 entered the watch zone, 00:00.", 3],
    ],
  );
});
test("an alert is raised when someone is in the zone at midnight, and not at noon", () => {
  for (const [startTime, alerts] of [
    ["23:59:59", ["After-hours presence"]],
    ["12:00", []],
  ]) {
    const a = new Analyst({ zone, startTime });
    for (const t of [0, 0.4, 0.8, 1.2]) add(a, t);
    assert.deepEqual(
      a.alerts.map((r) => r.title),
      alerts,
    );
  }
});
import { keyframes } from "../src/keyframes.js";
test("key frames always include the alert and never depend on the future", () => {
  const a = gateMemory();
  const all = keyframes(a).map((k) => k.id);
  for (const r of a.alerts) assert.ok(all.includes(r.id));
  const early = new Analyst(recordings.delivery);
  a.frames
    .slice(0, 50)
    .forEach((f, i) => early.ingest({ id: i + 1, t: f.t, boxes: f.boxes }));
  assert.deepEqual(
    keyframes(early).map((k) => k.id),
    all.filter((id) => id <= 50),
  );
});

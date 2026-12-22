import test from "node:test";
import assert from "node:assert/strict";
import { Analyst } from "../src/agent.js";
import { incident, localTime } from "../src/incidents.js";
import { readFileSync } from "node:fs";
import { examples } from "../src/recordings.js";
const zone = [0.2, 0, 0.65, 1];
const box = (x = 0.15, kind = "person") => ({
  rect: [x, 0.1, 0.2, 0.25],
  kind,
  score: 0.9,
  color: "blue",
});
function add(a, t, boxes = [], note = "") {
  return a.ingest({ id: a.frames.length + 1, t, boxes, note });
}
test("Quiet hours roll over midnight, end at six and require a supplied clock", () => {
  assert.equal(localTime("23:59:59", 1), "00:00:00");
  assert.equal(localTime("25:00", 0), null);
  for (const [startTime, n] of [
    ["", 0],
    ["21:59:59", 1],
    ["05:59:59", 1],
    ["06:00", 0],
    ["22:00", 1],
  ]) {
    const a = new Analyst({ zone, startTime });
    for (let i = 0; i < 6; i++) add(a, i / 4, [box()]);
    assert.equal(a.alerts.length, n);
    if (n) assert.equal(a.alerts[0].title, "After-hours presence");
  }
});
test("Repeated approach needs a second crossing on a continuous track", () => {
  const a = new Analyst({ zone, repeats: true });
  for (const [i, x] of [0.05, 0.15, 0.15, 0.15, 0.05, 0.15].entries())
    add(a, i / 2, [box(x)]);
  assert.equal(a.alerts.length, 1);
  assert.equal(a.alerts[0].prior, 2);
  assert.equal(a.alerts[0].title, "Repeated approach");
});
test("Vehicle similarity is optional and explicitly unverified", () => {
  for (const repeats of [true, false]) {
    const a = new Analyst({ zone, repeats });
    for (const t of [0, 3]) {
      add(a, t, [box(0.05, "truck")]);
      add(a, t + 0.25, [box(0.15, "truck")]);
    }
    assert.equal(a.alerts.length, Number(repeats));
    if (repeats) assert.match(a.alerts[0].detail, /Identity unverified/);
  }
});
test("Visual hazard cues need separated frames, suppress duplicates and preserve battery alerts", () => {
  for (const note of [
    "Smoke above a building",
    "A person falls near the fence",
    "Someone climbing a gate",
    "An unattended bag near a wall",
  ]) {
    const a = new Analyst({ telemetry: [{ t: 0, bat: 9, alt: 23 }] });
    add(a, 0, [], note);
    add(a, 0.25, [], note);
    assert.equal(a.alerts.length, 1);
    assert.equal(a.alerts[0].title, "Critical battery");
    add(a, 0.5, [], note);
    add(a, 1, [], note);
    assert.equal(a.alerts.length, 2);
    assert.equal(a.alerts[1].id, 3);
    assert.equal(a.alerts[1].type, "visual");
  }
});
test("Negations, incidental cues and notes too far apart do not raise alerts", () => {
  const a = new Analyst();
  for (const t of [0, 1, 2])
    add(
      a,
      t,
      [],
      "No smoke. A fire hydrant near a wall. A person is not climbing a fence.",
    );
  add(a, 3, [], "Smoke visible");
  add(a, 7, [], "Smoke visible");
  assert.equal(a.alerts.length, 0);
});
test("Notes the model wrote for real drone clips raise a fire alert only for the fire", () => {
  const count = (note) => {
    const a = new Analyst();
    for (const t of [0, 1, 2]) add(a, t, [], note);
    return a.alerts.length;
  };
  assert.equal(
    count(
      "Aerial view: White semi-truck on fire with smoke, firefighters spraying water. Three red fire trucks with ladders. No people visible.",
    ),
    1,
  );
  assert.equal(
    count(
      "Aerial view of industrial complex with red truck, yellow forklift. No people visible. No smoke or fire.",
    ),
    0,
  );
});
test("Later captions can create and retract a warning, leaving other rule results intact", () => {
  const a = new Analyst({ zone, dwell: 1 });
  for (let t = 0; t <= 1; t += 0.5) add(a, t, [box()]);
  a.updateNote(1, { note: "Smoke visible" });
  assert.equal(a.updateNote(3, { note: "Smoke visible" }).length, 1);
  assert.equal(a.alerts.length, 2);
  assert.match(a.frames[2].analysis.reason, /smoke/);
  a.updateNote(1, { note: "No smoke" });
  assert.equal(a.alerts.length, 1);
  assert.doesNotMatch(a.frames[2].analysis.reason, /smoke/);
});
test("Gate assessment is unchanged by later observations and uses real frame IDs", () => {
  const a = new Analyst(examples.delivery);
  const notes = JSON.parse(readFileSync("public/delivery.notes.json"));
  const frames = JSON.parse(readFileSync("public/delivery.json"));
  for (const f of frames.slice(0, 42)) a.ingest({ ...f, note: notes[f.id] });
  const c = incident(a, a.alerts[0]);
  assert.deepEqual(
    c.frames.map((f) => f.id),
    [10, 26, 42],
  );
  assert.match(c.action, /delivery schedule/);
  for (const f of frames.slice(42))
    a.ingest({ ...f, note: "No people or activity." });
  const later = incident(a, a.alerts[0]);
  assert.deepEqual(
    [later.frames.map((f) => f.id), later.context, later.facts],
    [c.frames.map((f) => f.id), c.context, c.facts],
  );
});

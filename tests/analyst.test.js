import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Analyst, parseTelemetry } from "../src/agent.js";
import { incident } from "../src/incidents.js";
import { recordings, read } from "./fixtures/index.js";
import { investigate, cite } from "../src/analyst.js";
import { runTool } from "../src/tools.js";
function open(key) {
  const notes = read(key + ".notes");
  const run = {
    ...recordings[key],
    demo: true,
    telemetry:
      key === "lot"
        ? parseTelemetry(readFileSync("public/telemetry.csv", "utf8"))
        : [],
  };
  const a = new Analyst(run);
  for (const f of read(key)) a.ingest({ ...f, note: notes[f.id] });
  const grabbed = [];
  return {
    a,
    run,
    grabbed,
    grab: async (f, rect) => (grabbed.push([f.id, rect]), "/9j/x"),
    review: (r) => ({ ...incident(a, r), decision: "Open" }),
    library: async () => [],
  };
}
// Stands in for the model: plays back one reply per turn and records what it was sent.
function script(...replies) {
  const sent = [];
  const call = async (body) => {
    sent.push(structuredClone(body));
    return {
      calls: [],
      text: "",
      model: "test",
      ...replies[Math.min(sent.length, replies.length) - 1],
    };
  };
  return { sent, call };
}
const use = (name, args = {}) => ({ calls: [{ id: "1", name, args }] });
test("The agent chains tools, sees the image and links its answer to evidence", async () => {
  const context = open("door");
  const { sent, call } = script(
    use("list_alerts"),
    use("look_at_frame", { frame: 58 }),
    {
      text: "They carry a **red** box [frame 58].",
    },
  );
  const labels = [];
  const r = await investigate({
    question: "What is it?",
    context,
    call,
    onStep: (s, phase) => phase === "done" && labels.push(s.label),
  });
  assert.equal(r.answer, "They carry a red box [frame 58].");
  assert.deepEqual(r.refs, [58]);
  assert.deepEqual(labels, ["Checked alerts", "Looked at frame 58"]);
  assert.match(sent[1].messages.at(-1).text, /Person dwelling in zone/);
  assert.deepEqual(sent[2].messages.at(-1).images, ["/9j/x"]);
});
test("A draft citing frames the agent never saw goes back for evidence, then loses them", async () => {
  const { sent, call } = script(
    use("look_at_frame", { frame: 5 }),
    { text: "They left at frame 42 [frame 42]." },
    { text: "A person [frame 5] ran away [frame 90] at frame 91." },
  );
  const r = await investigate({ question: "?", context: open("van"), call });
  assert.match(sent[2].messages.at(-1).text, /not seen frame 42/);
  assert.equal(r.answer, "A person [frame 5] ran away at that moment.");
  assert.deepEqual(r.refs, [5]);
});
test("Citations are read in the forms models actually write", () => {
  const seen = new Set([4, 7]);
  assert.equal(
    cite("Yes (frames 4 and 7).", seen).text,
    "Yes [frame 4] [frame 7].",
  );
  assert.equal(cite("Yes [Frame #4, frame 9].", seen).text, "Yes [frame 4].");
  assert.equal(
    cite("Seen in 2 cars (3 people).", seen).text,
    "Seen in 2 cars (3 people).",
  );
});
test("A frame named and cited in one breath becomes one link", () =>
  assert.equal(
    cite("Ten cars at frame 7 [frame 7].", new Set([7])).text,
    "Ten cars at [frame 7].",
  ));
test("Tool errors go back to the model so it can recover", async () => {
  const { sent, call } = script(
    use("look_at_frame", { frame: 9999 }),
    use("nope"),
    { text: "Unknown." },
  );
  const r = await investigate({ question: "?", context: open("van"), call });
  assert.match(sent[1].messages.at(-1).text, /frames 1 to 94/);
  assert.match(sent[2].messages.at(-1).text, /Unknown tool/);
  assert.equal(r.steps.filter((s) => s.failed).length, 2);
});
test("A looping model is told to stop, then made to answer", async () => {
  const context = open("van");
  const looping = async (body) => {
    looping.last = body;
    return body.final
      ? { text: "Enough.", calls: [], model: "test" }
      : { text: "", model: "test", ...use("look_at_frame", { frame: 2 }) };
  };
  const r = await investigate({
    question: "?",
    context,
    call: looping,
    limit: 4,
  });
  assert.equal(r.answer, "Enough.");
  assert.equal(context.grabbed.length, 1);
  assert.match(looping.last.messages.at(-1).text, /already have this/);
});
test("Follow-up questions carry the earlier answer and its evidence", async () => {
  const { sent, call } = script({ text: "Still holding it [frame 42]." });
  const r = await investigate({
    question: "And after that?",
    history: [{ q: "What did he hold?", answer: "An envelope.", refs: [42] }],
    context: open("delivery"),
    call,
  });
  assert.match(sent[0].messages[0].text, /An envelope/);
  assert.deepEqual(r.refs, [42]);
});
test("Tools report measured facts from the footage", async () => {
  const lot = open("lot");
  const info = (await runTool("recording_info", {}, lot)).data;
  assert.equal(info.frames, 503);
  assert.equal(info.flight.simulated, true);
  assert.equal(
    (await runTool("count_objects", { object: "car" }, lot)).data.most_at_once,
    7,
  );
  const alerts = (await runTool("list_alerts", {}, lot)).data.alerts;
  assert.deepEqual(
    alerts.map((r) => r.frame),
    [121, 216, 385],
  );
  const none = (await runTool("search_footage", { words: "helicopter" }, lot))
    .data;
  assert.equal(none.matching_frames, 0);
  assert.match(none.hint, /No note mentions/);
  const track = (await runTool("track_object", { track: 1 }, lot)).data;
  assert.equal(track.object, "car #1");
});
test("Looking by time finds the right frame, and zoom follows the tracked object", async () => {
  const c = open("sidewalk");
  const out = await runTool("look_at_frame", { time: 10, zoom_to: 10 }, c);
  assert.equal(out.data.frame, 81);
  assert.equal(c.grabbed[0][1].length, 4);
  assert.match(out.data.image, /person #10/);
  const door = open("door");
  const earlier = await runTool(
    "look_at_frame",
    { frame: 58, offset: -2 },
    door,
  );
  assert.equal(earlier.data.frame, 42);
  await assert.rejects(
    runTool("look_at_frame", { frame: 3, offset: -5 }, door),
  );
});
test("The agent can only suggest a rule change, within safe limits", async () => {
  const c = open("door");
  const out = await runTool(
    "propose_rules",
    { presence_seconds: 999, start_time: "99:00" },
    c,
  );
  assert.deepEqual(out.change, { dwell: 120 });
  assert.equal(c.run.dwell, 4);
  await assert.rejects(runTool("propose_rules", {}, c));
  // Extra fields the model fills in by itself are left out.
  const extra = { alert_on_entry: true, confidence_percent: 90 };
  const only = async (args) => (await runTool("propose_rules", args, c)).change;
  assert.deepEqual(await only({ presence_seconds: 3, ...extra }), { dwell: 3 });
  assert.deepEqual(await only(extra), { restricted: true });
  assert.deepEqual(await only({ confidence_percent: 70 }), { threshold: 0.7 });
});
test("A rambling draft gets one chance to check again", async () => {
  const { sent, call } = script(
    { text: "The image is not clear. I should check the frame again." },
    use("look_at_frame", { frame: 81, zoom_to: 10 }),
    { text: "They hold a sign [81]. One stands still [frame 81]." },
  );
  const r = await investigate({
    question: "?",
    context: open("sidewalk"),
    call,
  });
  assert.match(sent[1].messages.at(-1).text, /not ready/);
  assert.equal(r.answer, "They hold a sign. One stands still [frame 81].");
});
test("Small people come with a close-up, large ones do not", async () => {
  const far = open("sidewalk");
  const out = await runTool("look_at_frame", { frame: 81 }, far);
  assert.equal(out.images.length, 2);
  assert.match(out.data.image, /close-up around person #/);
  const near = await runTool("look_at_frame", { frame: 58 }, open("door"));
  assert.equal(near.images.length, 1);
});

test("A frame without people points to the frames that have them", async () => {
  const a = open("door");
  const empty = a.a.frames.find(
    (f) => !f.boxes.some((b) => b.kind === "person"),
  );
  const out = await runTool("look_at_frame", { frame: empty.id }, a);
  const id = Number(out.data.people_elsewhere.match(/open frame (\d+)/)[1]);
  assert.ok(a.a.frames[id - 1].boxes.some((b) => b.kind === "person"));
  const there = await runTool("look_at_frame", { frame: id }, a);
  assert.equal(there.data.people_elsewhere, undefined);
});

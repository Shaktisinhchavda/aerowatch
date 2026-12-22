// Compare captioning policies against a full set of per-frame captions.
// Usage: node tools/keyframe_eval.js [clip ...]
import { readFileSync } from "node:fs";
import { Analyst } from "../src/agent.js";
import { examples } from "../src/recordings.js";
import { keyframes } from "../src/keyframes.js";
const stop = new Set(
  "the and are with near one two three four five six seven eight nine ten there visible image frame this that from into onto several some other people person car cars vehicle vehicles stand stands standing".split(
    " ",
  ),
);
const words = (s) =>
  new Set(
    (s.toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !stop.has(w)),
  );
const clips =
  process.argv.length > 2
    ? process.argv.slice(2)
    : ["sidewalk", "gate", "delivery", "door", "van"];
const total = {};
for (const clip of clips) {
  const notes = JSON.parse(readFileSync("public/" + clip + ".notes.json"));
  const a = new Analyst(examples[clip]);
  for (const f of JSON.parse(readFileSync("public/" + clip + ".json")))
    a.ingest(f);
  if (a.frames.some((f) => !notes[f.id])) {
    console.log(clip, "skipped: needs a caption for every frame");
    continue;
  }
  // A fact is a word that recurs in at least 5% of the full captions.
  const count = new Map();
  for (const f of a.frames)
    for (const w of words(notes[f.id])) count.set(w, (count.get(w) || 0) + 1);
  const facts = [...count]
    .filter(([, n]) => n >= Math.max(3, a.frames.length * 0.05))
    .map(([w]) => w);
  const every = (s) => {
    let last = -Infinity;
    return a.frames.filter(
      (f) => f.t - last >= s - 1e-6 && ((last = f.t), true),
    );
  };
  const policies = {
    "every frame": a.frames,
    "every 1 s": every(1),
    "every 2 s": every(2),
    "key, 2 s beat": keyframes(a, { heartbeat: 2 }),
    "key, 1 s beat": keyframes(a, { heartbeat: 1 }),
  };
  for (const [name, rows] of Object.entries(policies)) {
    const seen = new Set(rows.flatMap((f) => [...words(notes[f.id])]));
    const kept = facts.filter((w) => seen.has(w)).length;
    // How old is the newest caption at the moment an alert fires?
    const ages = a.alerts.map((r) => r.t - rows.findLast((f) => f.t <= r.t).t);
    const t = (total[name] ??= {
      calls: 0,
      kept: 0,
      facts: 0,
      ages: [],
      frames: 0,
    });
    t.calls += rows.length;
    t.frames += a.frames.length;
    t.kept += kept;
    t.facts += facts.length;
    t.ages.push(...ages);
    console.log(
      clip.padEnd(9),
      name.padEnd(14),
      "calls",
      String(rows.length).padStart(4),
      " facts",
      kept + "/" + facts.length,
      " age at alert",
      ages.map((x) => x.toFixed(3)).join(" ") || "-",
    );
  }
}
console.log("\nTOTAL");
for (const [name, t] of Object.entries(total))
  console.log(
    name.padEnd(14),
    t.calls + "/" + t.frames,
    ((100 * t.calls) / t.frames).toFixed(1) + "% of calls",
    ((100 * t.kept) / t.facts).toFixed(0) + "% of facts",
    "worst caption age at alert",
    Math.max(...t.ages).toFixed(3) + " s",
  );

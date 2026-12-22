// Concept aliases allow recall across common variations in model wording.
const concepts = [
  "parcel package bag envelope box packet delivery mail sack",
  "hold holding carrying carries carry holds",
  "handing handoff passing passes hands exchange gives giving passed exchanging receiving receiving handing",
  "shirt tshirt top",
  "person people man woman men women someone individual pedestrian",
  "gate fence railing bars",
  "car vehicle automobile",
  "exit leaving left leave walking",
  "standing stands stand",
  "door doorway entrance",
  "van truck",
].map((g) => g.split(" "));
const ignore = new Set(
  "when what where why who how did was is does was were are may might could can show tell find describe any there me about seen see visible at on in of during after before then that this next previous last first from it he she they and have has had happened happening doing do video the for to with frame all footage an a as two by time look like".split(
    " ",
  ),
);
function terms(s) {
  return [...new Set(s.toLowerCase().match(/[a-z]+/g) || [])]
    .filter((t) => t.length > 1 && !ignore.has(t))
    .map((t) => concepts.find((g) => g.includes(t))?.[0] || t);
}
export function record(a, f) {
  const people = f.boxes.filter((b) => b.kind === "person");
  return {
    id: f.id,
    t: f.t,
    people: people.length,
    inside: people.filter((b) => b.inZone).length,
    seen: [...new Set(f.boxes.map((b) => b.kind))],
    note: f.note || "",
    model: f.reader,
    facts: f.description,
    analysis: f.analysis,
    changes: f.changes,
    telemetry: f.telemetry,
    siteTime: f.siteTime,
    alerts: a.alerts.filter((r) => r.id === f.id).map((r) => r.title),
  };
}
export function retrieve(frames, q) {
  const keys = terms(q);
  if (!keys.length) return [];
  // "No visible people" is not evidence of people.
  const affirmed = (note) =>
    note.replace(/\b(?:no|without|not)\b[^.;,]*/gi, " ").toLowerCase();
  const docs = frames
    .filter((f) => f.note)
    .map((f) => ({
      f,
      text: affirmed(f.note),
      words: new Set(terms(affirmed(f.note))),
    }));
  // Neighbouring words stay together, so "white suv" beats "white sedan, dark suv".
  const spoken = (q.toLowerCase().match(/[a-z]+/g) || []).filter(
    (w) => w.length > 1,
  );
  const phrases = spoken
    .slice(1)
    .map((w, i) => [spoken[i], w])
    .filter((pair) => pair.every((w) => !ignore.has(w)))
    .map((pair) => pair.join(" "));
  const weights = keys.map(
    (k) =>
      1 +
      Math.log(
        (docs.length + 1) / (1 + docs.filter((d) => d.words.has(k)).length),
      ),
  );
  const scores = docs
    .map(({ f, text, words }) => ({
      f,
      score:
        keys.reduce((s, k, i) => s + (words.has(k) ? weights[i] : 0), 0) +
        3 * phrases.filter((p) => text.includes(p)).length,
    }))
    .filter((d) => d.score);
  const best = Math.max(...scores.map((d) => d.score));
  return scores.filter((d) => d.score >= best * 0.85).map((d) => d.f);
}

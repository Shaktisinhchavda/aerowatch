import { answer, clock } from "./agent.js";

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
export function chapters(a) {
  const output = [];
  const span = Math.max(2, (a.frames.at(-1)?.t || 0) / 6);
  for (const f of a.frames) {
    const k = Math.floor(f.t / span);
    const count = f.boxes.filter((b) => b.kind === "person").length;
    const entry = (output[k] ??= {
      start: f.t,
      first: f.id,
      last: f.id,
      peak: 0,
      notes: [],
      kinds: new Set(),
      alerts: [],
    });
    entry.last = f.id;
    entry.peak = Math.max(entry.peak, count);
    f.boxes.forEach((b) => entry.kinds.add(b.kind));
    if (f.note) entry.notes.push(f);
  }
  for (const alert of a.alerts)
    output[Math.floor(alert.t / span)]?.alerts.push(alert);
  return output.filter(Boolean).map((c) => {
    const mid = c.notes[Math.floor(c.notes.length / 2)];
    const held = heldEvidence({ frames: c.notes });
    const common = held?.hits.find((f) => f.id >= mid?.id) || held?.hits.at(-1);
    return {
      id: common?.id || mid?.id || c.alerts[0]?.id || c.first,
      first: c.first,
      last: c.last,
      peak: c.peak,
      start: c.start,
      alerts: c.alerts.length,
      text: held
        ? "Repeated observations of a " + held.color + " item being held."
        : mid?.note || [...c.kinds].join(", ") || "No objects above threshold",
      visual: !!mid,
    };
  });
}
export function retrieve(frames, q) {
  const keys = terms(q);
  if (!keys.length) return [];
  const docs = frames
    .filter((f) => f.note)
    .map((f) => ({ f, words: new Set(terms(f.note)) }));
  const weights = keys.map(
    (k) =>
      1 +
      Math.log(
        (docs.length + 1) / (1 + docs.filter((d) => d.words.has(k)).length),
      ),
  );
  const scores = docs
    .map(({ f, words }) => ({
      f,
      score: keys.reduce((s, k, i) => s + (words.has(k) ? weights[i] : 0), 0),
    }))
    .filter((d) => d.score);
  const best = Math.max(...scores.map((d) => d.score));
  return scores.filter((d) => d.score >= best * 0.85).map((d) => d.f);
}
export function recall(a, q, history = []) {
  const prev = history.at(-1),
    fallback = answer(
      a,
      q,
      prev?.subject ||
        (/\bthey\b/i.test(q) && prev?.tool === "Compared visual notes"
          ? "person"
          : undefined),
    );
  if (a.sim) return fallback;
  const result = (text, frames, tool = "Visual memory") => ({
    text,
    refs: frames.map((f) => f.id),
    tool,
    subject: fallback.subject || prev?.subject,
  });
  if (
    /\b(identity|identify|name|criminal|thief|stealing|trespasser|intent|permission|unauthorized|authorised|authorized|illegal|stolen|robbery)\b/i.test(
      q,
    )
  )
    return result(
      "The video cannot establish identity, permission or intent. Check the original footage and access log.",
      a.alerts.slice(0, 2),
      "Evidence limits",
    );
  const notes = a.frames.filter((f) => f.note);
  const nearest = (t) =>
    notes.reduce(
      (n, f) => (!n || Math.abs(f.t - t) < Math.abs(n.t - t) ? f : n),
      null,
    );
  const anchor = a.frames[(prev?.refs?.[0] || 0) - 1];
  const line = (f) => clock(f.t) + " · " + (f.note || f.description);
  const relative = q.match(/\b(before|earlier|after|later|next|then)\b/i);
  const stamp = q.match(/\b(\d+):(\d{2}(?:\.\d+)?)\b/);
  const id = q.match(/(?:frame\s*#?|#)(\d+)/i);
  let target = id
    ? a.frames[Number(id[1]) - 1]
    : stamp
      ? a.frames.findLast(
          (f) => f.t <= 60 * Number(stamp[1]) + Number(stamp[2]),
        )
      : null;
  if (
    stamp &&
    60 * Number(stamp[1]) + Number(stamp[2]) > a.frames.at(-1).t + 0.1
  )
    return fallback;
  if (relative && (target || anchor || /alert/i.test(q))) {
    const base = target || (/alert/i.test(q) ? a.alerts[0] : anchor);
    if (base) {
      const sign = /before|earlier/i.test(relative[1]) ? -1 : 1;
      const rows = a.frames.filter((f) => (f.t - base.t) * sign > 0);
      if (!rows.length)
        return result(
          "The recording ends at that boundary. There is no indexed frame in that direction.",
          [],
        );
      const candidates = rows.filter((f) => f.note);
      const pool = candidates.length ? candidates : rows;
      const t =
        base.t +
        sign * Number(q.match(/([\d.]+)\s*s(?:ec(?:ond)?s?)?\b/i)?.[1] || 1);
      const f = pool.reduce((n, f) =>
        Math.abs(f.t - t) < Math.abs(n.t - t) ? f : n,
      );
      return result(line(f), [f], "Temporal comparison");
    }
  }
  if (
    target?.analysis &&
    /why|explain|reason|chang|happen|alert|compare|review/i.test(q)
  )
    return result(
      line(target) +
        " " +
        target.analysis.change +
        " " +
        target.analysis.reason,
      [target],
      "Frame analysis",
    );
  if (
    target &&
    target.note &&
    !/count|how many|battery|altitude|track/i.test(q)
  )
    return result(
      line(target) + " " + target.description,
      [target],
      "Frame inspection",
    );
  if (!notes.length || id || stamp) return fallback;
  if (/\b(disagree\w*|missed|conflict\w*)\b/i.test(q)) {
    const check = assess(a);
    return result(
      check.conflict
        ? "The visual note and person detector disagree. Review this frame for occlusion or a false detection."
        : "No person-presence disagreement found in the annotated frames.",
      check.conflict ? [a.frames[check.conflict - 1]] : [],
      "Detector comparison",
    );
  }
  if (
    /summar|recap|overview|what happened|sequence|story|walk me through/i.test(
      q,
    ) &&
    !relative
  ) {
    const rows = [notes[0], nearest(a.frames.at(-1).t / 2), notes.at(-1)];
    const unique = [...new Map(rows.map((f) => [f.note, f])).values()];
    return result(unique.map(line).join("\n"), unique, "Scene sequence");
  }
  if (
    /alert|risk|suspicious|danger|review first|recommend|security|loiter/i.test(
      q,
    ) &&
    a.alerts.length
  ) {
    const event = a.alerts[0],
      f = nearest(event.t);
    if (f && Math.abs(f.t - event.t) <= 1)
      return result(
        event.title +
          " at " +
          clock(event.t) +
          ". " +
          event.detail +
          " " +
          line(f) +
          " " +
          event.recommendation,
        [...new Map([event, f].map((r) => [r.id, r])).values()],
        "Rule + visual evidence",
      );
  }
  if (
    /how many|peak|most|objects|battery|altitude|entered|entries|track #|confidence|first seen|last seen/i.test(
      q,
    )
  )
    return fallback;
  const held = heldEvidence(a);
  if (
    held &&
    /\b(holding|carrying|held|pass\w*|exchange\w*|package|parcel|hand\w*|item|yellow)\b/i.test(
      q,
    ) &&
    !/\b(first|last|when)\b/i.test(q)
  ) {
    const start = held.hits[0],
      end = held.hits.at(-1);
    return result(
      "The model repeatedly describes a " +
        held.color +
        " item being held (" +
        held.hits.length +
        " notes between " +
        clock(start.t) +
        " and " +
        clock(end.t) +
        "). Its exact contents and any transfer are unconfirmed.",
      held.refs,
      "Compared visual notes",
    );
  }
  if (
    prev &&
    /\bthey\b/i.test(q) &&
    /first|last|appear|when/i.test(q) &&
    fallback.subject
  )
    return fallback;
  const hits = retrieve(notes, q);
  if (
    !hits.length ||
    (/^(?:person|car|truck)$/.test(terms(q).join("")) &&
      fallback.tool !== "Help")
  )
    return fallback;
  const choice = /last|latest/i.test(q)
    ? hits.at(-1)
    : /first|when/i.test(q)
      ? hits[0]
      : hits[Math.floor(hits.length / 2)];
  const refs = [choice];
  for (const f of [hits[0], hits.at(-1)])
    if (refs.every((r) => Math.abs(r.t - f.t) >= 0.75)) refs.push(f);
  return result(
    line(choice) +
      "\n" +
      hits.length +
      " matching visual notes. Check the linked frames to verify.",
    refs,
  );
}
export function context(a, result, history) {
  const refs = new Set(result.refs);
  for (const id of [...refs]) {
    const f = a.frames[id - 1];
    if (!f) continue;
    for (const sign of [-1, 1]) {
      const neighbor = a.frames.findLast((r) => r.t <= f.t + sign);
      if (neighbor) refs.add(neighbor.id);
    }
  }
  if (!refs.size) {
    if (result.tool === "Help")
      for (const id of history.at(-1)?.refs || []) refs.add(id);
    if (!a.sim) chapters(a).forEach((c) => refs.add(c.id));
    if (!refs.size) for (const f of a.frames.slice(-6)) refs.add(f.id);
  }
  return {
    recent: history.slice(-2).map((t) => ({
      question: t.q,
      answer: (t.generated || t.text || "").slice(0, 200),
    })),
    evidence: [...refs].slice(0, 9).map((id) => {
      const f = a.frames[id - 1];
      return {
        id,
        t: f.t,
        observation: (f.note || f.description || "").slice(0, 300),
        detections: [...new Set(f.boxes?.map((b) => b.kind))],
        alerts: a.alerts
          .filter((x) => x.id === id)
          .map((x) => x.title + " " + (x.detail || "")),
        battery: f.telemetry?.bat,
        altitude: f.telemetry?.alt,
        changes: f.changes,
      };
    }),
  };
}

export function assess(a) {
  const priority = a.alerts.find((x) => x.type === "flight") || a.alerts[0];
  const conflicts = a.frames.filter((f) => {
    if (!f.note) return false;
    const negative =
      /\b(?:no|without) (?:visible )?(?:people|persons?|one|pedestrians?)|nobody/i.test(
        f.note,
      );
    const positive =
      /\b(man|woman|boy|girl|person|people|pedestrian|someone|men|women)\b/i.test(
        f.note,
      );
    const detected = f.boxes.some((b) => b.kind === "person");
    return negative ? detected : positive && !detected;
  });
  const observation = priority && a.frames[priority.id - 1];
  const other = conflicts[0];
  const peak = a.frames.reduce(
    (p, f) => (!p || f.boxes.length > p.boxes.length ? f : p),
    null,
  );
  let text = priority
    ? priority.title +
      " at " +
      clock(priority.t) +
      ". " +
      priority.recommendation
    : other
      ? "Check for missed or incorrect detections before closing this review."
      : peak?.boxes.length
        ? "No rule fired. Review the busiest frame at " +
          clock(peak.t) +
          " and check the zone coverage."
        : "No detections above threshold. Verify visibility and the selected camera model.";
  if (observation?.note)
    text += " Visual note at the alert — " + observation.note;
  if (other)
    text +=
      " Person detection and visual notes differ on " +
      conflicts.length +
      " " +
      (conflicts.length === 1 ? "frame." : "frames.");
  return { text, focus: observation?.id || peak?.id, conflict: other?.id };
}

// Aggregate repeated visual attributes. Object names in single-frame captions
// frequently disagree, so report a common color without guessing contents.
export function heldEvidence(a) {
  const rows = a.frames.filter(
    (f) => f.note && /\b(hold\w*|carr\w*|lift\w*|rais\w*)\b/i.test(f.note),
  );
  const byColor = new Map();
  for (const f of rows) {
    const color = f.note
      .match(
        /\b(?:hold\w*|carr\w*|lift\w*|rais\w*)\b[^.,;]{0,32}?\b(yellow|red|blue|black|white|brown|orange|green|gray|pink)\b(?!\s+(?:shirt|pants|gate|jacket|wall|door|vehicle))/i,
      )?.[1]
      .toLowerCase();
    if (!color) continue;
    if (!byColor.has(color)) byColor.set(color, []);
    byColor.get(color).push(f);
  }
  const best = [...byColor.entries()].sort(
    (a, b) => b[1].length - a[1].length,
  )[0];
  if (!best || best[1].length < 3 || best[1].at(-1).t - best[1][0].t < 0.5)
    return null;
  const [color, hits] = best;
  return {
    color,
    hits,
    refs: [hits[Math.floor(hits.length / 2)], hits[0], hits.at(-1)],
  };
}
export function briefing(a, fallback) {
  if (a.sim) return fallback;
  const held = heldEvidence(a);
  if (!held) return fallback;
  const people = Math.max(
    ...held.hits.map((f) => f.boxes.filter((b) => b.kind === "person").length),
  );
  return (
    "Across " +
    held.hits.length +
    " frames the visual model describes someone holding a " +
    held.color +
    " item" +
    (people > 1 ? ", with up to " + people + " people detected together" : "") +
    (a.alerts.length
      ? ", and " +
        a.alerts.length +
        " rule " +
        (a.alerts.length === 1 ? "alert needs" : "alerts need") +
        " review."
      : ".")
  );
}

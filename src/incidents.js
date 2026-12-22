// All windowed decisions use presentation time. No access to later frames.
const cues = [
  [
    "Possible fire or smoke",
    /\b(?:flames?|smoke|burning|on fire)\b/i,
    "High",
    "Check the scene immediately and follow the site's emergency procedure.",
  ],
  [
    "Possible fall",
    /\b(?:person|man|woman|someone)\b.{0,42}\b(?:falls?|falling|collapsed|collapses|lying (?:on|in) the (?:ground|road|floor))\b/i,
    "High",
    "Check the original footage promptly and request a welfare check if needed.",
  ],
  [
    "Possible barrier crossing",
    /\b(?:climb\w*|scal(?:e|ing)|jump\w* over)\b.{0,24}\b(?:gate|wall|fence|barrier)\b/i,
    "High",
    "Verify the crossing and check access permissions.",
  ],
  [
    "Possibly unattended item",
    /\b(?:unattended|abandoned|left behind)\b.{0,24}\b(?:bag|box|parcel|package|backpack)\b|\b(?:bag|box|parcel|package|backpack)\b.{0,24}\b(?:unattended|abandoned|left behind)\b/i,
    "Review",
    "Check earlier footage for a drop-off and verify the delivery log.",
  ],
];
export function localTime(start, t) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(start || ""))
    return null;
  const [h, m, s = 0] = start.split(":").map(Number);
  return new Date(((h * 60 + m) * 60 + s + Math.floor(t)) * 1000)
    .toISOString()
    .slice(11, 19);
}
export function watchActivity(a, f, emit) {
  const clock = localTime(a.startTime, f.t);
  f.siteTime = clock;
  for (const b of f.boxes) {
    if (!b.inZone) continue;
    if (b.kind === "person" && clock && (clock < "06" || clock >= "22")) {
      if (!a.nightTracks.has(b.track)) {
        a.nightTracks.add(b.track);
        emit(
          "After-hours presence",
          "Person #" +
            b.track +
            " inside the watch zone at " +
            clock +
            " site time.",
          "zone",
          b.track,
        );
      }
    }
  }
  if (!a.repeats) return;
  for (
    let idx = a.entries.length - 1;
    idx >= 0 && a.entries[idx].id === f.id;
    idx--
  ) {
    const e = a.entries[idx];

    const key =
      e.kind === "person"
        ? "track:" + e.track
        : e.color && e.color !== "unknown"
          ? e.color + " " + e.kind
          : null;
    if (!key) continue;
    const prev = a.priorEntries.get(key);
    if (!prev || f.t - prev.t >= 2) {
      if (prev) {
        const person = e.kind === "person";
        emit(
          person ? "Repeated approach" : "Repeat vehicle sighting",
          person
            ? "Person #" +
                e.track +
                " re-entered the zone. Previous crossing at frame " +
                prev.id +
                "."
            : "Two entries match " +
                key +
                " at frames " +
                prev.id +
                " and " +
                e.id +
                ". Identity unverified.",
          "zone",
          e.track,
        );
        a.alerts.at(-1).prior = prev.id;
      }
      a.priorEntries.set(key, e);
    }
  }
}
export function cueAlerts(f, state) {
  const out = [];
  if (!f.note) return out;
  const sentences = f.note
    .split(/[.!?;\n]/)
    .filter(
      (s) =>
        !/\b(no|not|never|without|neither|isn't|aren't|doesn't|unclear|possible|possibly|may|might|appears?|smoke detector|fire truck|fire hydrant|fire extinguisher)\b/i.test(
          s,
        ),
    );
  for (const [title, pattern, severity, recommendation] of cues) {
    if (!sentences.some((s) => pattern.test(s))) continue;
    let streak = state.get(title);
    if (!streak || f.t - streak.last > 3) {
      streak = { start: f.t, id: f.id };
      state.set(title, streak);
    }
    streak.last = f.t;
    if (streak.emitted || f.t - streak.start < 0.5) continue;
    streak.emitted = true;
    out.push({
      id: f.id,
      t: f.t,
      title,
      severity,
      recommendation,
      type: "visual",
      prior: streak.id,
      detail:
        "Visual notes at frames " +
        streak.id +
        " and " +
        f.id +
        " flagged this possibility. Check the images.",
    });
  }
  return out;
}
export function incident(a, r) {
  const frame = a.frames[r.id - 1];
  const b = frame.boxes.find((b) => b.track === r.track);
  const start = r.prior
    ? a.frames[r.prior - 1]
    : a.frames.find(
        (f) =>
          f.id <= r.id &&
          f.t >= r.t - (b?.zoneSeconds ?? 5) - 0.00001 &&
          (!r.track || f.boxes.some((x) => x.track === r.track)),
      ) || frame;
  const rows = a.frames.slice(start.id - 1, r.id);
  const mid = rows[Math.floor((rows.length - 1) / 2)];
  const frames = [...new Set([start, mid, frame])];
  const people = Math.max(
    ...rows.map((f) => f.boxes.filter((x) => x.kind === "person").length),
  );
  const carried = rows.filter(
    (f) =>
      /\b(?:hold\w*|carr\w*|lift\w*|rais\w*)\b.{0,45}\b(?:item|object|parcel|package|bag|box|yellow)\w*/i.test(
        f.note || "",
      ) && !/\b(no|not|without)\b/i.test(f.note),
  );
  const exchange =
    people >= 2 &&
    carried.length >= 3 &&
    carried.at(-1).t - carried[0].t >= 0.5;
  const quiet =
    frame.siteTime && (frame.siteTime < "06" || frame.siteTime >= "22");
  const notes = rows.filter((x) => x.note).length;
  const facts = [
    rows.length + " frames reviewed",
    notes + " visual notes",
    ...(people
      ? ["Up to " + people + (people === 1 ? " person" : " people")]
      : []),
    ...(quiet ? ["Quiet hours"] : []),
  ];
  const action =
    r.title === "Repeat vehicle sighting"
      ? "Compare both crossing images and check camera movement. Color and class alone cannot identify a vehicle."
      : r.title === "After-hours presence" || r.title === "Zone intrusion"
        ? r.recommendation
        : r.type === "zone" && exchange
          ? "Check the delivery schedule and access log. An item is visible, but a handoff and permission are unconfirmed."
          : r.recommendation;
  const context =
    r.type === "flight"
      ? r.detail
      : r.title === "Repeat vehicle sighting"
        ? r.detail
        : r.type === "visual"
          ? r.detail
          : exchange
            ? carried.length +
              " notes describe an item being held or carried. A delivery is plausible."
            : quiet
              ? "Presence overlaps the 22:00–06:00 site window. Confirm scheduled access."
              : notes
                ? "Review the sequence before deciding whether to intervene."
                : "No visual notes yet. The assessment uses tracked objects only.";
  const input = {
    question:
      "Explain the observed activity leading to this alert in one short sentence. Mention only corroborated observations. Never infer criminal intent or permission.",
    lookup: { rule: r.title, measurement: r.detail, context },
    evidence: frames.map((f) => ({
      id: f.id,
      t: f.t,
      observation: (f.note || f.description).slice(0, 240),
      siteTime: f.siteTime,
      altitude: f.telemetry?.alt,
      battery: f.telemetry?.bat,
    })),
  };
  return { frames, action, context, facts, input, key: caseKey(a, r) };
}
export function caseKey(a, r) {
  return JSON.stringify([
    r.title,
    r.id,
    r.track,
    r.detail,
    a.zone,
    a.threshold,
    a.dwell,
    a.startTime,
    a.radius,
  ]);
}

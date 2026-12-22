// Use only the current and earlier observations. Never read the final track state.
export function explainFrame(a, f, previous = a.frames[f.id - 2]) {
  const counts = (frame) => {
    const out = new Map();
    for (const b of frame?.boxes || [])
      out.set(b.kind, (out.get(b.kind) || 0) + 1);
    return out;
  };
  const now = counts(f),
    before = counts(previous);
  const delta = [];
  for (const kind of new Set([...now.keys(), ...before.keys()])) {
    const n = now.get(kind) || 0,
      m = before.get(kind) || 0;
    if (n !== m)
      delta.push(
        (kind === "person"
          ? "People"
          : kind === "bus"
            ? "Buses"
            : kind[0].toUpperCase() + kind.slice(1) + "s") +
          " " +
          m +
          " → " +
          n,
      );
  }
  const movers = [];
  if (previous)
    for (const b of f.boxes) {
      const prior = previous.boxes.find((p) => p.track === b.track);
      if (!prior) continue;
      const center = (p, i) => p.rect[i] + p.rect[i + 2] / 2;
      const dx = center(b, 0) - center(prior, 0),
        dy = center(b, 1) - center(prior, 1);
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 0.015)
        movers.push(
          b.kind[0].toUpperCase() +
            b.kind.slice(1) +
            " #" +
            b.track +
            " shifted " +
            (Math.abs(dx) > Math.abs(dy)
              ? dx > 0
                ? "right"
                : "left"
              : dy > 0
                ? "down"
                : "up"),
        );
    }
  const changes = [...f.changes, ...delta, ...movers].slice(0, 3);
  const change = !previous
    ? "Start of recording. " + f.description
    : changes.length
      ? changes.join(" · ")
      : "Stable counts and no zone crossing. " + f.description;
  const alerts = a.alerts.filter((r) => r.id === f.id);
  const dwell = f.boxes
    .filter((b) => b.inZone)
    .sort((p, q) => q.zoneSeconds - p.zoneSeconds)[0];
  let reason;
  if (alerts.length)
    reason = alerts
      .map(
        (r) => r.title + ". " + r.detail[0].toUpperCase() + r.detail.slice(1),
      )
      .join(" ");
  else if (dwell) {
    const subject = dwell.kind + " #" + dwell.track;
    const duration = Number(dwell.zoneSeconds.toFixed(3));
    reason =
      subject[0].toUpperCase() +
      subject.slice(1) +
      " in zone for " +
      duration +
      " s. " +
      (duration >= a.dwell
        ? "The " + a.dwell + " s threshold was already reached."
        : "Alert threshold is " + a.dwell + " s.");
  } else if (a.zone) reason = "No tracked object is inside the watch zone.";
  else reason = "No watch zone set. Draw one to check dwell time.";
  return { change, reason, alert: !!alerts.length };
}
// What earlier frames contribute to this one. Written once, before the frame is stored.
export function remember(a, f) {
  const oldest = f.boxes.reduce((o, b) => {
    const k = a.tracks[b.track - 1];
    const rank = (b.inZone ? 1e6 : 0) + k.hits;
    return !o || rank > o.rank ? { k, rank } : o;
  }, null)?.k;
  const parts = [];
  if (oldest?.hits > 1) {
    const crossed = a.events.filter((e) => e.track === oldest.track).length;
    parts.push(
      oldest.kind[0].toUpperCase() +
        oldest.kind.slice(1) +
        " #" +
        oldest.track +
        " tracked for " +
        (f.t - oldest.start).toFixed(1) +
        " s across " +
        oldest.hits +
        " frames" +
        (crossed
          ? ", " +
            crossed +
            (crossed === 1 ? " zone crossing." : " zone crossings.")
          : "."),
    );
  }
  const earlier = a.alerts.filter((r) => r.id < f.id).length;
  if (earlier)
    parts.push(
      earlier + (earlier === 1 ? " earlier alert." : " earlier alerts."),
    );
  return parts.join(" ");
}
export function describeFrame(f) {
  return [f.note || f.description, f.analysis?.change, f.analysis?.reason]
    .filter(Boolean)
    .join(" ");
}

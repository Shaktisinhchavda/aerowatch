// Which frames deserve an expensive visual-model call?
// The policy is causal: each decision uses only this frame and earlier ones, so the
// same function works on a live stream.
export function keyframes(a, { heartbeat = 1, gap = 0.5 } = {}) {
  const alerts = new Set(
    a.alerts.filter((r) => r.type !== "visual").map((r) => r.id),
  );
  const crossings = new Set(a.events.map((e) => e.id));
  const hits = new Map();
  const picked = [];
  let last = -Infinity,
    pending = null;
  for (const f of a.frames) {
    for (const b of f.boxes) {
      const n = (hits.get(b.track) || 0) + 1;
      hits.set(b.track, n);
      // Three hits filters out single-frame detector flicker.
      if (n === 3) pending ??= "New " + b.kind;
    }
    if (crossings.has(f.id)) pending = "Zone crossing";
    const since = f.t - last;
    const reason = alerts.has(f.id)
      ? "Alert"
      : !picked.length
        ? "Start"
        : pending && since >= gap
          ? pending
          : since >= heartbeat
            ? "Heartbeat"
            : null;
    if (!reason) continue;
    picked.push({ id: f.id, t: f.t, reason });
    last = f.t;
    pending = null;
  }
  return picked;
}
// Frames without their own note borrow the most recent one, never a later one.
export function noteFor(a, f, limit = 2.5) {
  for (let i = f.id - 1; i >= 0; i--) {
    const row = a.frames[i] || f;
    if (f.t - row.t > limit) return null;
    if (row.note)
      return {
        id: row.id,
        note: row.note,
        reader: row.reader,
        age: f.t - row.t,
      };
  }
  return null;
}

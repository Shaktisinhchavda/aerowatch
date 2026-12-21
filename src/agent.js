import { iou } from "./boxes.js";
export const kinds = [
  "person",
  "car",
  "truck",
  "van",
  "bus",
  "motorcycle",
  "bicycle",
  "tricycle",
];
export const round = (n) => Math.round(n * 10) / 10;
export function clock(s) {
  const n = Math.floor(s * 1000 + 0.01);
  return (
    [Math.floor(n / 60000), Math.floor(n / 1000) % 60]
      .map((x) => String(x).padStart(2, "0"))
      .join(":") +
    "." +
    String(n % 1000).padStart(3, "0")
  );
}
export function parseTelemetry(csv) {
  if (!csv.trim()) return [];
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  if (
    header.trim() !== "seconds,latitude,longitude,altitude_m,battery_pct" ||
    !rows.length
  )
    throw Error("Use the CSV template with a header and at least one reading.");
  let prev = -1;
  return rows.map((row, i) => {
    const fields = row.split(",");
    const [t, lat, lon, alt, bat] = fields.map(Number);
    if (
      fields.length !== 5 ||
      fields.some((v) => !v.trim() || !Number.isFinite(+v)) ||
      t < 0 ||
      t <= prev ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180 ||
      bat < 0 ||
      bat > 100
    )
      throw Error("Invalid telemetry or time order at line " + (i + 2));
    prev = t;
    return { t, lat, lon, alt, bat };
  });
}
export function inside([x, y, w, h], [l, t, r, b]) {
  return x + w / 2 >= l && x + w / 2 <= r && y + h / 2 >= t && y + h / 2 <= b;
}
export class Analyst {
  frames = [];
  tracks = [];
  alerts = [];
  entries = [];
  cursor = -1;
  low = false;
  high = false;
  constructor({
    telemetry = [],
    zone = null,
    dwell = 10,
    threshold = 0.6,
  } = {}) {
    this.threshold = threshold;
    this.telemetry = telemetry;
    this.zone = zone;
    this.dwell = dwell;
  }
  ingest({ t, boxes, id }) {
    if (
      !Number.isFinite(t) ||
      t < 0 ||
      t <= this.frames.at(-1)?.t ||
      id !== this.frames.length + 1
    )
      throw Error("Unexpected presentation order");
    while (this.telemetry[this.cursor + 1]?.t <= t) this.cursor++;
    const reading = this.telemetry[this.cursor];
    const telemetry = reading && t - reading.t <= 5 ? reading : null;
    const frame = { id, t, boxes: [], telemetry };
    const alert = (title, detail, type, track) =>
      this.alerts.push({ title, detail, type, t, id, track });
    if (telemetry) {
      const low = telemetry.bat <= 20 && telemetry.alt > 0;
      if (low && !this.low)
        alert(
          "Low battery",
          telemetry.bat +
            "% remaining at " +
            telemetry.alt +
            " m. Check return margin.",
          "flight",
        );
      this.low = low;
      if (telemetry.alt > 100 && !this.high)
        alert(
          "Altitude threshold",
          telemetry.alt + " m exceeds the 100 m review threshold.",
          "flight",
        );
      this.high = telemetry.alt > 100;
    }
    const available = new Set(this.tracks.filter((a) => t - a.end <= 0.5));
    for (const b of boxes) {
      if (b.score < this.threshold) continue;
      let match,
        score = 0.2;
      for (const a of available) {
        const overlap = iou(a.rect, b.rect);
        if (a.kind === b.kind && overlap > score) {
          match = a;
          score = overlap;
        }
      }
      const inZone = this.zone && inside(b.rect, this.zone);
      if (!match) {
        match = {
          track: this.tracks.length + 1,
          kind: b.kind,
          start: t,
          first: id,
          hits: 0,
          peak: 0,
        };
        this.tracks.push(match);
      }
      available.delete(match);
      if (inZone) {
        if (match.inZone === false)
          this.entries.push({ id, t, track: match.track, kind: b.kind });
        match.since ??= t;
        if (!match.warned && t - match.since >= this.dwell && match.hits >= 2) {
          alert(
            b.kind === "person"
              ? "Person dwelling in zone"
              : "Extended zone presence",
            b.kind +
              " #" +
              match.track +
              " observed for " +
              this.dwell +
              " s in the marked area. Verify camera motion.",
            "zone",
            match.track,
          );
          match.warned = true;
        }
      } else {
        match.since = null;
        match.warned = false;
      }
      Object.assign(match, {
        end: t,
        last: id,
        rect: b.rect,
        inZone: !!inZone,
        hits: match.hits + 1,
        peak: Math.max(match.peak, b.score),
      });
      frame.boxes.push({ ...b, track: match.track });
    }
    this.frames.push(frame);
    return frame;
  }
  search({ kind, from = 0, to = Infinity, color, track } = {}) {
    return this.frames.filter(
      (f) =>
        f.t >= from &&
        f.t <= to &&
        (!(kind || color || track) ||
          f.boxes.some(
            (b) =>
              (!kind || b.kind === kind) &&
              (!color || b.color === color) &&
              (!track || b.track === track),
          )),
    );
  }
}
const list = (words) => new Intl.ListFormat("en").format(words);
export const labels = (a) => [...new Set(a.tracks.map((t) => t.kind))];
export function peak(frames, predicate = () => true) {
  let best = 0,
    frame;
  for (const f of frames) {
    const n = f.boxes.filter(predicate).length;
    if (n > best) {
      best = n;
      frame = f;
    }
  }
  return { best, frame };
}
export function summary(a) {
  const { best } = peak(a.frames);
  const stable = [
    ...new Set(a.tracks.filter((t) => t.hits >= 3).map((t) => t.kind)),
  ];
  const flight = a.alerts.filter((r) => r.type === "flight").length;
  const zone = a.alerts.length - flight;
  const details = [
    zone && zone + " zone " + (zone === 1 ? "alert" : "alerts"),
    flight && flight + " flight " + (flight === 1 ? "warning" : "warnings"),
  ].filter(Boolean);
  return (
    (best
      ? "The camera captured " +
        (stable.length ? list(stable) + " activity" : "brief sightings") +
        " with up to " +
        best +
        " objects in one frame"
      : "No objects passed the confidence threshold") +
    ", and the analyst logged " +
    (list(details) || "no alerts") +
    "."
  );
}
export function answer(a, question, previousKind) {
  const q = question.toLowerCase();
  const response = (text, frames = [], tool = "Object search") => ({
    text,
    tool,
    subject: kind,
    refs: [...new Set(frames.filter(Boolean).map((f) => f.id))].slice(0, 5),
  });
  const kind =
    /people|human|pedestrian|on foot|someone walking|anyone walking/.test(q)
      ? "person"
      : kinds.find((k) => new RegExp("\\b" + k + "s?\\b").test(q)) ||
        (/\b(they|them|those|it|ones|their)\b/.test(q)
          ? previousKind
          : undefined);
  const color = ["red", "white", "dark", "blue", "gray"].find((c) =>
    q.split(/\W+/).includes(c),
  );
  const stamp = q.match(/\b(\d{1,2}):(\d{2})(?:\.(\d+))?/);
  const at = stamp
    ? Number(stamp[1]) * 60 +
      Number(stamp[2]) +
      Number("0." + (stamp[3] || "0"))
    : null;
  const id = q.match(/frame\s*#?(\d+)/)?.[1];
  const f = id
    ? a.frames[+id - 1]
    : at !== null
      ? a.frames.findLast((row) => row.t <= at)
      : null;
  if ((id || stamp) && (!f || at > a.frames.at(-1).t + 0.1))
    return response("That time or frame is outside the index.");
  if (
    /make|model|brand|plate|ford|identity|who is|whose|owner|steal|theft|suspect/.test(
      q,
    )
  )
    return response(
      "This detector cannot verify identity, make, license plates or intent.",
    );
  if (/\b(dogs?|cats?|pets?|animals?|birds?)\b/.test(q))
    return response(
      "This aerial model covers people and vehicles. It cannot check for animals.",
      [],
      "Model limits",
    );
  if (/summar|recap|overview/.test(q))
    return response(summary(a), a.alerts, "Patrol summary");
  if (/alert|risk|warn|incident|loiter|flag/.test(q)) {
    const rows = a.alerts.filter(
      (r) =>
        (!q.includes("loiter") || r.title.includes("Person")) &&
        (!q.includes("battery") || r.title.includes("battery")) &&
        (!kind || a.tracks[r.track - 1]?.kind === kind),
    );
    return response(
      rows.length
        ? rows
            .slice(0, 5)
            .map((r) => r.title + " at " + clock(r.t) + ". " + r.detail)
            .join(" ")
        : "No matching alerts were recorded.",
      rows,
      "Alert lookup",
    );
  }
  if (
    /battery|altitude|power|high|height|coordinates|latitude|longitude/.test(q)
  ) {
    const rows = f
      ? [f].filter((r) => r.telemetry)
      : a.frames.filter((r) => r.telemetry);
    if (!rows.length) return response("No synchronized telemetry here.");
    const low = rows.reduce((x, y) =>
      x.telemetry.bat <= y.telemetry.bat ? x : y,
    );
    const high = rows.reduce((x, y) =>
      x.telemetry.alt >= y.telemetry.alt ? x : y,
    );
    return response(
      "Minimum battery " +
        low.telemetry.bat +
        "% at " +
        clock(low.t) +
        ", peak altitude " +
        high.telemetry.alt +
        " m at " +
        clock(high.t) +
        "." +
        (f
          ? " Position " + f.telemetry.lat + ", " + f.telemetry.lon + "."
          : ""),
      [low, high],
      "Telemetry lookup",
    );
  }
  if (/enter|entr(y|ies)|cross|visit|twice/.test(q)) {
    if (!a.zone)
      return response(
        "No watch zone was defined. Draw one to calculate crossings.",
      );
    const e = a.entries.filter((x) => !kind || x.kind === kind);
    return response(
      e.length +
        " observed outside-to-inside crossings. Camera motion can cause crossings. These do not establish unique visits.",
      e,
      "Zone crossings",
    );
  }

  if (f && !kind && !color)
    return response(
      clock(f.t) +
        " · " +
        (f.boxes.map((b) => b.kind + " #" + b.track).join(", ") ||
          "No detections") +
        ".",
      [f],
      "Frame inspection",
    );
  if (
    kind ||
    color ||
    /object|vehicle|detect|see|visible|video|footage|present|spot|appear|how many|busiest/.test(
      q,
    )
  ) {
    const predicate = (b) =>
      (!kind || kind === b.kind) &&
      (!color || b.color === color) &&
      (!q.includes("vehicle") || b.kind !== "person");
    const rows = (f ? [f] : a.frames).filter((r) => r.boxes.some(predicate));
    if (!rows.length)
      return response(
        "No matching detections in the indexed frames. Small or obscured objects may be missed.",
      );
    const { best, frame } = peak(rows, predicate);
    const names = [
      ...new Set(
        rows.flatMap((r) => r.boxes.filter(predicate).map((b) => b.kind)),
      ),
    ];
    const brief = names.filter(
      (name) =>
        !a.tracks.some((track) => track.kind === name && track.hits >= 3),
    );
    return response(
      (color ? "Estimated " + color + " · " : "") +
        list(names) +
        " detected in " +
        rows.length +
        " frames. Peak simultaneous count was " +
        best +
        " at " +
        clock(frame.t) +
        ". First seen " +
        clock(rows[0].t) +
        ", last seen " +
        clock(rows.at(-1).t) +
        "." +
        (brief.length ? " Brief labels to verify: " + list(brief) + "." : ""),
      [rows[0], frame, rows.at(-1)],
    );
  }
  return response(
    "I can check detections, colors, zone crossings, alerts, flight readings or a timestamp like 00:04.",
    [],
    "Help",
  );
}

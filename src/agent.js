import { watchActivity, cueAlerts } from "./incidents.js";
import { explainFrame, remember } from "./frame.js";
import { advice, describe } from "./rules.js";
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
  events = [];
  active = [];
  tracks = [];
  alerts = [];
  entries = [];
  cursor = -1;
  nightTracks = new Set();
  priorEntries = new Map();
  cues = new Map();
  lastNote = 0;
  low = false;
  high = false;
  constructor({
    overview,
    radius = 0,
    startTime = "",
    repeats = false,
    restricted = false,
    telemetry = [],
    zone = null,
    dwell = 10,
    threshold = 0.6,
  } = {}) {
    this.overview = overview;
    this.radius = radius;
    this.startTime = startTime;
    this.repeats = repeats;
    this.restricted = restricted;
    this.threshold = threshold;
    this.telemetry = telemetry;
    this.zone = zone;
    this.dwell = dwell;
  }
  ingest({ t, boxes, id, note, reader }) {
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
    const frame = {
      id,
      t,
      boxes: [],
      telemetry,
      note,
      reader,
      changes: [],
    };
    const alert = (title, detail, type, track) =>
      this.alerts.push({
        title,
        detail,
        type,
        t,
        id,
        track,
        severity: advice[title][0],
        recommendation: advice[title][1],
      });
    if (reading && !telemetry && !this.lost)
      alert(
        "Telemetry lost",
        "No fresh sample for more than five seconds.",
        "flight",
      );
    this.lost = !!reading && !telemetry;
    const critical = telemetry && telemetry.bat <= 10 && telemetry.alt > 0;
    if (critical && !this.critical)
      alert(
        "Critical battery",
        telemetry.bat + "% remaining in flight.",
        "flight",
      );
    if (telemetry) this.critical = critical;
    if (telemetry) {
      if (this.radius) {
        const { lat, lon } = this.telemetry[0],
          rad = Math.PI / 180;
        const distance =
          12742000 *
          Math.asin(
            Math.min(
              1,
              Math.sqrt(
                Math.sin(((telemetry.lat - lat) * rad) / 2) ** 2 +
                  Math.cos(lat * rad) *
                    Math.cos(telemetry.lat * rad) *
                    Math.sin(((telemetry.lon - lon) * rad) / 2) ** 2,
              ),
            ),
          );
        if (distance > this.radius && !this.outside)
          alert(
            "Flight boundary",
            Math.round(distance) + " m from the initial GPS reading.",
            "flight",
          );
        this.outside = distance > this.radius;
      }
      const low = telemetry.bat <= 20 && telemetry.alt > 0;
      if (low && !this.low && !critical)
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
    this.active = this.active.filter((a) => t - a.end <= 0.5);
    const available = new Set(this.active);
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
        this.active.push(match);
      }
      available.delete(match);
      if (this.zone && match.hits > 0 && !!inZone !== match.inZone) {
        const event = {
          id,
          t,
          track: match.track,
          kind: b.kind,
          action: inZone ? "entered" : "exited",
          color: b.color,
        };
        this.events.push(event);
        frame.changes.push(b.kind + " #" + match.track + " " + event.action);
        if (inZone) {
          this.entries.push(event);
          if (this.restricted && b.kind === "person")
            alert(
              "Zone intrusion",
              "A person crossed into the marked area. Check camera motion.",
              "zone",
              match.track,
            );
        }
      }
      if (inZone) {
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
      frame.boxes.push({
        ...b,
        track: match.track,
        inZone: !!inZone,
        zoneSeconds: inZone ? t - match.since : 0,
      });
    }
    watchActivity(this, frame, alert);
    if (frame.note) this.lastNote = id;
    this.alerts.push(...cueAlerts(frame, this.cues));
    frame.description = describe(this, frame);
    frame.analysis = explainFrame(this, frame);
    frame.memory = remember(this, frame);
    this.frames.push(frame);
    return frame;
  }
  updateNote(id, data) {
    const frame = this.frames[id - 1];
    Object.assign(frame, data);
    // A replacement can create or retract a caption flag. Replay only the caption rules.
    if (id > this.lastNote) {
      this.lastNote = id;
      const generated = cueAlerts(frame, this.cues);
      if (generated.length) {
        this.alerts.push(...generated);
        this.alerts.sort((x, y) => x.id - y.id);
        frame.analysis = explainFrame(this, frame);
      }
      return generated;
    }
    const previous = this.alerts.filter((r) => r.type === "visual");
    this.cues.clear();
    const next = this.frames.flatMap((f) => cueAlerts(f, this.cues));
    this.alerts = this.alerts
      .filter((r) => r.type !== "visual")
      .concat(next)
      .sort((x, y) => x.id - y.id);
    for (const r of [...previous, ...next]) {
      const f = this.frames[r.id - 1];
      f.analysis = explainFrame(this, f);
    }
    return next.filter(
      (n) => !previous.some((r) => r.id === n.id && r.title === n.title),
    );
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
  const visual = a.alerts.filter((r) => r.type === "visual").length;
  const zone = a.alerts.length - flight - visual;
  const details = [
    visual && visual + " visual " + (visual === 1 ? "flag" : "flags"),
    zone && zone + " zone " + (zone === 1 ? "alert" : "alerts"),
    flight && flight + " flight " + (flight === 1 ? "warning" : "warnings"),
  ].filter(Boolean);
  return (
    (a.overview ||
      (best
        ? "The camera captured " +
          (stable.length ? list(stable) + " activity" : "brief sightings") +
          " with up to " +
          best +
          (best === 1 ? " object in one frame" : " objects in one frame")
        : "No objects passed the confidence threshold")) +
    ", and the analyst logged " +
    (list(details) || "no alerts") +
    "."
  );
}

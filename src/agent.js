import { watchActivity, cueAlerts } from "./incidents.js";
import { explainFrame } from "./frame.js";
import { observe, advice, describe, timeOf } from "./scenarios.js";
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
    sim = false,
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
    this.sim = sim;
    this.restricted = restricted;
    this.threshold = threshold;
    this.telemetry = telemetry;
    this.zone = zone;
    this.dwell = dwell;
  }
  ingest({ t, boxes, id, caption, time, place, note, reader }) {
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
      caption,
      note,
      reader,
      time,
      place,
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
        place,
        time,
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
    if (this.sim) observe(this, frame, alert);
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
    if (!this.sim) {
      watchActivity(this, frame, alert);
      if (frame.note) this.lastNote = id;
      this.alerts.push(...cueAlerts(frame, this.cues));
    }
    frame.description = describe(this, frame);
    if (!this.sim) frame.analysis = explainFrame(this, frame);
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
  if (a.sim) {
    const issues = [...new Set(a.alerts.map((x) => x.title.toLowerCase()))];
    return (
      "Across " +
      a.frames.length +
      " samples, the patrol recorded " +
      a.entries.length +
      " truck " +
      (a.entries.length === 1 ? "entry" : "entries") +
      " and " +
      (list(issues) || "no warnings") +
      "."
    );
  }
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
export function answer(a, question, previousKind) {
  const q = question.toLowerCase();
  const when = (t) => timeOf(a, t) || clock(t);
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
  const stamp = a.sim
    ? q.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?/)
    : q.match(/\b(\d{1,2}):(\d{2})(?:\.(\d+))?/);
  const at = stamp
    ? a.sim
      ? Number(stamp[1]) * 3600 + Number(stamp[2]) * 60 + Number(stamp[3] || 0)
      : Number(stamp[1]) * 60 +
        Number(stamp[2]) +
        Number("0." + (stamp[3] || "0"))
    : null;
  if (
    a.sim &&
    (kind === "truck" || /truck|ford|pickup|f150/.test(q)) &&
    /enter|visit|twice|often|repeat/.test(q)
  )
    return response(
      a.entries.length +
        " matching blue Ford F150 entries" +
        (a.entries.length ? " at " + list(a.entries.map((r) => r.time)) : "") +
        ". The descriptions cannot prove identity.",
      a.entries,
      "Entry history",
    );
  const track = q.match(/track\s*#?(\d+)/)?.[1];
  if (track) {
    const tr = a.tracks[+track - 1];
    if (!tr) return response("No such track.");
    const ev = a.events.filter((e) => e.track === tr.track);
    return response(
      tr.kind +
        " #" +
        tr.track +
        " observed in " +
        tr.hits +
        " frames between " +
        when(tr.start) +
        " and " +
        when(tr.end) +
        ". " +
        ev.map((e) => e.action + " at " + when(e.t)).join(", "),
      [a.frames[tr.first - 1], ...ev, a.frames[tr.last - 1]],
      "Track history",
    );
  }
  if (/recommend|what should|priority|respond/.test(q)) {
    const ranks = ["Critical", "High", "Review"];
    const alerts = a.alerts
      .slice()
      .sort((x, y) => ranks.indexOf(x.severity) - ranks.indexOf(y.severity));
    return response(
      alerts.length
        ? alerts
            .slice(0, 3)
            .map((r) => r.title + " at " + when(r.t) + ". " + r.recommendation)
            .join(" ")
        : "No review alerts in this index.",
      alerts,
      "Recommended actions",
    );
  }
  if (
    a.sim &&
    /garage|main gate|storage|midnight/.test(q) &&
    !/alert|warn/.test(q)
  ) {
    const rows = a.frames.filter(
      (f) =>
        (q.includes("midnight")
          ? f.t < 3600
          : q.includes(f.place.toLowerCase())) &&
        (!kind || f.boxes.some((b) => b.kind === kind)),
    );
    return response(
      rows
        .slice(0, 5)
        .map((f) => f.description)
        .join(" / ") || "No matching frames.",
      rows,
      "Property history",
    );
  }
  const id = q.match(/frame\s*#?(\d+)/)?.[1];
  const f = id
    ? a.frames[+id - 1]
    : at !== null
      ? a.frames.findLast((row) => row.t <= at)
      : null;
  if (a.sim && stamp && f?.t !== at)
    return response("No sample at that exact property time.");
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
  if (/exit|leav/.test(q)) {
    const out = a.events.filter(
      (r) =>
        ["exited", "exiting", "leaves"].includes(r.action) &&
        (!kind || r.kind === kind),
    );
    return response(
      out.length
        ? out.length +
            " exits observed at " +
            list(out.slice(0, 5).map((r) => when(r.t))) +
            "."
        : "No observed exits.",
      out,
      "Exit history",
    );
  }
  if (/summar|recap|overview/.test(q))
    return response(summary(a), a.alerts, "Patrol summary");
  if (/alert|risk|warn|incident|loiter|flag|danger/.test(q)) {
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
            .map(
              (r) =>
                r.title +
                " at " +
                when(r.t) +
                ". " +
                r.detail +
                " " +
                r.recommendation,
            )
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
        when(low.t) +
        ", peak altitude " +
        high.telemetry.alt +
        " m at " +
        when(high.t) +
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

  if (f && a.sim) return response(f.description, [f], "Frame inspection");
  if (f && !kind && !color)
    return response(
      when(f.t) +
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
        when(frame.t) +
        ". First seen " +
        when(rows[0].t) +
        ", last seen " +
        when(rows.at(-1).t) +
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

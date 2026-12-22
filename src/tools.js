import { retrieve } from "./memory.js";
import { logbook } from "./logbook.js";
import { noteFor } from "./keyframes.js";
import { clock, kinds, peak } from "./agent.js";
const seconds = { type: "number", description: "Seconds from the start" };
const object = { type: "string", enum: kinds };
const define = (name, description, properties = {}, required = []) => ({
  name,
  description,
  parameters: { type: "object", properties, required },
});
export const tools = [
  define(
    "recording_info",
    "Overview of the recording: camera, length, what was detected, the watch zone, the active alert rules and flight data. Good first step for broad questions.",
  ),
  define(
    "search_footage",
    "Find moments in the frame index. Combine words from the visual notes with object class, estimated color, time range or watch zone. Returns matching stretches with a representative frame and its note.",
    {
      words: {
        type: "string",
        description: "What to look for, e.g. 'holding package' or 'red car'",
      },
      object,
      color: { type: "string", enum: ["red", "blue", "white", "gray", "dark"] },
      from: seconds,
      to: seconds,
      in_zone: { type: "boolean", description: "Only inside the watch zone" },
    },
  ),
  define(
    "list_alerts",
    "Alerts raised by the site's rules, each with its frame, measured reason, when the behavior started and the recommended check.",
  ),
  define(
    "list_activity",
    "Chronological log: first sighting of each tracked object, watch zone entries and exits, and alerts.",
    { from: seconds, to: seconds, object },
  ),
  define(
    "look_at_frame",
    "Open one original video frame and see the image. Use it to verify details or to see what was happening at a moment. Give either frame or time.",
    {
      frame: { type: "integer" },
      time: seconds,
      offset: {
        type: "number",
        description:
          "Seconds to move from that frame or time. Two seconds earlier is -2, one second later is 1. Do not work out the frame yourself.",
      },
      zoom_to: {
        type: "integer",
        description: "Tracker number to zoom in on, for small objects",
      },
    },
  ),
  define(
    "track_object",
    "Full history of one tracked object by its number: when it appeared and left, zone crossings, longest stay and alerts.",
    { track: { type: "integer" } },
    ["track"],
  ),
  define(
    "count_objects",
    "Count objects of one class: the most visible at once, when that was, and how many separate tracks there were.",
    { object, from: seconds, to: seconds },
    ["object"],
  ),
  define(
    "search_library",
    "Search the user's other saved recordings for words such as 'white van'.",
    { words: { type: "string" } },
    ["words"],
  ),
  define(
    "propose_rules",
    "Prepare a change to the alert rules. The user must approve it before it applies. Include only what the user asked to change and leave out everything else.",
    {
      presence_seconds: {
        type: "integer",
        description: "Alert after this many seconds inside the watch zone",
      },
      alert_on_entry: {
        type: "boolean",
        description:
          "Alert the moment a person enters the watch zone. Not for requests about how long someone stays",
      },
      start_time: {
        type: "string",
        description:
          "Local time the recording started, HH:MM. Turns on night alerts, 22:00 to 06:00",
      },
      confidence_percent: {
        type: "integer",
        description:
          "Detection cutoff. Only when the user asks about detection confidence, and on its own",
      },
    },
  ),
];
const at = (t) => clock(t).slice(0, 7);
const clip = (s, n = 260) => (s.length > n ? s.slice(0, n) + "…" : s);
const number = (v) =>
  v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined;
const noteOf = (a, f) =>
  f.note || noteFor(a, f)?.note || f.description || "No note";
// Neighbouring frames collapse into one stretch, so a long match stays short to read.
export function stretches(frames, gap = 1) {
  const out = [];
  for (const f of frames) {
    const last = out.at(-1);
    if (last && f.t - last.at(-1).t <= gap) last.push(f);
    else out.push([f]);
  }
  return out;
}
const range = ({ from, to }) => [number(from) ?? 0, number(to) ?? Infinity];
const actions = {
  recording_info(_, { a, run }) {
    const found = {};
    for (const t of a.tracks) if (t.hits >= 3) found[t.kind] = true;
    const flight = a.frames.filter((f) => f.telemetry).map((f) => f.telemetry);
    const noted = a.frames.filter((f) => f.note);
    const steps = Math.min(5, noted.length);
    const sample = Array.from(
      { length: steps },
      (_, i) => noted[Math.floor(((i + 0.5) * noted.length) / steps)],
    );
    return {
      data: {
        name: run.name,
        camera: run.ground ? "fixed ground camera" : "drone",
        length: at(a.frames.at(-1).t),
        frames: a.frames.length,
        detected: Object.keys(found),
        alerts: a.alerts
          .slice(0, 6)
          .map((r) => ({ frame: r.id, rule: r.title, reason: r.detail })),
        watch_zone: a.zone ? "set" : "not set",
        rules: {
          presence_seconds: a.dwell,
          alert_on_entry: a.restricted,
          start_time: a.startTime || "unknown",
        },
        flight: flight.length
          ? {
              battery: flight[0].bat + "% to " + flight.at(-1).bat + "%",
              highest: Math.max(...flight.map((r) => r.alt)) + " m",
              simulated: !!run.demo || !!run.simulatedTelemetry,
            }
          : "no flight log",
        moments: sample.map((f) => ({
          frame: f.id,
          time: at(f.t),
          note: clip(f.note, 170),
        })),
      },
      frames: [...sample, ...a.alerts].map((f) => f.id),
    };
  },
  search_footage(args, { a }) {
    const [from, to] = range(args);
    let rows = a.search({
      kind: args.object,
      color: args.color,
      from,
      to,
    });
    if (args.in_zone)
      rows = rows.filter((f) =>
        f.boxes.some(
          (b) => b.inZone && (!args.object || b.kind === args.object),
        ),
      );
    let hint;
    if (args.words) {
      const hits = retrieve(rows, String(args.words));
      if (hits.length) rows = hits;
      else {
        rows = [];
        hint =
          "No note mentions this. Try other words, search by object, or look at frames directly.";
      }
    }
    const groups = stretches(rows);
    // Longest first when there are too many to list, then back in time order.
    const listed = [...groups]
      .sort((x, y) => y.length - x.length)
      .slice(0, 6)
      .sort((x, y) => x[0].id - y[0].id);
    return {
      data: {
        matching_frames: rows.length,
        ...(hint ? { hint } : {}),
        ...(groups.length > listed.length
          ? { also: groups.length - listed.length + " shorter stretches" }
          : {}),
        stretches: listed.map((g) => {
          const mid = g[Math.floor(g.length / 2)];
          return {
            first_frame: g[0].id,
            last_frame: g.at(-1).id,
            time: at(g[0].t) + " to " + at(g.at(-1).t),
            best_frame: mid.id,
            note: clip(noteOf(a, mid), 220),
          };
        }),
      },
      frames: rows.map((f) => f.id),
    };
  },
  list_alerts(_, { a, run, review }) {
    return {
      data: {
        total: a.alerts.length,
        alerts: a.alerts.slice(0, 10).map((r) => {
          const c = review(r);
          return {
            frame: r.id,
            time: at(r.t),
            severity: r.severity,
            rule: r.title,
            reason: r.detail,
            began_at_frame: c.frames[0].id,
            recommended_check: c.action,
            ...(c.decision !== "Open" ? { reviewed_as: c.decision } : {}),
          };
        }),
      },
      frames: a.alerts.flatMap((r) => review(r).frames.map((f) => f.id)),
    };
  },
  list_activity(args, { a }) {
    const [from, to] = range(args);
    const rows = logbook(a).filter(
      (r) =>
        r.t >= from && r.t <= to && (!args.object || r.kind === args.object),
    );
    return {
      data: {
        total: rows.length,
        events: rows
          .slice(0, 24)
          .map((r) => ({ frame: r.id, event: r.line.replace(/\.$/, "") })),
        ...(rows.length > 24
          ? { more: "Narrow the time range to see the rest" }
          : {}),
      },
      frames: rows.map((r) => r.id),
    };
  },
  async look_at_frame(args, { a, grab }) {
    const start = number(args.frame)
      ? a.frames[number(args.frame) - 1]?.t
      : number(args.time);
    const t =
      start === undefined ? undefined : start + (number(args.offset) || 0);
    const f =
      t !== undefined && t >= -0.001
        ? a.frames.findLast((f) => f.t <= t + 0.001)
        : null;
    if (!f || (t !== undefined && t > a.frames.at(-1).t + 1))
      throw Error(
        "No such frame. The recording has frames 1 to " +
          a.frames.length +
          ", ending at " +
          a.frames.at(-1).t.toFixed(1) +
          " s.",
      );
    const zoom = f.boxes.find((b) => b.track === number(args.zoom_to));
    // From a drone, people are a few pixels tall. Add a close-up without being asked.
    const small = f.boxes
      .filter((b) => b.kind === "person" && b.rect[3] < 0.25)
      .sort((x, y) => y.inZone - x.inZone || y.score - x.score)[0];
    const close = zoom || small;
    const images = zoom ? [] : [await grab(f)];
    // An empty frame says nothing about the rest of the recording, so point to the people.
    const people = f.boxes.some((b) => b.kind === "person")
      ? []
      : stretches(
          a.frames.filter((x) => x.boxes.some((b) => b.kind === "person")),
        )
          .sort((x, y) => y.length - x.length)
          .slice(0, 3);
    if (close) images.push(await grab(f, close.rect));
    return {
      data: {
        frame: f.id,
        time: at(f.t),
        ...(f.siteTime ? { local_time: f.siteTime } : {}),
        tracked: f.boxes.map(
          (b) =>
            b.kind +
            " #" +
            b.track +
            (b.inZone
              ? " in watch zone for " + b.zoneSeconds.toFixed(1) + " s"
              : ""),
        ),
        ...(people.length
          ? {
              people_elsewhere:
                "No person is tracked in this frame, but people are tracked at " +
                people
                  .map(
                    (g) =>
                      at(g[0].t) +
                      " to " +
                      at(g.at(-1).t) +
                      " (open frame " +
                      g[g.length >> 1].id +
                      ")",
                  )
                  .join(", ") +
                ". For a question about people, look there before answering.",
            }
          : {}),
        ...(f.telemetry
          ? { battery: f.telemetry.bat + "%", altitude: f.telemetry.alt + " m" }
          : {}),
        image: zoom
          ? "Attached, zoomed in on " + zoom.kind + " #" + zoom.track
          : small
            ? "Attached twice: the full view, then a close-up around person #" +
              small.track +
              ". Trust the close-up for clothing and objects."
            : "Attached",
      },
      frames: [f.id],
      images,
      preview: { frame: f.id, rect: close?.rect },
    };
  },
  track_object({ track }, { a }) {
    const k = a.tracks[number(track) - 1];
    if (!k) throw Error("No object has number " + track + ".");
    const seen = a.frames.filter((f) =>
      f.boxes.some((b) => b.track === k.track),
    );
    const boxes = seen.map((f) => f.boxes.find((b) => b.track === k.track));
    const events = a.events.filter((e) => e.track === k.track);
    return {
      data: {
        object: k.kind + " #" + k.track,
        first_frame: k.first,
        last_frame: k.last,
        time: at(k.start) + " to " + at(k.end),
        frames_visible: k.hits,
        longest_stay_in_zone:
          Math.max(0, ...boxes.map((b) => b.zoneSeconds)).toFixed(1) + " s",
        zone_crossings: events
          .slice(0, 12)
          .map((e) => ({ frame: e.id, time: at(e.t), action: e.action })),
        alerts: a.alerts
          .filter((r) => r.track === k.track)
          .map((r) => ({ frame: r.id, rule: r.title })),
        note: clip(noteOf(a, seen[Math.floor(seen.length / 2)]), 220),
      },
      frames: seen.map((f) => f.id),
    };
  },
  count_objects(args, { a }) {
    const [from, to] = range(args);
    const match = (b) => b.kind === args.object;
    const rows = a.frames.filter((f) => f.t >= from && f.t <= to);
    const { best, frame } = peak(rows, match);
    const tracks = new Set(
      rows.flatMap((f) =>
        f.boxes
          .filter((b) => match(b) && a.tracks[b.track - 1].hits >= 3)
          .map((b) => b.track),
      ),
    );
    return {
      data: {
        object: args.object,
        most_at_once: best,
        ...(frame ? { at_frame: frame.id, time: at(frame.t) } : {}),
        tracks_including_repeats: tracks.size,
      },
      frames: frame ? [frame.id] : [],
    };
  },
  async search_library({ words }, { library }) {
    const hits = (await library(String(words))).slice(0, 5);
    return {
      data: hits.length
        ? {
            recordings: hits.map((h) => ({
              name: h.name,
              time: at(h.t),
              note: clip(h.note, 200),
              matching_frames: h.count,
            })),
            caution:
              "These are other recordings. Refer to them by name, not by frame.",
          }
        : { recordings: [], hint: "No saved recording matches." },
      frames: [],
      hits,
    };
  },
  propose_rules(args) {
    const change = {};
    const dwell = number(args.presence_seconds);
    if (dwell !== undefined)
      change.dwell = Math.min(120, Math.max(1, Math.round(dwell)));
    // Models like to fill in every field. An entry alert would make a time limit pointless, so
    // the time limit wins, and a new cutoff, which can hide alerts, is never added to another change.
    if (typeof args.alert_on_entry === "boolean" && dwell === undefined)
      change.restricted = args.alert_on_entry;
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(args.start_time || ""))
      change.startTime = args.start_time;
    const confidence = number(args.confidence_percent);
    if (confidence !== undefined && !Object.keys(change).length)
      change.threshold = Math.min(95, Math.max(40, confidence)) / 100;
    if (!Object.keys(change).length)
      throw Error("Give at least one rule to change.");
    return {
      data: {
        status:
          "Shown to the user with an Apply button. Not active until they approve it.",
        change,
      },
      frames: [],
      change,
    };
  },
};
export async function runTool(name, args, context) {
  if (!Object.hasOwn(actions, name)) throw Error("Unknown tool " + name + ".");
  return actions[name](args || {}, context);
}
// What the person sees while the agent works.
export function stepLabel(name, args = {}) {
  const span =
    args.from !== undefined || args.to !== undefined
      ? " · " + (args.from ?? 0) + "–" + (args.to ?? "end") + " s"
      : "";
  const what = [
    args.words && "“" + args.words + "”",
    args.color,
    args.object,
    args.in_zone && "in watch zone",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    {
      recording_info: "Reviewed the recording overview",
      search_footage: "Searched footage" + (what ? " for " + what : "") + span,
      list_alerts: "Checked alerts",
      list_activity: "Read the activity log" + span,
      look_at_frame:
        "Looked at " +
        (args.offset
          ? Math.abs(args.offset) +
            " s " +
            (args.offset < 0 ? "before " : "after ")
          : "") +
        (args.frame ? "frame " + args.frame : (args.time ?? "?") + " s") +
        (args.zoom_to ? ", zoomed in on #" + args.zoom_to : ""),
      track_object: "Followed object #" + args.track,
      count_objects: "Counted " + (args.object || "objects") + span,
      search_library:
        "Searched other recordings" + (what ? " for " + what : ""),
      propose_rules: "Prepared a rule change",
    }[name] || "Tried an unknown step"
  );
}

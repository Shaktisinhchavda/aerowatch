// Synthetic property-local observations. Time gaps represent separate dock sorties.
const midnight = [
  ["00:00:00", "Main gate", "Person standing"],
  ["00:00:30", "Main gate", "Person standing"],
  ["00:01:00", "Main gate", "Person standing"],
  ["00:01:30", "Main gate", "Person leaves"],
];
const truck = [
  ["08:14:00", "Main gate", "Blue Ford F150 entering"],
  ["08:14:05", "Main gate", "Blue Ford F150 entering"],
  ["08:15:00", "Garage", "Blue Ford F150 parked"],
  ["09:20:00", "Main gate", "Blue Ford F150 exiting"],
  ["11:58:00", "Main gate", "Blue Ford F150 entering"],
  ["12:00:00", "Garage", "Blue Ford F150 parked"],
];
const restricted = [
  ["13:10:00", "Main gate", "Person walking"],
  ["13:10:05", "Storage", "Person walking"],
  ["13:10:08", "Storage", "Person standing"],
];
const battery = [
  ["18:39:00", "Garage", "Clear", 23],
  ["18:39:05", "Garage", "Clear", 20],
  ["18:39:10", "Garage", "Clear", 10],
  ["18:39:15", "Dock", "Clear", 9],
];
const loss = [
  ["21:00:00", "Main gate", "Clear"],
  ["21:00:06", "Main gate", "Clear", null],
  ["21:00:10", "Main gate", "Clear", null],
  ["21:00:15", "Dock", "Clear"],
];
const normal = [
  ["10:00:00", "Dock", "Clear"],
  ["10:00:10", "Main gate", "Person walking"],
  ["10:00:20", "Garage", "Clear"],
  ["10:00:30", "Dock", "Clear"],
];
export const scenarios = {
  "Daily patrol": [...midnight, ...truck, ...restricted, ...battery, ...loss],
  "Midnight gate": midnight,
  "Repeat truck": truck,
  "Restricted area": restricted,
  "Battery emergency": battery,
  "Lost telemetry": loss,
  "Normal patrol": normal,
};
export const locations = {
  "Main gate": [25, 71],
  Garage: [67, 62],
  Storage: [67, 22],
  Dock: [23, 24],
};
export function scenario(name) {
  const raw = scenarios[name].map(([time, place, caption, bat = 85], i) => {
    const [hr, m, s] = time.split(":").map(Number);
    const t = hr * 3600 + m * 60 + s;
    const [x, y] = locations[place];
    const reading =
      bat === null
        ? null
        : {
            t,
            lat: 37.41 + y / 100000,
            lon: -122.08 + x / 100000,
            alt: place === "Dock" ? 0 : 18,
            bat,
          };
    return { id: i + 1, time, place, caption, t, reading, boxes: [] };
  });
  return {
    demo: true,
    sim: true,
    name,
    raw,
    telemetry: raw.map((r) => r.reading).filter(Boolean),
    zone: null,
    dwell: 60,
    threshold: 0,
  };
}
export function observe(a, f, alert) {
  const { caption, place, t, id, time } = f;
  const match =
    /^(Person|Blue Ford F150) (standing|walking|leaves|entering|parked|exiting)$/.exec(
      caption,
    );
  if (!match) return;
  const [, label, action] = match;
  const kind = label === "Person" ? "person" : "truck";
  const prev = a.frames.at(-1);
  const continued =
    prev?.place === place && prev.boxes[0]?.kind === kind && t - prev.t <= 45;
  const track = continued
    ? a.tracks.at(-1)
    : { track: a.tracks.length + 1, first: id, start: t, kind, hits: 0 };
  if (!continued) a.tracks.push(track);
  Object.assign(track, { last: id, end: t, hits: track.hits + 1 });
  f.boxes.push({
    kind,
    track: track.track,
    color: kind === "truck" ? "blue" : null,
    action,
    label,
  });
  const row = { id, t, kind, track: track.track, place, time, action, label };
  if (!continued || prev.boxes[0].action !== action) a.events.push(row);
  if (
    action === "entering" &&
    place === "Main gate" &&
    (!continued || prev.boxes[0].action !== action)
  ) {
    a.entries.push(row);
    if (a.entries.filter((e) => e.label === label).length === 2)
      alert(
        "Repeat vehicle sighting",
        "Two entries match the blue pickup description. Identity is unverified.",
        "zone",
        track.track,
      );
  }
  if (kind === "person" && place === "Storage" && !continued)
    alert(
      "Restricted access",
      "Person detected in the storage area.",
      "zone",
      track.track,
    );
  if (
    place === "Main gate" &&
    kind === "person" &&
    action === "standing" &&
    (t < 21600 || t >= 79200)
  ) {
    track.since ??= t;
    if (!track.warned && t - track.since >= a.dwell) {
      alert(
        "Person dwelling in zone",
        "Person standing at the main gate for " +
          a.dwell +
          " seconds during quiet hours.",
        "zone",
        track.track,
      );
      track.warned = true;
    }
  } else track.since = null;
}
export function timeOf(a, t) {
  return a.sim
    ? [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
        .map((v) => String(v).padStart(2, "0"))
        .join(":")
    : null;
}
export const advice = {
  "After-hours presence": [
    "High",
    "Check the site clock and approved visitor schedule.",
  ],
  "Repeated approach": [
    "Review",
    "Review both crossings for camera movement or a repeated visit.",
  ],
  "Flight boundary": [
    "High",
    "Confirm GPS accuracy and ask the pilot to verify the approved operating area.",
  ],
  "Person dwelling in zone": [
    "High",
    "Review the start of the stay and check access permissions before contacting security.",
  ],
  "Restricted access": [
    "High",
    "Check authorization and contact the site operator if the area should be empty.",
  ],
  "Repeat vehicle sighting": [
    "Review",
    "Compare both gate frames with the delivery schedule.",
  ],
  "Low battery": [
    "High",
    "Check the return route and remaining flight margin.",
  ],
  "Critical battery": [
    "Critical",
    "Notify the pilot immediately and follow the site landing procedure.",
  ],
  "Telemetry lost": [
    "High",
    "Verify the control link and check the last known position.",
  ],
  "Altitude threshold": [
    "High",
    "Check the flight plan against the configured altitude limit.",
  ],
  "Extended zone presence": [
    "Review",
    "Check the vehicle history and confirm the camera was stationary.",
  ],
  "Zone intrusion": [
    "High",
    "Review the boundary crossing and verify authorized access.",
  ],
};
export function describe(a, f) {
  if (a.sim) return f.caption + " · " + f.place + " · " + f.time;
  const counts = {};
  for (const b of f.boxes) counts[b.kind] = (counts[b.kind] || 0) + 1;
  const inArea = f.boxes.filter((b) => b.inZone).length;
  return (
    (Object.entries(counts)
      .map(
        ([k, n]) =>
          n +
          " " +
          (n === 1
            ? k
            : k === "person"
              ? "people"
              : k === "bus"
                ? "buses"
                : k + "s"),
      )
      .join(", ") || "No objects above threshold") +
    (a.zone ? " · " + inArea + " inside zone" : "") +
    (f.changes.length ? " · " + f.changes.join(", ") : "")
  );
}

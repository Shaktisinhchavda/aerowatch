import { cues } from "./incidents.js";
// Severity and recommended check for every rule.
export const advice = {
  ...Object.fromEntries(
    cues.map(([title, , severity, check]) => [title, [severity, check]]),
  ),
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

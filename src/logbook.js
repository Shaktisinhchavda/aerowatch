import { clock } from "./agent.js";
const upper = (s) => s[0].toUpperCase() + s.slice(1);
export function headline(a, r) {
  const track = a.tracks[r.track - 1];
  const who = track && upper(track.kind) + " #" + track.track;
  if (/dwelling|Extended/.test(r.title) && who)
    return (
      who +
      (track.kind === "person" ? " loitering" : " stationary") +
      " in the watch zone"
    );
  return r.title + (who && r.type === "zone" ? " · " + who : "");
}
// Plain-language log. Every line links back to the frame that produced it.
export function logbook(a) {
  const rows = [
    ...a.tracks
      .filter((k) => k.hits >= 3)
      .map((k) => ({
        id: k.first,
        t: k.start,
        kind: k.kind,
        track: k.track,
        action: "seen",
        text: upper(k.kind) + " #" + k.track + " spotted",
      })),
    ...a.events.map((e) => ({
      ...e,
      text: upper(e.kind) + " #" + e.track + " " + e.action + " the watch zone",
    })),
    ...a.alerts.map((r) => ({
      ...r,
      kind: a.tracks[r.track - 1]?.kind,
      action: "alert",
      text: "ALERT · " + headline(a, r),
    })),
  ];
  return rows
    .map((r, i) => ({
      ...r,
      line: r.text + ", " + clock(r.t).slice(0, 5) + ".",
      i,
    }))
    .sort((x, y) => x.t - y.t || x.i - y.i);
}

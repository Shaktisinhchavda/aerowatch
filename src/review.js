import { clock } from "./agent.js";
import { locations, timeOf } from "./scenarios.js";
const $ = (id) => document.getElementById(id);
export const examples = {
  delivery: {
    ground: true,
    name: "Residential gate",
    overview: "Two people exchange a parcel across a gate",
    zone: [0.18, 0.23, 0.62, 0.82],
    dwell: 4,
    threshold: 0.6,
    credit:
      '<a href="https://www.pexels.com/video/man-delivering-a-package-6994589/">Pexels · Residential gate</a> · Watch for sustained presence. The gate can hide the person outside. Parcel handoff is human context.',
  },
  door: {
    ground: true,
    name: "Front door approach",
    overview: "A courier walks up the path to a doorway",
    zone: [0.21, 0.12, 0.79, 0.49],
    dwell: 4,
    threshold: 0.6,
    credit:
      '<a href="https://www.pexels.com/video/delivery-man-walking-towards-a-house-7362658/">Pexels · Front door</a> · Watch the doorway for a visitor. A large pack can obscure the person.',
  },
  van: {
    ground: true,
    name: "Driver exits van",
    overview: "A driver gets out and walks away from a parked van",
    zone: null,
    dwell: 5,
    threshold: 0.6,
    credit:
      '<a href="https://www.pexels.com/video/a-delivery-man-stepping-out-of-a-white-van-6170426/">Pexels · Van stop</a> · Check when the driver becomes visible. The ground model groups vans with cars or trucks.',
  },
  lot: {
    overview: "The camera rotates over parked vehicles",
    name: "North parking lot",
    zone: [0.4, 0.42, 0.6, 0.6],
    dwell: 5,
    threshold: 0.6,
    credit:
      '<a href="https://www.pexels.com/video/an-aerial-view-of-a-parking-lot-5957716/">Sergey Rudakov · Pexels</a> · Simulated telemetry. Camera rotation can cause apparent zone crossings.',
  },
  sidewalk: {
    overview: "Pedestrians stand on the corner as traffic passes",
    name: "Sidewalk presence",
    zone: [0.45, 0.46, 0.52, 0.63],
    dwell: 10,
    threshold: 0.5,
    credit:
      '<a href="https://www.pexels.com/video/people-holding-signages-by-the-intersection-sidewalk-4617429/">Pexels · Intersection sidewalk</a> · Public sidewalk. Duration alone does not establish wrongdoing. Try changing confidence to 60%.',
  },
  gate: {
    overview: "Vehicles pass through the toll lanes in both directions",
    name: "Toll gate crossings",
    zone: [0.09, 0.38, 0.91, 0.69],
    dwell: 10,
    threshold: 0.6,
    credit:
      '<a href="https://www.pexels.com/video/aerial-footage-of-a-toll-booth-in-the-highway-3315083/">Tom Fisk · Pexels</a> · Screen crossings may include the same vehicle more than once.',
  },
};
export function mapFrame(f, a, stat, total) {
  $("seek").max = Math.max(1, total - 1);
  $("seek").value = f.id - 1;
  $("frameNo").textContent = "Sample " + f.id;
  $("live").textContent = f.place;
  $("time").textContent = f.time;
  $("caption").textContent = f.description;
  $("map").innerHTML =
    Object.entries(locations)
      .map(
        ([name, [x, y]]) =>
          '<span class="' +
          (name === f.place ? "here" : "") +
          '" style="left:' +
          x +
          "%;top:" +
          y +
          '%">' +
          name +
          "</span>",
      )
      .join("") +
    "<b>" +
    f.caption +
    "</b>";
  const r = f.telemetry;
  $("readings").innerHTML =
    stat("Altitude", r ? r.alt + " m" : "—") +
    stat("Battery", r ? r.bat + "%" : "—") +
    stat("Location", f.place) +
    stat("Signal", r ? "Received" : "Lost");
}
export function feed(a) {
  const type = $("timelineFilter").value;
  const alerts = a.alerts.map((r) => ({ ...r, action: "alert" }));
  const rows = [...a.events, ...alerts]
    .sort((x, y) => x.id - y.id)
    .filter(
      (r) =>
        !type ||
        type === r.action ||
        (type === "entered" && r.action === "entering") ||
        (type === "exited" && r.action === "exiting"),
    );
  $("timeline").innerHTML =
    rows
      .map((r) => {
        const text =
          r.title ||
          (r.label || r.kind) +
            " #" +
            r.track +
            " · " +
            r.action +
            (r.place ? " · " + r.place : "");
        return (
          '<button data-frame="' +
          r.id +
          '"><time>' +
          (timeOf(a, r.t) || clock(r.t)) +
          '</time><span><b class="' +
          (r.severity || "") +
          '">' +
          (r.severity ? r.severity + " · " : "") +
          text +
          "</b><small>" +
          (r.detail
            ? r.detail + " " + r.recommendation
            : a.frames[r.id - 1].description) +
          "</small></span><small>Frame " +
          r.id +
          " ›</small></button>"
        );
      })
      .join("") ||
    '<p class="empty">No events for this selection. Draw a zone to track crossings.</p>';
}

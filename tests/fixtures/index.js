// Test recordings: the app's samples plus four clips that are used only for testing.
// Their videos are not in the repository, only the detections and notes.
import { existsSync, readFileSync } from "node:fs";
import { examples } from "../../src/recordings.js";
export const recordings = {
  ...examples,
  delivery: {
    ground: true,
    name: "Residential gate",
    overview: "Two people exchange a parcel across a gate",
    zone: [0.18, 0.23, 0.62, 0.82],
    dwell: 4,
    threshold: 0.6,
  },
  lot: {
    overview: "The camera rotates over parked vehicles",
    name: "North parking lot",
    zone: [0.4, 0.42, 0.6, 0.6],
    dwell: 5,
    threshold: 0.6,
  },
  sidewalk: {
    overview: "Pedestrians stand on the corner as traffic passes",
    name: "Sidewalk presence",
    zone: [0.45, 0.46, 0.52, 0.63],
    dwell: 10,
    threshold: 0.5,
  },
  gate: {
    overview: "Vehicles pass through the toll lanes in both directions",
    name: "Toll gate crossings",
    zone: [0.09, 0.38, 0.91, 0.69],
    dwell: 10,
    threshold: 0.6,
  },
};
// read("lot") gives the frames, read("lot.notes") the notes.
export function read(name) {
  const own = new URL(name + ".json", import.meta.url);
  const app = new URL("../../public/" + name + ".json", import.meta.url);
  return JSON.parse(readFileSync(existsSync(own) ? own : app, "utf8"));
}

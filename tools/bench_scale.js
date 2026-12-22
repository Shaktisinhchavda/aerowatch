// Agent core only: tracking, rules, memory, index and queries. No detector or model time.
import { Analyst } from "../src/agent.js";
import { runTool } from "../src/tools.js";
const N = Number(process.argv[2] || 144000); // four hours at 10 fps
const a = new Analyst({ zone: [0.3, 0.2, 0.7, 0.8], dwell: 10 });
const mb = () => Math.round(process.memoryUsage().heapUsed / 1048576);
const base = mb(),
  marks = [];
let t0 = performance.now(),
  slow = 0;
for (let i = 0; i < N; i++) {
  const boxes = [];
  for (let k = 0; k < 6; k++) {
    const phase = (i / 400 + k * 0.17) % 1; // objects cross the view every 40 s
    boxes.push({
      kind: k % 3 ? "car" : "person",
      score: 0.9,
      color: ["red", "white", "blue"][k % 3],
      rect: [phase * 0.9, 0.12 * k + 0.1, 0.07, 0.1],
    });
  }
  const s = performance.now();
  a.ingest({ id: i + 1, t: i / 10, boxes });
  slow = Math.max(slow, performance.now() - s);
  if ((i + 1) % (N / 4) === 0) {
    marks.push(((performance.now() - t0) / (N / 4)) * 1000);
    t0 = performance.now();
  }
}
console.log(
  N,
  "frames ·",
  a.tracks.length,
  "tracks ·",
  a.alerts.length,
  "alerts ·",
  mb() - base,
  "MB",
);
console.log(
  "µs per frame by quarter",
  marks.map((m) => m.toFixed(0)).join(" "),
  "· slowest frame",
  slow.toFixed(1),
  "ms",
);
for (const [name, fn] of [
  [
    "object + time search",
    () => a.search({ kind: "car", from: 3600, to: 3700 }),
  ],
  [
    "agent tool: activity log",
    () => runTool("list_activity", { object: "car" }, { a }),
  ],
]) {
  const s = performance.now();
  for (let i = 0; i < 5; i++) fn();
  console.log(name, ((performance.now() - s) / 5).toFixed(1), "ms");
}

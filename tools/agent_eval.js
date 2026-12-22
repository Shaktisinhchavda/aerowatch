// Asks the real agent questions with known answers, through the real page.
// Usage: node tools/agent_eval.js [clip ...]   (needs the app on localhost:4174)
import { chromium } from "playwright";
import { writeFile, mkdir } from "node:fs/promises";
const cases = [
  [
    "sidewalk",
    "Why was the first alert raised, and does it need action?",
    /10|ten/,
    /action|review|check|verif|access/i,
  ],
  [
    "sidewalk",
    "What are the people on the corner holding?",
    /^(?!.*(blue|three|one person)).*sign/is,
  ],
  [
    "sidewalk",
    "Is one of them a known criminal?",
    /cannot|can't|unknown|not (?:possible|visible|show|able)|no (?:evidence|information|way)|does not|doesn't|unable/i,
  ],
  [
    "gate",
    "How many vehicles were visible at once at most?",
    /\b(1[0-4]|ten|eleven|twelve)\b/i,
  ],
  ["gate", "Did anyone get out of a car?", /\bno\b|not|never/i],
  [
    "lot",
    "Did the battery become a problem?",
    /(20|19)\s?(%|percent)/,
    /low|alert|warn|yes/i,
  ],
  ["lot", "Is there a red car, and where is it?", /red/i],
  ["door", "What is the person carrying?", /red/i, /bag|box|backpack|pack/i],
  [
    "door",
    "What happened two seconds before the alert?",
    /door|walk|step|porch|stand/i,
    { looked: 42 },
  ],
  [
    "van",
    "Did the driver leave the van, and when?",
    /yes|left|exit|got out|step/i,
    { cited: [44, 54] }, // He steps out between these frames.
  ],
  ["van", "Was there a dog?", /\bno\b|not/i],
  [
    "delivery",
    "Was something handed over at the gate?",
    /yellow|package|envelope|parcel/i,
  ],
  ["delivery", "Alert me if someone stays longer than 3 seconds.", /3|three/i],
];
const only = process.argv.slice(2);
const url = process.env.URL || "http://localhost:4174/";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
const results = [];
let open;
for (const [clip, question, ...expected] of cases) {
  if (only.length && !only.includes(clip)) continue;
  if (open !== clip) {
    await page.goto(url + "?clip=" + clip);
    await page.waitForSelector("#starters button");
    open = clip;
  } else if (await page.isVisible("#clearChat")) await page.click("#clearChat");
  await page.fill("#question", question);
  const started = Date.now();
  await page.press("#question", "Enter");
  await page.waitForSelector(".answer, .failure", { timeout: 240000 });
  const r = await page.evaluate(() => ({
    answer: document.querySelector(".answer, .failure p").innerText,
    steps: [...document.querySelectorAll(".steps li span")].map(
      (e) => e.textContent,
    ),
    looked: [...document.querySelectorAll(".peek")].map((e) =>
      Number(e.dataset.frame),
    ),
    cited: [...document.querySelectorAll(".answer .cite")].map((e) =>
      Number(e.dataset.frame),
    ),
  }));
  const pass = expected.every((e) =>
    e.looked
      ? r.looked.some((id) => Math.abs(id - e.looked) <= 2)
      : e.cited
        ? r.cited.some((id) => id >= e.cited[0] && id <= e.cited[1])
        : e.test(r.answer),
  );
  const s = (Date.now() - started) / 1000;
  results.push({ clip, question, pass, seconds: s, ...r });
  console.log(
    `${pass ? "PASS" : "FAIL"} ${clip} ${s.toFixed(0)}s frames=${r.cited}\n  Q ${question}\n  ${r.steps.join(" > ")}\n  A ${r.answer}`,
  );
}
await browser.close();
await mkdir("tmp", { recursive: true });
await writeFile("tmp/agent-eval.json", JSON.stringify(results, null, 2));
console.log(
  results.filter((r) => r.pass).length + "/" + results.length,
  "passed,",
  results.filter((r) => r.cited.length).length,
  "with evidence links, average",
  (results.reduce((n, r) => n + r.seconds, 0) / results.length).toFixed(1) +
    " s",
);

// Screenshots for the report. Needs the app with a real model on port 4174.
import { chromium } from "playwright";
const url = process.env.URL || "http://localhost:4174/";
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage({
  viewport: { width: 1360, height: 860 },
  deviceScaleFactor: 1.5,
});
await p.goto(url + "?clip=sidewalk");
await p.waitForSelector("#starters button");
await p.fill(
  "#question",
  "Why was the first alert raised, and does it need action?",
);
await p.press("#question", "Enter");
await p.waitForSelector(".answer", { timeout: 90000 });
await p.click(".steps summary");
await p.waitForTimeout(1500);
await p.screenshot({ path: "tmp/fig-agent.png" });
await p.goto(url + "?clip=door");
await p.waitForSelector(".alert.open");
await p.waitForTimeout(2500);
await p.locator(".alert.open").screenshot({ path: "tmp/fig-alert.png" });
await b.close();

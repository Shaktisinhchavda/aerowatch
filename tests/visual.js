import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1380, height: 940 },
  });
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(process.env.URL || "http://localhost:4174/");
  await page.waitForSelector("#items .event");
  await page.click("#items .event:first-child");
  await page.waitForTimeout(400);
  await page.screenshot({ path: "tmp/live.png" });
  await page.click("#memoryDetails summary");
  await page.click("#readFrames");
  await page.waitForFunction(
    () =>
      /ready|Could not/.test(document.getElementById("readState").textContent),
    null,
    { timeout: 400000 },
  );
  console.log(
    await page.innerText("#readState"),
    await page.innerText("#caption"),
  );
  assert.match(await page.innerText("#frameModel"), /SmolVLM/);
  await page.click("#ask");
  await page.fill("#question", "What color is the shirt in frame 42?");
  await page.click("#askForm button");
  await page.click("#look");
  await page.waitForSelector("#imageAnswer button", { timeout: 150000 });
  console.log(await page.innerText("#imageAnswer"));
} finally {
  await browser.close();
}

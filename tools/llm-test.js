import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launchPersistentContext("tmp/profile", {
  channel: "chrome",
});
try {
  const page = await browser.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 180));
  });
  page.on("requestfailed", (r) =>
    console.log(r.url().split("?")[0], r.failure()),
  );
  await page.goto(process.env.URL || "http://localhost:4174/", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector("#items .event");
  await page.click("#ask");
  await page.check("#llm");
  for (const q of [
    "Summarize the flight.",
    "Did the drone run low on power?",
    "Was anyone on foot?",
  ]) {
    await page.fill("#question", q);
    await page.click("#askForm button");
    await page.waitForFunction(
      () =>
        document
          .querySelector("#reason")
          .textContent.match(
            /^Qwen2.5 (draft|selected)|No cited evidence|unavailable|Draft withheld/,
          ),
      null,
      { timeout: 450000 },
    );
    console.log(
      await page.innerText("#reply"),
      await page.innerText("#reason"),
    );
    assert.match(
      await page.innerText("#reason"),
      /^Qwen2.5 (draft|selected)|No cited evidence|Draft withheld/,
    );
  }
} finally {
  await browser.close();
}

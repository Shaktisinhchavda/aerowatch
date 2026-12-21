import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const page = await b.newPage({ viewport: { width: 1360, height: 960 } });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await page.goto(process.env.URL || "http://localhost:4174/", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector("#items .event");
  for (const [key, name] of [
    ["sidewalk", "Sidewalk presence"],
    ["gate", "Toll gate crossings"],
  ]) {
    await page.selectOption("#sample", key);
    await page.waitForFunction(
      (n) => document.querySelector("h1").textContent === n,
      name,
    );
    await page.waitForFunction(
      () => document.querySelector("video").readyState >= 2,
    );
    console.log(
      key,
      await page.innerText("#summary"),
      await page.innerText("#counts"),
    );
    if (key === "sidewalk") {
      assert.match(await page.innerText("#items"), /Person dwelling/);
      await page.click("#items button:first-child");
      await page.waitForTimeout(450);
      await page.screenshot({ path: "tmp/presence.png" });
    } else
      assert.equal((await page.locator("#timeline button").count()) > 0, true);
  }
  await page.click(".tools summary");
  await page.selectOption("#scenario", "Midnight gate");
  await page.waitForSelector("#items .event");
  assert.match(await page.innerText("#items"), /00:01:00/);
  await page.screenshot({ path: "tmp/midnight.png" });
  await page.click(".tools summary");
  await page.selectOption("#scenario", "Daily patrol");
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "21/21 samples",
    null,
    { timeout: 50000 },
  );
  await page.click("#ask");
  await page.fill("#question", "How many times did the blue truck enter?");
  await page.click("#askForm button");
  console.log(await page.innerText("#reply"));
  assert.equal(await page.locator("#reply button").count(), 2);
  await page.click("#reply button:last-child");
  assert.match(await page.innerText("#caption"), /11:58:00/);
  await page.click("[data-view=evidence]");
  await page.fill("#find", "garage");
  assert.match(await page.innerText("#total"), /5 frames/);
  await page.click("[data-view=review]");
  await page.selectOption("#sample", "lot");
  await page.waitForFunction(
    () => document.querySelector("h1").textContent === "North parking lot",
  );
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}

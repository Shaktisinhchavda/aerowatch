import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e));
  await page.goto(process.env.URL || "http://localhost:4174/");
  await page.waitForSelector("#items .event");
  assert.equal(await page.innerText("#name"), "Residential gate");
  await page.click(".tools summary");
  await page.click("#rerun");
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Analyzing",
  );
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Indexed",
    null,
    { timeout: 180000 },
  );
  console.log(
    await page.innerText("#summary"),
    await page.innerText("#counts"),
    await page.innerText("#items"),
  );
  assert.match(await page.innerText("#counts"), /96/);
  assert.match(await page.innerText("#items"), /Person dwelling/);
  for (const [clip, n] of [
    ["door", 96],
    ["van", 94],
  ]) {
    await page.click("[data-clip=" + clip + "]");
    await page.waitForFunction(
      (key) =>
        document.querySelector("#video").currentSrc.endsWith(key + ".mp4") &&
        document.querySelector("#video").readyState >= 2,
      clip,
    );
    assert.ok((await page.innerText("#counts")).includes(String(n)));
    console.log(clip, await page.innerText("#summary"));
  }
} finally {
  await browser.close();
}

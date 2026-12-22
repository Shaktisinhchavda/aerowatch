import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1430, height: 932 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(9000);
  await p.goto(process.env.URL || "http://localhost:4174/");
  await p.click("#items .event");
  await p.click("#openCase");
  await p.waitForFunction(
    () =>
      Array.from(document.querySelectorAll("#caseSteps canvas")).length === 3 &&
      Array.from(document.querySelectorAll("#caseSteps canvas")).every(
        (c) => c.getContext("2d").getImageData(70, 50, 1, 1).data[3] === 255,
      ),
  );
  assert.match(await p.innerText("#caseModel"), /precomputed/i);
  assert.match(await p.innerText("#caseContext"), /29 notes/);
  await p.locator("#case").screenshot({ path: "tmp/incident.png" });
  await p.click("#ask");
  await p
    .getByText("What should I check for this incident?", { exact: true })
    .click();
  await p.waitForSelector("#reply button");
  assert.match(await p.innerText("#reply"), /delivery schedule/);
  await p.click("#caseSteps button:nth-child(2)");
  assert.equal(await p.innerText("#frameTitle"), "Frame 26");
  await p.selectOption("#caseState", "Reviewed");
  await p.click("#timelineDetails summary");
  const download = p.waitForEvent("download");
  await p.click("#incidentReport");
  const brief = await readFile(await (await download).path(), "utf8");
  assert.match(brief, /Review status: Reviewed/);
  assert.match(brief, /#10, #26, #42/);
  await p.click("#save");
  await p.waitForFunction(() =>
    document.getElementById("toast").textContent.includes("index saved"),
  );
  await p.reload();
  await p.waitForSelector("#items .event");
  assert.equal(await p.inputValue("#caseState"), "Open");
  await p.click("[data-view=library]");
  await p.click('#saved [data-source="local"] button:first-child');
  await p.waitForSelector("#caseState");
  assert.equal(await p.inputValue("#caseState"), "Reviewed");
  await p.click("#settings");
  await p.fill("#startTime", "23:59:58");
  await p.click("#ruleForm .primary");
  assert.match(await p.innerText("#items"), /After-hours presence/);
  assert.equal(await p.inputValue("#caseState"), "Open");
  await p.click("[data-clip=gate]");
  await p.waitForFunction(() =>
    document.querySelector("h1").textContent.includes("Toll"),
  );
  await p.click("#settings");
  await p.check("#repeats");
  await p.click("#ruleForm .primary");
  assert.equal(await p.locator("#items .event").count(), 3);
  assert.match(await p.innerText("#items"), /Identity unverified/);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForFunction(() =>
    Array.from(document.querySelectorAll("#caseSteps canvas")).every(
      (c) => c.getContext("2d").getImageData(70, 50, 1, 1).data[3] === 255,
    ),
  );
  await p.locator("#case").screenshot({ path: "tmp/mobile-case.png" });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS linked thumbnails, assessment, status, save/reopen, export, site time, repeat vehicle matches and mobile",
  );
} finally {
  await b.close();
}
